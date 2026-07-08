# 演说大师开发文档

最后更新：2026-07-08

## 1. 技术架构

演说大师由三部分组成：

1. Web 前端：React + Vite，源码在 `src/`。
2. 后端 API：FastAPI + SQLAlchemy + PostgreSQL，源码在 `backend/app/`。
3. 微信小程序：原生 Mini Program，源码在 `miniprogram/`。

生产部署采用 Nginx 反向代理：

- Web 静态文件：`/var/www/speechpro/`
- 后端服务：`speechpro-api.service`
- 后端监听：`127.0.0.1:8000`
- 对外域名：`https://speech.xuebage.top`

## 2. 关键目录

### Web 前端

- `src/pages/`：页面级组件，例如讲稿生成、视频分析、设置、后台。
- `src/components/`：通用组件、历史面板、记忆管理等。
- `src/lib/api.ts`：统一 API 请求、Token、超时处理。
- `src/lib/history.ts`：历史记录 API。
- `src/lib/useSpeechXunfei.ts`：讯飞语音识别 WebSocket Hook。

### 后端

- `backend/app/main.py`：FastAPI 入口。
- `backend/app/api/router.py`：总路由注册。
- `backend/app/api/routes/`：AI、用户、后台、媒体、支付、历史、记忆、小程序等路由。
- `backend/app/models/`：SQLAlchemy 模型。
- `backend/app/schemas/`：Pydantic schema。
- `backend/app/services/`：AI Provider、Prompt 安全、联网搜索、记忆上下文、讯飞等服务。
- `backend/tests/`：回归测试。

### 微信小程序

- `miniprogram/app.js/json/wxss`：全局配置。
- `miniprogram/pages/index/`：首页。
- `miniprogram/pages/speech*`：讲稿相关页面。
- `miniprogram/pages/psychology/`：演说信念/心理顾问。
- `miniprogram/pages/video/`：视频/音频分析。
- `miniprogram/pages/me/`：我的/资料/主题/密码设置。
- `miniprogram/pages/memory/`：用户表达记忆。
- `miniprogram/components/`：可复用组件。
- `miniprogram/utils/`：API、鉴权、主题、历史管理。

## 3. 本地开发

### 3.1 前端

```bash
cd /opt/speechpro
npm install
cp .env.example .env.local
npm run dev
```

常用命令：

```bash
npm run lint
npm run build
npm run preview
```

### 3.2 后端

```bash
cd /opt/speechpro/backend
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install -r requirements-dev.txt  # 需要运行测试时安装
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

测试：

```bash
cd /opt/speechpro/backend
source .venv/bin/activate
pytest
python -m compileall app
```

### 3.3 小程序

1. 打开微信开发者工具。
2. 导入 `miniprogram/`。
3. AppID 使用真实小程序 AppID 或测试号。
4. 后端域名需在微信后台配置 request/upload/download 合法域名：`https://speech.xuebage.top`。
5. 体验版需要手动上传；源码修改不会自动推送到用户手机。

## 4. 环境变量

真实值只放本机 `.env.local`、`backend/.env` 或 systemd 环境，不提交 GitHub。

常见后端变量：

- `DATABASE_URL`
- `JWT_SECRET`
- `ADMIN_BOOTSTRAP_EMAIL`
- `GEMINI_API_KEY` 或其他 Provider Key
- `XFYUN_APPID`
- `XFYUN_API_SECRET`
- `XFYUN_API_KEY`
- `WECHAT_MINI_APP_ID`
- `WECHAT_MINI_APP_SECRET`
- `WECHAT_PAY_MCH_ID`
- `WECHAT_PAY_MCH_SERIAL_NO`
- `WECHAT_PAY_PRIVATE_KEY`
- `WECHAT_PAY_API_V3_KEY`
- `WECHAT_PAY_NOTIFY_URL`

`.env.example` 只能写空值或占位符。

## 5. 生产部署

### 5.1 Web 前端

源码构建后不会自动生效，必须同步到 Nginx web root：

```bash
cd /opt/speechpro
npm run build
sudo rsync -a --delete dist/ /var/www/speechpro/
curl -I https://speech.xuebage.top/
```

### 5.2 后端

```bash
cd /opt/speechpro/backend
source .venv/bin/activate
python -m compileall app
sudo systemctl restart speechpro-api.service
sudo systemctl status speechpro-api.service --no-pager
curl http://127.0.0.1:8000/api/health
```

当前 systemd 典型命令：

```text
/opt/speechpro/backend/.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 4 --timeout-keep-alive 75
```

### 5.3 小程序发布

- 修改 `miniprogram/` 后，先做 JS/WXML/WXSS 基础检查。
- 用微信开发者工具预览。
- 需要体验版/正式版时，重新上传代码包。
- 注意小程序源码大小限制，压缩未使用图片，排除 docs、backups、node_modules、dist。

## 6. 重要开发规则

### AI Prompt 与安全

- 管理端 Prompt 优先于客户端硬编码默认值。
- 终稿、快速生成、视频分析等动态任务不能只用后台 Prompt；要把后台全局规则与本次用户输入组合。
- 普通客户端不应读取完整系统 Prompt 或知识库原文。
- 输出流式内容时，Prompt 安全边界和敏感内容过滤需保留。

### 计费与积分

- 点数扣减必须在后端执行。
- AI 成功返回后再扣费；失败不能扣费。
- 流式接口需要在流完成后安全扣费，后置扣费异常不能让用户端卡死。
- 订单结算必须幂等，已支付订单不能重复发放权益。

### 语音识别

- 使用 `useSpeechXunfei.ts`，不要误用浏览器 Web Speech API 的旧 Hook。
- 前端关闭 WebSocket 前必须发送 `{ "type": "stop" }`。
- 后端 Nginx 代理要支持 WebSocket Upgrade。
- 讯飞识别要处理累计文本和动态修正，避免重复追加。

### 小程序 UI

- 输入框优先使用原生键盘适配，除非真机截图证明需要手动键盘高度。
- 深浅色主题需要同步页面 WXSS、`app.json` 和运行时 `wx.setNavigationBarColor`。
- WXML 不支持复杂 JS 表达式，显示值在 JS 中预计算。
- AI Markdown 输出不要直接依赖 HTML 字符串，优先转成结构化 blocks 渲染。

## 7. 验证清单

- Web：`npm run lint && npm run build`。
- 后端：`python -m compileall app`、`pytest`。
- 健康检查：`curl http://127.0.0.1:8000/api/health`。
- 前端生产资源：确认 `/var/www/speechpro/` 中新 hash 资源已更新。
- 登录/注册/当前用户。
- 讲稿生成、心理顾问、视频分析、历史记录。
- 表达记忆提取、确认、注入。
- 小程序登录、首页、讲稿、心理、视频、我的、主题切换。
- 管理端 Prompt 保存后，相关 AI 路由实际读取后台值。

## 8. 新人接手建议

1. 先本地跑通 Web 和后端，不急着动生产。
2. 阅读 `README.md`、本文件、`docs/USER_GUIDE.md`、`docs/BACKUP_AND_RESTORE.md`。
3. 所有真实配置从安全渠道获取，不从 GitHub 寻找。
4. 修改生产前先备份数据库、上传目录、当前源码和 systemd/Nginx 配置。
5. 支付、计费、会员、AI Provider、Prompt 安全改动必须写回归测试或至少提供可复现验证命令。