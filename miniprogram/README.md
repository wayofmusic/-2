# 演说大师微信小程序

这是 SpeechPro / 演说大师的小程序前端 MVP，使用原生微信小程序结构，后端复用 `https://speech.xuebage.top/api`。

## 打开方式

1. 安装微信开发者工具。
2. 选择“导入项目”。
3. 项目目录选择本目录：`miniprogram/`。
4. AppID 使用：`wx10069fe6f9db890a`。
5. 编译运行。

## 已接入接口

- `POST /api/mp/auth/login`：微信 code 登录并换取 SpeechPro JWT。
- `GET /api/auth/me`：获取当前用户。
- `POST /api/ai/speech/chat`：讲稿访谈对话。
- `POST /api/ai/speech/finalize`：整理生成最终讲稿。
- `POST /api/ai/psychology/chat`：心理疏导对话。

## 注意

- AppSecret 不在小程序前端中保存，只在服务器 `backend/.env`。
- 微信后台必须配置 `https://speech.xuebage.top` 为 request 合法域名。
- 第一版暂不接支付、视频/音频分析；支付后续应接微信支付小程序支付。
