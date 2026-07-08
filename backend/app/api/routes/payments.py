import json
import urllib.parse
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import PlainTextResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.payment import PaymentOrder
from app.models.settings import FeatureFlag
from app.models.user import User
from app.schemas.payment import (
    PaymentOrderCreateRequest,
    PaymentOrderCreateResponse,
    PaymentOrderPublic,
    PaymentOrderStatusResponse,
)
from app.services.alipay import (
    AlipayError,
    AlipayVerificationError,
    amount_yuan_from_cents,
    create_precreate_order,
    get_product,
    query_order,
    verify_signature,
)
from app.services.wechat_pay import (
    WechatPayError,
    create_jsapi_order,
    decrypt_notify_resource,
    trade_success,
)

router = APIRouter()


def _qr_image_url(qr_code: str | None) -> str | None:
    if not qr_code:
        return None
    return f"https://api.qrserver.com/v1/create-qr-code/?size=280x280&data={urllib.parse.quote(qr_code, safe='')}"


def _serialize_order(order: PaymentOrder) -> PaymentOrderPublic:
    return PaymentOrderPublic(
        out_trade_no=order.out_trade_no,
        product_code=order.product_code,
        subject=order.subject,
        amount_cents=order.amount_cents,
        amount_yuan=amount_yuan_from_cents(order.amount_cents),
        status=order.status,
        payment_url=order.payment_url,
        qr_code=order.qr_code,
        qr_code_image_url=_qr_image_url(order.qr_code),
        paid_at=order.paid_at,
        created_at=order.created_at,
        updated_at=order.updated_at,
    )


def _grant_product(order: PaymentOrder, user: User) -> None:
    product = get_product(order.product_code)
    user.points += product.reward_points
    if product.vip_days:
        base = datetime.now(UTC)
        if user.vip_expires_at and user.vip_expires_at.tzinfo is None:
            current_expiry = user.vip_expires_at.replace(tzinfo=UTC)
        else:
            current_expiry = user.vip_expires_at
        if current_expiry and current_expiry > base:
            base = current_expiry
        user.tier = "vip"
        user.vip_expires_at = base + timedelta(days=product.vip_days)


def _mark_paid(order: PaymentOrder, user: User, *, trade_no: str | None = None, raw_notify: dict | None = None) -> bool:
    if order.status == "paid":
        if trade_no and not order.trade_no:
            order.trade_no = trade_no
        if raw_notify:
            order.raw_notify = json.dumps(raw_notify, ensure_ascii=False)
        return False
    _grant_product(order, user)
    order.status = "paid"
    order.trade_no = trade_no or order.trade_no
    order.paid_at = datetime.now(UTC)
    if raw_notify:
        order.raw_notify = json.dumps(raw_notify, ensure_ascii=False)
    return True


def _wechat_pay_enabled(db: Session) -> bool:
    flag = db.get(FeatureFlag, 'wechat_pay_enabled')
    return bool(flag.enabled) if flag else False


