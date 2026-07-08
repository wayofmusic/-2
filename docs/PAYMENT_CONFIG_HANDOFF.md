# 支付配置交接说明

本仓库用于 SpeechPro / 演说大师开发交接和生产备份。支付配置按“配置结构入库、敏感凭据进 GitHub Secrets / 服务器环境变量”的方式管理。

## 已纳入仓库的内容

- 支付代码、订单、会员、积分、功能开关相关业务逻辑。
- `backend/.env.example` 中的支付变量名、生产回调路径、网关地址和小程序支付预留项。
- `docs/WECHAT_PAY_MINIPROGRAM.md` 中的小程序 JSAPI 支付接入说明。
- 本文档中的交接和恢复步骤。

## 已同步到 GitHub Secrets 的支付/小程序相关项

仓库：`wayofmusic/-2`

Secrets 名称：

- `ALIPAY_APP_ID`
- `ALIPAY_GATEWAY`
- `ALIPAY_RETURN_URL`
- `ALIPAY_NOTIFY_URL`
- `ALIPAY_PUBLIC_KEY`
- `ALIPAY_PRIVATE_KEY`
- `WECHAT_MINI_APP_ID`
- `WECHAT_MINI_APP_SECRET`

当前未同步的微信支付 JSAPI 项，原因是本机生产环境中尚未配置真实值或为空：

- `WECHAT_PAY_MCH_ID`
- `WECHAT_PAY_MCH_SERIAL_NO`
- `WECHAT_PAY_PRIVATE_KEY`
- `WECHAT_PAY_API_V3_KEY`
- `WECHAT_PAY_NOTIFY_URL`
- `WECHAT_PAY_API_BASE_URL`

说明：GitHub Secrets 的值不可从 GitHub 页面回读，只能被 Actions/有权限的部署流程使用；新开发者本地调试或新服务器恢复时，仍需要由管理员从生产服务器安全备份或密钥管理器重新注入真实值。

## 不直接明文提交的内容

即使仓库是 private，也不要把以下内容作为普通文件提交：

- 支付宝私钥、支付平台公钥明文。
- 微信小程序 AppSecret。
- 微信支付 APIv3 Key、商户 API 私钥、证书私钥。
- JWT Secret、AI Provider Key、讯飞 APISecret/APIKey。
- `backend/.env`、`.env.local` 等真实运行环境文件。
- 数据库、订单导出、上传文件、用户头像和媒体文件。

原因：private 仓库仍可能通过成员权限、fork、CI 日志、token 泄露、历史提交等方式扩散。敏感值放 GitHub Secrets 或服务器安全备份更适合交接。

## 新服务器恢复支付配置

1. 克隆仓库。
2. 复制配置模板：

```bash
cp backend/.env.example backend/.env
```

3. 从 GitHub Secrets / 生产服务器安全备份 / 密钥管理器取回真实值，写入 `backend/.env`。
4. 确认生产回调：

```env
ALIPAY_RETURN_URL="https://speech.xuebage.top"
ALIPAY_NOTIFY_URL="https://speech.xuebage.top/api/payments/alipay/notify"
WECHAT_PAY_NOTIFY_URL="https://speech.xuebage.top/api/payments/wechat/notify"
```

5. 对支付功能做小额或沙箱验证：

- 支付宝订单创建成功。
- 支付宝异步通知命中 `/api/payments/alipay/notify`。
- 微信支付开启前，后台功能开关保持关闭。
- 订单状态幂等更新，VIP/积分只发放一次。

## 维护规则

- 新增支付变量时，先加入 `backend/.env.example`，再写入本文档和相关专题文档。
- 真实值只进入 GitHub Secrets 或服务器真实 `.env*`，不要写入 README/文档正文。
- 提交前执行 staged 安全扫描，确认没有真实 `.env*`、私钥、证书、数据库进入 commit。
