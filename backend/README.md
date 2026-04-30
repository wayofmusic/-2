# SpeechPro Backend

自建后端服务，替代项目原来的 Firebase / Firestore / 前端直连鉴权模式，并统一代理 Gemini AI 请求。

## 技术栈
- FastAPI
- SQLAlchemy 2
- PostgreSQL
- JWT
- Passlib bcrypt
- Google GenAI SDK

## 一、启动前需要的环境变量

复制：

```bash
cp .env.example .env
```

至少要补：
- `POSTGRES_PASSWORD`
- `JWT_SECRET`
- `ADMIN_BOOTSTRAP_EMAIL`
- `GEMINI_API_KEY`

## 二、本地开发启动

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

健康检查：
- `GET /api/health`

## 三、数据库

默认使用 PostgreSQL。
如果 `DATABASE_URL` 为空，将自动拼装：

```text
postgresql+psycopg://POSTGRES_USER:POSTGRES_PASSWORD@POSTGRES_SERVER:POSTGRES_PORT/POSTGRES_DB
```

## 四、当前已提供的接口

### 认证
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`

### 用户
- `GET /api/me/profile`
- `PATCH /api/me/profile`
- `PATCH /api/me/password`
- `POST /api/me/check-in`
- `POST /api/me/recharge`
- `POST /api/me/upgrade-vip`
- `POST /api/me/consume-points`

### 历史记录
- `GET /api/history/{type}`
- `POST /api/history/{type}`
- `PATCH /api/history/{type}/{session_id}`

其中 `{type}` 支持：
- `speech`
- `psychology`

### 前端公共配置读取
- `GET /api/app/prompts`
- `GET /api/app/ai-config`
- `GET /api/app/knowledge`

### AI 代理
- `POST /api/ai/speech/chat`
- `POST /api/ai/speech/finalize`
- `POST /api/ai/psychology/chat`
- `POST /api/ai/video-analysis`

### 管理后台
- `POST /api/admin/bootstrap-admin`
- `GET /api/admin/users`
- `PATCH /api/admin/users/{user_id}`
- `GET /api/admin/prompts`
- `PUT /api/admin/prompts`
- `GET /api/admin/ai-config`
- `PUT /api/admin/ai-config`
- `GET /api/admin/knowledge`
- `POST /api/admin/knowledge`
- `PUT /api/admin/knowledge/{item_id}`
- `DELETE /api/admin/knowledge/{item_id}`

## 五、管理员初始化

1. 先注册一个普通账号
2. 在 `.env` 里配置：

```env
ADMIN_BOOTSTRAP_EMAIL=your-admin@example.com
```

3. 调用：

```http
POST /api/admin/bootstrap-admin
Content-Type: application/json

{ "email": "your-admin@example.com" }
```

限制：
- 必须和 `ADMIN_BOOTSTRAP_EMAIL` 一致
- 只能在系统还没有 admin 时执行一次

## 六、部署建议

### 单机部署
- PostgreSQL
- FastAPI（uvicorn）
- Nginx 反向代理
- systemd 托管进程

### Docker 起步
仓库内提供了：
- `docker-compose.yml`
- `init.sql`

直接执行：

```bash
docker compose up -d
```

## 七、当前还没做的事

当前后端已经足够支撑：
- 鉴权
- 用户资料
- 签到 / 积分 / 会员
- 聊天历史
- 管理后台配置
- Gemini AI 代理

下一步建议继续补强：
1. Alembic 数据库迁移
2. 测试覆盖
3. 支付与订单体系
4. 更细致的权限控制与审计日志
