# 演说大师（SpeechPro）

演说大师是面向演讲、表达、路演、短视频口播和心理信念训练的 AI 产品。当前包含 Web 端、FastAPI 后端和微信小程序源码。

生产 API/站点：`https://speech.xuebage.top`

本仓库保存可交接开发所需的源码、配置模板、部署脚本和文档；真实密钥、运行数据库、上传文件、构建产物和依赖目录不进入 GitHub。

## 核心能力

- 讲稿生成：对话式梳理、快速表单生成、流式输出。
- 视频/音频分析：上传演讲素材，生成结构化评测报告。
- 演说信念/心理顾问：围绕表达卡点做陪练。
- 用户体系：注册登录、JWT、积分、VIP、签到、历史记录。
- 管理后台：用户管理、Prompt 控制、Provider 配置、功能开关。
- 用户表达记忆：长期保存身份、场景、受众、风格、表达问题等。
- 微信小程序：原生小程序页面、静默登录、深浅色主题、签到/充值/历史等。
- 讯飞语音识别：WebSocket 实时识别链路。
- 支付能力：支付宝 Web/当面付历史方案，微信小程序支付预留配置与文档。

## 技术栈

- 前端：React 19、TypeScript、Vite、Tailwind、React Router。
- 后端：FastAPI、SQLAlchemy、PostgreSQL、JWT、Uvicorn 多 worker。
- 小程序：微信原生 Mini Program（`miniprogram/`）。
- AI：后端代理多 Provider，支持主/备模型、联网搜索、流式输出。
- 部署：Ubuntu + Nginx + systemd + HTTPS。

## 目录结构

- `src/`：Web 前端源码。
- `backend/app/`：FastAPI 后端源码。
- `backend/tests/`：后端回归测试。
- `miniprogram/`：微信小程序源码。
- `deploy/`：Nginx、systemd、Docker/部署配置。
- `docs/`：PRD、开发、部署、支付、语音识别、备份恢复等文档。
- `.env.example` / `backend/.env.example`：环境变量模板，只保留占位符。

## 快速开始

### Web 前端

```bash
npm install
cp .env.example .env.local
npm run dev
```

默认前端开发端口：`3000`。

### 后端

```bash
cd backend
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install -r requirements-dev.txt  # 需要运行测试时安装
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

健康检查：`GET /api/health`

### 微信小程序

用微信开发者工具导入 `miniprogram/` 目录。真实体验版需在微信开发者工具中重新上传；修改源码不会自动同步到用户手机。

## 常用命令

```bash
npm run lint              # Web TypeScript 检查
npm run build             # Web 构建
npm run build:deploy      # 构建并同步到 /var/www/speechpro/
cd backend && pytest      # 后端测试
```

## 文档入口

- `docs/DEVELOPMENT.md`：架构、开发、部署、测试、常见坑。
- `docs/USER_GUIDE.md`：Web、小程序、后台使用说明。
- `docs/BACKUP_AND_RESTORE.md`：GitHub 备份范围与恢复流程。
- `docs/USER_EXPRESSION_MEMORY_SYSTEM.md`：用户表达记忆。
- `docs/XUNFEI_SPEECH_SETUP.md`：讯飞语音识别配置。
- `docs/WECHAT_PAY_MINIPROGRAM.md`：微信小程序支付配置。
- `docs/PAYMENT_CONFIG_HANDOFF.md`：支付配置交接、GitHub Secrets 名单和恢复步骤。
- `docs/PRD_SPEECHPRO.md`：产品需求文档。

## 交接原则

1. 真实 `.env`、API Key、支付密钥、数据库和上传文件只留服务器或安全密钥管理系统。
2. Web 源码构建后需要同步到 `/var/www/speechpro/` 才会在生产生效。
3. 后端源码修改后需要重启 `speechpro-api.service`。
4. 小程序源码修改后需要重新打包/上传体验版。
5. 任何计费、支付、积分、会员变更必须后端兜底和幂等。