from __future__ import annotations

import base64
import json
import secrets
import time
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import httpx
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import settings
from app.services.alipay import amount_yuan_from_cents


class WechatPayError(RuntimeError):
    pass


class WechatPayConfigError(WechatPayError):
    pass


@dataclass
class WechatPrepayResult:
    prepay_id: str
    out_trade_no: str
    payment_params: dict[str, str]


def _normalize_private_key(key_text: str) -> str:
    raw = (key_text or '').strip()
    if not raw:
        raise WechatPayConfigError('Missing WECHAT_PAY_PRIVATE_KEY')
    if 'BEGIN' in raw:
        return raw
    cleaned = ''.join(raw.split())
    chunks = [cleaned[i:i + 64] for i in range(0, len(cleaned), 64)]
    return '-----BEGIN PRIVATE KEY-----\n' + '\n'.join(chunks) + '\n-----END PRIVATE KEY-----'


def _private_key():
    return serialization.load_pem_private_key(_normalize_private_key(settings.wechat_pay_private_key).encode('utf-8'), password=None)


def _rsa_sign(message: str) -> str:
    signature = _private_key().sign(
        message.encode('utf-8'),
        padding.PKCS1v15(),
        hashes.SHA256(),
    )
    return base64.b64encode(signature).decode('ascii')


def _ensure_config() -> None:
    missing = []
    for name in ('wechat_mini_app_id', 'wechat_pay_mch_id', 'wechat_pay_mch_serial_no', 'wechat_pay_private_key', 'wechat_pay_api_v3_key', 'wechat_pay_notify_url'):
        if not getattr(settings, name):
            missing.append(name.upper())
    if missing:
        raise WechatPayConfigError(f"Missing WeChat Pay config: {', '.join(missing)}")


def _authorization(method: str, url_path_with_query: str, body: str) -> str:
    timestamp = str(int(time.time()))
    nonce = secrets.token_urlsafe(16)
    message = f'{method}\n{url_path_with_query}\n{timestamp}\n{nonce}\n{body}\n'
    signature = _rsa_sign(message)
    return (
        'WECHATPAY2-SHA256-RSA2048 '
        f'mchid="{settings.wechat_pay_mch_id}",'
        f'nonce_str="{nonce}",'
        f'signature="{signature}",'
        f'timestamp="{timestamp}",'
        f'serial_no="{settings.wechat_pay_mch_serial_no}"'
    )


def _request_payment_params(prepay_id: str) -> dict[str, str]:
    timestamp = str(int(time.time()))
    nonce = secrets.token_urlsafe(16)
    package = f'prepay_id={prepay_id}'
    message = f'{settings.wechat_mini_app_id}\n{timestamp}\n{nonce}\n{package}\n'
    return {
        'timeStamp': timestamp,
        'nonceStr': nonce,
        'package': package,
        'signType': 'RSA',
        'paySign': _rsa_sign(message),
    }


def create_jsapi_order(*, out_trade_no: str, openid: str, subject: str, amount_cents: int) -> WechatPrepayResult:
    _ensure_config()
    body_dict = {
        'appid': settings.wechat_mini_app_id,
        'mchid': settings.wechat_pay_mch_id,
        'description': subject[:127],
        'out_trade_no': out_trade_no,
        'notify_url': settings.wechat_pay_notify_url,
        'amount': {'total': amount_cents, 'currency': 'CNY'},
        'payer': {'openid': openid},
    }
    body = json.dumps(body_dict, ensure_ascii=False, separators=(',', ':'))
    path = '/v3/pay/transactions/jsapi'
    try:
        response = httpx.post(
            f'{settings.wechat_pay_api_base_url.rstrip("/")}{path}',
            headers={
                'Authorization': _authorization('POST', path, body),
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'User-Agent': 'SpeechPro-WeChatPay/1.0',
            },
            content=body.encode('utf-8'),
            timeout=30,
        )
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        raise WechatPayError(f'微信支付下单失败：HTTP {exc.response.status_code} - {exc.response.text[:300]}') from exc
    except httpx.HTTPError as exc:
        raise WechatPayError(f'微信支付连接失败：{exc}') from exc

    data = response.json()
    prepay_id = data.get('prepay_id')
    if not prepay_id:
        raise WechatPayError('微信支付未返回 prepay_id')
    return WechatPrepayResult(prepay_id=prepay_id, out_trade_no=out_trade_no, payment_params=_request_payment_params(prepay_id))


def decrypt_notify_resource(resource: dict[str, Any]) -> dict[str, Any]:
    key = (settings.wechat_pay_api_v3_key or '').encode('utf-8')
    if len(key) != 32:
        raise WechatPayConfigError('WECHAT_PAY_API_V3_KEY must be 32 bytes')
    try:
        nonce = resource['nonce'].encode('utf-8')
        ciphertext = base64.b64decode(resource['ciphertext'])
        associated_data = (resource.get('associated_data') or '').encode('utf-8')
        plaintext = AESGCM(key).decrypt(nonce, ciphertext, associated_data)
        return json.loads(plaintext.decode('utf-8'))
    except Exception as exc:
        raise WechatPayError(f'微信支付回调解密失败：{exc}') from exc


def trade_success(data: dict[str, Any]) -> bool:
    return data.get('trade_state') == 'SUCCESS'


def paid_at_from_wechat(data: dict[str, Any]) -> datetime | None:
    value = data.get('success_time')
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        return None


def amount_yuan(amount_cents: int) -> str:
    return amount_yuan_from_cents(amount_cents)
