from datetime import datetime

from pydantic import BaseModel, Field


class PaymentOrderCreateRequest(BaseModel):
    product_code: str = Field(min_length=1, max_length=50)


class PaymentOrderPublic(BaseModel):
    out_trade_no: str
    product_code: str
    subject: str
    amount_cents: int
    amount_yuan: str
    status: str
    payment_url: str | None = None
    qr_code: str | None = None
    qr_code_image_url: str | None = None
    paid_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class WechatPaymentParams(BaseModel):
    timeStamp: str
    nonceStr: str
    package: str
    signType: str = "RSA"
    paySign: str


class PaymentOrderCreateResponse(BaseModel):
    order: PaymentOrderPublic
    payment_params: WechatPaymentParams | None = None


class PaymentOrderStatusResponse(BaseModel):
    order: PaymentOrderPublic
