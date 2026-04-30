from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any

from alipay import AliPay

from app.core.config import settings


@dataclass(frozen=True)
class ProductConfig:
    code: str
    subject: str
    description: str
    amount_cents: int
    reward_points: int = 0
    vip_days: int = 0


PRODUCTS: dict[str, ProductConfig] = {
    "vip_yearly": ProductConfig(
        code="vip_yearly",
        subject="充值一年会员（赠送3000点）",
        description="VIP 顺延 1 年，并赠送 3000 积分",
        amount_cents=29900,
        reward_points=3000,
        vip_days=365,
    ),
    "points_100": ProductConfig(
        code="points_100",
        subject="充值点数（100点）",
        description="充值 100 积分",
        amount_cents=1000,
        reward_points=100,
    ),
    "points_300": ProductConfig(
        code="points_300",
        subject="充值点数（300点）",
        description="充值 300 积分",
        amount_cents=2900,
        reward_points=300,
    ),
    "points_1200": ProductConfig(
        code="points_1200",
        subject="充值点数（1200点）",
        description="充值 1200 积分",
        amount_cents=9900,
        reward_points=1200,
    ),
}


class AlipayError(RuntimeError):
    pass


class AlipayConfigError(AlipayError):
    pass


class AlipayVerificationError(AlipayError):
    pass


@dataclass
class PrecreateResult:
    qr_code: str
    out_trade_no: str


def get_product(code: str) -> ProductConfig:
    product = PRODUCTS.get(code)
    if not product:
        raise AlipayError(f"Unsupported product code: {code}")
    return product


def amount_yuan_from_cents(amount_cents: int) -> str:
    return f"{Decimal(amount_cents) / Decimal(100):.2f}"


def _normalize_pem(key_text: str, kind: str) -> str:
    raw = (key_text or "").strip()
    if not raw:
        raise AlipayConfigError(f"Missing Alipay {kind}")
    if "BEGIN" in raw:
        return raw
    cleaned = "".join(raw.split())
    if kind == "private key":
        header = "-----BEGIN PRIVATE KEY-----"
        footer = "-----END PRIVATE KEY-----"
    else:
        header = "-----BEGIN PUBLIC KEY-----"
        footer = "-----END PUBLIC KEY-----"
    chunks = [cleaned[i : i + 64] for i in range(0, len(cleaned), 64)]
    return f"{header}\n" + "\n".join(chunks) + f"\n{footer}"


def _client() -> AliPay:
    if not settings.alipay_app_id:
        raise AlipayConfigError("Missing ALIPAY_APP_ID")
    return AliPay(
        appid=settings.alipay_app_id,
        app_notify_url=settings.alipay_notify_url,
        app_private_key_string=_normalize_pem(settings.alipay_private_key, "private key"),
        alipay_public_key_string=_normalize_pem(settings.alipay_public_key, "public key"),
        sign_type="RSA2",
        debug="sandbox" in settings.alipay_gateway,
    )


def create_precreate_order(*, out_trade_no: str, subject: str, amount_cents: int) -> PrecreateResult:
    result = _client().api_alipay_trade_precreate(
        subject=subject,
        out_trade_no=out_trade_no,
        total_amount=amount_yuan_from_cents(amount_cents),
    )
    if result.get("code") != "10000":
        raise AlipayError(result.get("sub_msg") or result.get("msg") or "Alipay precreate failed")
    qr_code = result.get("qr_code")
    if not qr_code:
        raise AlipayError("Alipay did not return qr_code")
    return PrecreateResult(qr_code=qr_code, out_trade_no=out_trade_no)


def query_order(out_trade_no: str) -> dict[str, Any]:
    result = _client().api_alipay_trade_query(out_trade_no=out_trade_no)
    if result.get("code") not in {"10000", "40004"}:
        raise AlipayError(result.get("sub_msg") or result.get("msg") or "Alipay query failed")
    return result


def verify_signature(params: dict[str, Any]) -> bool:
    sign = params.get("sign")
    if not sign:
        raise AlipayVerificationError("Missing sign")
    unsigned = {k: v for k, v in params.items() if k != "sign" and v not in (None, "")}
    ok = _client().verify(unsigned, sign)
    if not ok:
        raise AlipayVerificationError("Invalid Alipay signature")
    return True
