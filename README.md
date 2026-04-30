# 演说大师（SpeechPro）

一个面向演讲训练场景的 AI Web 应用，包含：
- 讲稿生成
- 视频/音频分析评测
- 心理疏导陪练
- 用户积分 / 会员体系
- 自建后台管理

当前仓库已经进入“自建版”路线：
- 前端：React + Vite
- 后端：FastAPI
- 数据库：PostgreSQL
- 鉴权：JWT
- AI：后端代理 Gemini
- 部署：Nginx + HTTPS

## 目录结构

- `src/`：前端代码
- `backend/`：FastAPI 后端
- `deploy/`：Nginx、systemd、部署说明
- `docs/plans/`：改造计划文档

## 技术栈

### 前端
- React 19
- TypeScript
- Vite 6
- Tailwind CSS 4

### 后端
- FastAPI
- SQLAlchemy 2
- PostgreSQL
- JWT
- Passlib bcrypt
- Google GenAI SDK

## 一、先决条件

- Node.js 20+
- Python 3.11+
- PostgreSQL 16+（推荐）
- 一个可用的 Gemini API Key（测试 AI 功能时再补也行）

## 二、前端本地开发

1. 安装依赖

```bash
npm install
```

2. 复制前端环境变量

```bash
cp .env.example .env.local
```

3. 启动前端

```bash
npm run dev
```

默认地址：
- http://127.0.0.1:3000

说明：
前端已经不再需要 `VITE_GEMINI_API_KEY`。
AI 请求现在统一走你的后端 `/api/ai/*`。

## 三、后端本地开发

进入后端目录：

```bash
cd backend
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

后端健康检查：
- `GET /api/health`

后端详细说明见：
- `backend/README.md`

## 四、数据库

推荐：PostgreSQL。

最快起步方式：

```bash
cd backend
docker compose up -d
```

默认会启动：
- `postgres:16-alpine`

你需要在 `backend/.env` 中配置：
- `POSTGRES_PASSWORD`
- `JWT_SECRET`
- `ADMIN_BOOTSTRAP_EMAIL`
- `GEMINI_API_KEY`

## 五、当前前后端对接状态

已经切换到自建 API 的模块：
- 登录 / 注册
- 当前用户信息
- 用户资料修改
- 密码修改
- 每日签到
- 会员升级 / 积分充值
- 聊天历史记录
- 管理后台用户列表
- 提示词配置
- 知识库管理
- 讲稿生成
- 心理疏导
- 视频分析

说明：
当前数据、鉴权、AI 都已经统一走你自己的后端。
前端不再直接调用 Firebase，也不再直接调用 Gemini。

## 六、生产部署

### 前端
构建：

```bash
npm run build
```

产物目录：
- `dist/`

### Nginx
站点配置模板：
- `deploy/nginx/speechpro.conf`

这个配置已经支持：
- 前端静态文件
- `/api/` 反向代理到 `127.0.0.1:8000`

### systemd
后端服务模板：
- `deploy/systemd/speechpro-api.service`

### 更完整部署说明
- `deploy/DEPLOYMENT.md`
- `deploy/SELF_HOSTED_STACK.md`

## 七、管理员初始化

后端不再依赖硬编码邮箱。

首次管理员初始化流程：
1. 先注册一个普通账号
2. 在 `backend/.env` 中设置：
   - `ADMIN_BOOTSTRAP_EMAIL=你的管理员邮箱`
3. 调用：
   - `POST /api/admin/bootstrap-admin`

系统会把这个邮箱对应的首个账号提升为 admin。

## 八、当前需要的 key / 密钥

最低必须：
- `POSTGRES_PASSWORD`
- `JWT_SECRET`
- `ADMIN_BOOTSTRAP_EMAIL`
- `GEMINI_API_KEY`

说明：
因为 AI 已经走后端代理，所以前端不再需要 Gemini key。

## 九、你接下来最推荐的顺序

1. 启动 PostgreSQL
2. 启动 backend
3. 启动 frontend
4. 用一个真实邮箱注册账号
5. 调用 bootstrap-admin 提升管理员
6. 配置域名、Nginx、HTTPS
7. 联调 AI 与后台配置

## 十、当前已完成的关键改造

- 去掉原始模板痕迹
- 前端登录从 Firebase 改为自建 JWT API
- 前端 profile / check-in / history / admin 数据改为走 `/api/*`
- 前端 AI 改为走后端 `/api/ai/*`
- 新增 FastAPI + PostgreSQL 后端骨架
- 增加 Nginx / systemd / docker-compose 部署文件
- 管理员权限改为后端 role 控制
- 前端与后端均已完成基础构建验证