@router.post("/orders", response_model=PaymentOrderCreateResponse)
def create_order(
    payload: PaymentOrderCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaymentOrderCreateResponse:
    try:
        product = get_product(payload.product_code)
        out_trade_no = uuid4().hex
        precreate = create_precreate_order(
            out_trade_no=out_trade_no,
            subject=product.subject,
            amount_cents=product.amount_cents,
        )
    except AlipayError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    order = PaymentOrder(
        user_id=current_user.id,
        provider="alipay",
        product_code=product.code,
        subject=product.subject,
        description=product.description,
        amount_cents=product.amount_cents,
        status="pending",
        out_trade_no=precreate.out_trade_no,
        payment_url=precreate.qr_code,
        qr_code=precreate.qr_code,
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return PaymentOrderCreateResponse(order=_serialize_order(order))


@router.post("/wechat/jsapi-orders", response_model=PaymentOrderCreateResponse)
def create_wechat_jsapi_order(
    payload: PaymentOrderCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaymentOrderCreateResponse:
    if not _wechat_pay_enabled(db):
        raise HTTPException(status_code=404, detail="微信支付功能暂未开放")
    if not current_user.wechat_openid:
        raise HTTPException(status_code=400, detail="当前账号未绑定微信 OpenID，请使用微信小程序登录后再支付")
    try:
        product = get_product(payload.product_code)
        out_trade_no = uuid4().hex
        prepay = create_jsapi_order(
            out_trade_no=out_trade_no,
            openid=current_user.wechat_openid,
            subject=product.subject,
            amount_cents=product.amount_cents,
        )
    except (AlipayError, WechatPayError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    order = PaymentOrder(
        user_id=current_user.id,
        provider="wechat",
        product_code=product.code,
        subject=product.subject,
        description=product.description,
        amount_cents=product.amount_cents,
        status="pending",
        out_trade_no=prepay.out_trade_no,
        payment_url=prepay.prepay_id,
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return PaymentOrderCreateResponse(order=_serialize_order(order), payment_params=prepay.payment_params)


@router.get("/orders/{out_trade_no}", response_model=PaymentOrderStatusResponse)
def get_order(
    out_trade_no: str,
    refresh: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaymentOrderStatusResponse:
    order = db.scalar(select(PaymentOrder).where(PaymentOrder.out_trade_no == out_trade_no, PaymentOrder.user_id == current_user.id))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if refresh and order.status == "pending" and order.provider == "alipay":
        try:
            result = query_order(out_trade_no)
        except AlipayError:
            result = None
        if result:
            trade_status = result.get("trade_status")
            if trade_status in {"TRADE_SUCCESS", "TRADE_FINISHED"}:
                changed = _mark_paid(order, current_user, trade_no=result.get("trade_no"), raw_notify=result)
                db.add(order)
                if changed:
                    db.add(current_user)
                db.commit()
                db.refresh(order)
                db.refresh(current_user)
    return PaymentOrderStatusResponse(order=_serialize_order(order))


@router.post("/alipay/notify", response_class=PlainTextResponse)
async def alipay_notify(request: Request, db: Session = Depends(get_db)) -> str:
    raw_body = await request.body()
    params = dict(urllib.parse.parse_qsl(raw_body.decode("utf-8"), keep_blank_values=True))
    try:
        verify_signature(params)
    except AlipayVerificationError:
        raise HTTPException(status_code=400, detail="Invalid Alipay signature")

    out_trade_no = params.get("out_trade_no")
    trade_status = params.get("trade_status")
    if not out_trade_no:
        raise HTTPException(status_code=400, detail="Missing out_trade_no")

    order = db.scalar(select(PaymentOrder).where(PaymentOrder.out_trade_no == out_trade_no))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    user = db.get(User, order.user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if trade_status in {"TRADE_SUCCESS", "TRADE_FINISHED"}:
        changed = _mark_paid(order, user, trade_no=params.get("trade_no"), raw_notify=params)
        db.add(order)
        if changed:
            db.add(user)
        db.commit()
    else:
        order.raw_notify = json.dumps(params, ensure_ascii=False)
        db.add(order)
        db.commit()

    return "success"


@router.post("/wechat/notify")
async def wechat_pay_notify(request: Request, db: Session = Depends(get_db)) -> dict[str, str]:
    payload = await request.json()
    resource = payload.get("resource") or {}
    try:
        data = decrypt_notify_resource(resource)
    except WechatPayError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    out_trade_no = data.get("out_trade_no")
    if not out_trade_no:
        raise HTTPException(status_code=400, detail="Missing out_trade_no")

    order = db.scalar(select(PaymentOrder).where(PaymentOrder.out_trade_no == out_trade_no))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    user = db.get(User, order.user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if trade_success(data):
        amount = data.get("amount") or {}
        paid_total = amount.get("total")
        if paid_total is not None and int(paid_total) != order.amount_cents:
            raise HTTPException(status_code=400, detail="Paid amount does not match order amount")
        changed = _mark_paid(order, user, trade_no=data.get("transaction_id"), raw_notify=data)
        db.add(order)
        if changed:
            db.add(user)
        db.commit()
    else:
        order.raw_notify = json.dumps(data, ensure_ascii=False)
        db.add(order)
        db.commit()

    return {"code": "SUCCESS", "message": "成功"}
