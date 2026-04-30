# 演说大师微信小程序

这是 SpeechPro / 演说大师的小程序前端，使用原生微信小程序结构，后端复用 `https://speech.xuebage.top/api`。

## 打开方式

1. 安装微信开发者工具。
2. 选择“导入项目”。
3. 项目目录选择本目录：`miniprogram/`。
4. AppID 使用微信小程序后台对应 AppID。
5. 编译运行。

## 已接入接口

- `POST /api/mp/auth/login`：微信 code 登录并换取 SpeechPro JWT。
- `GET /api/auth/me`：获取当前用户。
- `PATCH /api/users/profile`：绑定/修改昵称、邮箱、手机号。
- `PATCH /api/users/password`：设置或修改登录密码。
- `POST /api/ai/speech/chat`：讲稿访谈对话。
- `POST /api/ai/speech/finalize`：整理生成最终讲稿。
- `POST /api/ai/psychology/chat`：心理疏导对话。
- `POST /api/ai/video-analysis`：上传视频/音频并生成测评报告。

## 注意

- 小程序前端不保存后端密钥，密钥只放服务器环境配置。
- 微信后台必须配置 `https://speech.xuebage.top` 为 request/uploadFile 合法域名。
- 手机号目前支持用户手动填写；如需微信一键手机号授权，后续需要增加 `getPhoneNumber` 后端解密接口。
