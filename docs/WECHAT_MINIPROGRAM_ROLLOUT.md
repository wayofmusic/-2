# 演说大师微信小程序接入方案

## 目标

把现有 SpeechPro / 演说大师能力接入微信小程序，同时继续复用当前自建 FastAPI 后端、PostgreSQL 数据库、积分/会员/AI 分析等核心业务逻辑。

## 推荐架构

- 网页端继续保留：`https://speech.xuebage.top`
- 小程序端新增独立前端：建议放在仓库 `miniprogram/`
- 后端继续使用当前 FastAPI：`https://speech.xuebage.top/api`
- 小程序专用接口前缀：`/api/mp/*`
- 数据库继续使用当前 PostgreSQL

## 已完成的后端基础

### 配置项

后端支持以下本地环境变量：

```bash
WECHAT_MINI_APP_ID=""
WECHAT_MINI_APP_SECRET=""
```

真实值只写入服务器 `backend/.env`，不要提交到 GitHub。

### 用户表扩展

`users` 表新增微信身份字段：

- `wechat_openid`
- `wechat_unionid`
- `wechat_session_key`

服务启动时会自动补齐旧数据库缺失字段。

### 登录接口

```http
POST /api/mp/auth/login
Content-Type: application/json

{
  "code": "wx.login 返回的 code"
}
```

后端流程：

1. 使用 `WECHAT_MINI_APP_ID` 与 `WECHAT_MINI_APP_SECRET` 调用微信 `jscode2session`。
2. 拿到 `openid` / `session_key` / 可选 `unionid`。
3. 如果 `openid` 已绑定用户，则复用用户并更新 session key。
4. 如果是新 `openid`，自动创建用户。
5. 返回现有系统 JWT，与网页端鉴权机制一致。

返回示例：

```json
{
  "access_token": "JWT_TOKEN",
  "token_type": "bearer",
  "user": {
    "id": "...",
    "email": "wx_xxx@example.weixin.local",
    "display_name": "微信用户",
    "points": 50,
    "tier": "regular"
  }
}
```

## 小程序前端请求方式

```js
wx.login({
  success: async (res) => {
    wx.request({
      url: 'https://speech.xuebage.top/api/mp/auth/login',
      method: 'POST',
      data: { code: res.code },
      success: (loginRes) => {
        const token = loginRes.data.access_token
        wx.setStorageSync('speechpro_token', token)
      }
    })
  }
})
```

后续请求带：

```js
header: {
  Authorization: `Bearer ${wx.getStorageSync('speechpro_token')}`
}
```

## 微信公众平台需要配置的域名

在小程序后台配置：

### request 合法域名

```text
https://speech.xuebage.top
```

### uploadFile 合法域名

```text
https://speech.xuebage.top
```

如果后续启用对象存储直传，还要增加对象存储自定义域名。

### downloadFile 合法域名

```text
https://speech.xuebage.top
```

如果报告、音视频、图片走对象存储，也要增加对象存储域名。

## 后续开发优先级

1. 新建 `miniprogram/` 小程序前端项目，建议 Taro + React + TypeScript。
2. 实现微信登录、首页、我的页面。
3. 接入用户积分、会员状态、历史记录。
4. 接入讲稿生成与心理疏导。
5. 接入视频/音频分析。
6. 支付从支付宝网页支付另行扩展微信小程序支付，不要在小程序里直接用支付宝。

## 支付注意事项

小程序内付费建议接微信支付小程序支付：

- `/api/mp/payments/wechat/create-order`
- `/api/mp/payments/wechat/notify`
- `/api/mp/payments/wechat/query`

规则：

- 商品价格和权益发放必须在后端。
- 微信支付回调必须验签。
- 订单结算必须幂等，不能重复发积分或会员。
- 前端不能直接修改积分/会员。

## 审核合规提醒

- 准备用户协议和隐私政策。
- 上传音频/视频、头像昵称、AI 分析用途需要在隐私政策中说明。
- AI 生成内容需要适当提示和内容安全策略。
- 不建议第一版做“网页套壳 web-view”，长期应做原生/类原生小程序页面。
