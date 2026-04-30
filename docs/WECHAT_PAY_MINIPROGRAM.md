# SpeechPro 微信小程序支付接入说明

## 已接入的业务流

小程序端：

1. 用户进入 `我的 → 充值 / 开通 VIP`。
2. 选择商品：
   - `vip_yearly`：VIP 年费会员，赠送 3000 积分
   - `points_100`：100 积分
   - `points_300`：300 积分
   - `points_1200`：1200 积分
3. 小程序调用后端 `POST /api/payments/wechat/jsapi-orders` 创建微信 JSAPI 订单。
4. 后端请求微信支付 `/v3/pay/transactions/jsapi` 获取 `prepay_id`。
5. 后端返回 `wx.requestPayment` 所需参数。
6. 小程序调用 `wx.requestPayment` 拉起微信支付。
7. 微信支付异步通知 `POST /api/payments/wechat/notify`。
8. 后端解密通知，校验订单金额，幂等发放 VIP/积分。

## 后端配置

真实支付需要在 `backend/.env` 配置以下变量，不要提交真实值：

```env
WECHAT_PAY_MCH_ID="商户号"
WECHAT_PAY_MCH_SERIAL_NO="商户 API 证书序列号"
WECHAT_PAY_PRIVATE_KEY="商户 API 私钥 PEM 或去头尾的一行文本"
WECHAT_PAY_API_V3_KEY="32字节 APIv3 密钥"
WECHAT_PAY_NOTIFY_URL="https://speech.xuebage.top/api/payments/wechat/notify"
WECHAT_PAY_API_BASE_URL="https://api.mch.weixin.qq.com"
```

小程序登录还需要已有配置：

```env
WECHAT_MINI_APP_ID="小程序 AppID"
WECHAT_MINI_APP_SECRET="小程序 AppSecret"
```

## 微信商户平台/小程序后台需要配置

1. 微信商户平台开通 JSAPI 支付能力。
2. 绑定小程序 AppID 与商户号。
3. 商户平台配置 APIv3 密钥。
4. 下载/生成商户 API 证书，取得证书序列号和私钥。
5. 支付回调 URL 使用：

```text
https://speech.xuebage.top/api/payments/wechat/notify
```

6. 小程序后台 request 合法域名需包含：

```text
https://speech.xuebage.top
```

## 安全与到账规则

- 商品价格和权益全部以后端 `app.services.alipay.PRODUCTS` 为准，小程序不能决定到账积分/VIP 天数。
- 支付订单写入 `payment_orders`，`provider='wechat'`。
- 回调会检查支付金额是否等于订单金额。
- `_mark_paid()` 已经是幂等逻辑：订单已支付时不会重复发放权益。
- 当前实现已完成 APIv3 通知资源解密；正式上线建议进一步接入微信平台证书验签，验证 `Wechatpay-Signature` 请求头。

## 验证

未配置微信支付密钥时，创建订单接口会返回缺少配置的错误，这是正常行为，表示不会生成假支付订单。

配置完成后测试路径：

1. 重启后端：`sudo systemctl restart speechpro-api.service`
2. 小程序重新导入/上传最新包。
3. 微信开发者工具用真机调试或体验版测试支付。
4. 支付完成后查看：
   - 小程序 `我的` 页面积分/VIP 状态
   - 数据库 `payment_orders.status`
   - 后端服务日志中的微信支付回调
