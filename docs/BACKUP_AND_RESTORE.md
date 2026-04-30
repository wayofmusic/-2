# SpeechPro / 演说大师 GitHub 备份与恢复方案

备份时间：2026-04-30 08:12:05 UTC

## 1. 备份范围

本仓库用于备份当前 `speech.xuebage.top` 所用 SpeechPro 网站的前端、后端和部署方案。

已纳入 GitHub 备份：

- 前端源码：`src/`
- 前端构建与项目配置：`package.json`、`package-lock.json`、`vite.config.ts`、`tsconfig.json`、`index.html`、`Dockerfile`
- 后端源码：`backend/app/`
- 后端依赖与初始化文件：`backend/requirements.txt`、`backend/init.sql`、`backend/docker-compose.yml`
- 后端测试：`backend/tests/`
- 部署方案：`deploy/`
- 产品/工程方案文档：`docs/`
- 示例环境变量：`.env.example`、`backend/.env.example`

明确不纳入 GitHub：

- 真实密钥与运行时配置：`.env.local`、`backend/.env`
- 前端依赖目录：`node_modules/`
- 后端虚拟环境：`backend/.venv/`
- 前端构建产物：`dist/`
- Python 缓存、测试缓存、日志、数据库文件

## 2. 当前生产部署结构

- 域名：`speech.xuebage.top`
- 前端：React + Vite 静态站点，由 Nginx 提供访问
- 后端：FastAPI，systemd 服务名 `speechpro-api.service`
- 后端监听：`127.0.0.1:8000`
- 反向代理：Nginx 将 `/api/` 转发到后端
- 数据库：PostgreSQL
- 鉴权：JWT
- AI：后端代理 Gemini / 兼容模型配置

## 3. 恢复步骤

### 3.1 克隆仓库

```bash
git clone <GitHub 仓库地址> speechpro
cd speechpro
```

### 3.2 前端恢复

```bash
cp .env.example .env.local
npm install
npm run build
```

构建产物在：

```bash
dist/
```

### 3.3 后端恢复

```bash
cd backend
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

然后按实际生产环境补齐 `backend/.env` 中的真实值，例如：

- `DATABASE_URL` / PostgreSQL 连接信息
- `POSTGRES_PASSWORD`
- `JWT_SECRET`
- `ADMIN_BOOTSTRAP_EMAIL`
- `GEMINI_API_KEY`
- 支付、对象存储、视频分析等第三方服务密钥

### 3.4 数据库恢复

如果是全新环境，可以先参考：

```bash
cd backend
docker compose up -d
```

生产环境需要配合数据库备份进行恢复；本 GitHub 备份只保存代码和方案，不保存用户数据、订单数据、媒体文件或数据库 dump。

### 3.5 服务恢复

部署模板位于：

- Nginx：`deploy/nginx/speechpro.conf`
- systemd：`deploy/systemd/speechpro-api.service`
- 详细说明：`deploy/DEPLOYMENT.md`、`deploy/SELF_HOSTED_STACK.md`

恢复后验证：

```bash
curl -I https://speech.xuebage.top/
curl https://speech.xuebage.top/api/health
systemctl status speechpro-api.service
```

## 4. 备份安全原则

- 不把真实 `.env`、API Key、私钥、数据库密码提交到 GitHub。
- GitHub 只保存可复现的源码、依赖描述、部署模板和方案文档。
- 真实生产密钥应保存在服务器环境变量、密码管理器或 GitHub Actions Secrets 中。
- 数据库和用户上传文件需要单独做周期性备份。

## 5. 后续建议

- 为 PostgreSQL 增加每日自动 dump，并保存到独立对象存储。
- 为上传媒体文件增加对象存储生命周期和跨区域备份。
- 如果需要自动部署，再单独增加 GitHub Actions，但不要把生产密钥写入仓库文件。
