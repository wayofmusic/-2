# 演说大师：本地服务器自建版架构建议

## 目标

把当前 Firebase + 前端直连 AI 的结构，改造成：
- 前端：静态站点
- 后端：自建 API 服务
- 数据库：自建 PostgreSQL
- 鉴权：自建 JWT / Session
- AI：后端代理 Gemini
- 域名：Nginx + HTTPS

这样做的好处：
- 数据在你自己的服务器
- 不再依赖 Firebase
- Gemini Key 不暴露给浏览器
- 更适合长期正式运营

---

## 推荐正式架构

### 1. 前端
- React + Vite 构建后的 `dist/`
- 用 Nginx 托管
- 域名示例：`app.yourdomain.com`

### 2. 后端
推荐：
- Node.js + Fastify / NestJS
或
- Python + FastAPI

后端职责：
- 注册 / 登录 / JWT 鉴权
- 用户资料管理
- 积分 / 会员 / 打卡逻辑
- 管理后台接口
- 讲稿生成 / 心理疏导 / 视频分析的 AI 代理
- 数据访问层

### 3. 数据库
推荐：PostgreSQL 16+

原因：
- 结构化数据很适合本项目
- 支持事务，适合积分扣减
- 后续统计、后台查询更方便
- 比 Firestore 更适合你现在这种“本地服务器正式部署”路线

### 4. 文件存储
如果你后续要保留用户上传的视频/音频文件：
- 小规模可先存在服务器本地目录
- 正式建议：MinIO（自建 S3 兼容对象存储）

### 5. 反向代理
- Nginx
- HTTPS 用 certbot / Let's Encrypt

---

## 从当前 Firebase 数据模型映射到 PostgreSQL

### users
对应当前 `users/{uid}`

建议表：`users`
字段建议：
- id (uuid, pk)
- email (unique)
- password_hash
- display_name
- photo_url
- points
- credits
- tier
- vip_expires_at
- role
- theme
- locale
- check_in_count
- last_check_in_at
- created_at
- updated_at

### chat_history
当前项目实际使用的是 `chat_history`

建议拆成两张表：

`chat_sessions`
- id
- user_id
- type (`speech` / `psychology`)
- title
- extra_data (jsonb)
- created_at
- updated_at

`chat_messages`
- id
- session_id
- role
- content
- sort_order
- created_at

### knowledge_base
对应当前 `knowledgeBase`

建议表：`knowledge_items`
- id
- title
- module
- keywords
- content
- created_at
- updated_at

### settings
当前 Firestore 里至少有：
- settings/prompts
- settings/apiConfig

建议拆成：

`system_prompts`
- id
- video_analysis_prompt
- speech_generator_chat_prompt
- speech_interview_prompt
- psychology_prompt
- updated_at

`ai_provider_configs`
- id
- provider_type
- custom_base_url
- custom_model
- is_paid_enabled
- paid_base_url
- paid_model
- updated_at

注意：
敏感密钥不要存数据库明文，优先放服务端环境变量；如果必须入库，至少加密。

---

## 必需接口清单

### 认证
- POST `/api/auth/register`
- POST `/api/auth/login`
- POST `/api/auth/logout`
- GET `/api/auth/me`

### 用户
- GET `/api/me/profile`
- PATCH `/api/me/profile`
- POST `/api/me/check-in`

### 会员/积分
- POST `/api/billing/upgrade-vip`
- POST `/api/billing/recharge`

### 讲稿生成
- POST `/api/ai/speech/chat`
- POST `/api/ai/speech/finalize`

### 心理疏导
- POST `/api/ai/psychology/chat`

### 视频/音频分析
- POST `/api/ai/video-analysis`

### 历史记录
- GET `/api/history/:type`
- POST `/api/history/:type`
- PATCH `/api/history/:type/:id`

### 知识库 / 管理后台
- GET `/api/admin/users`
- PATCH `/api/admin/users/:id`
- GET `/api/admin/prompts`
- PUT `/api/admin/prompts`
- GET `/api/admin/knowledge`
- POST `/api/admin/knowledge`
- DELETE `/api/admin/knowledge/:id`

---

## 推荐迁移顺序

### Phase 1：先把数据库和后端搭起来
1. 起 PostgreSQL
2. 建表
3. 做后端 API
4. 先实现 email/password 登录
5. 先实现用户资料、打卡、积分、历史记录

### Phase 2：前端从 Firebase 切到你的后端
1. 替换 auth 逻辑
2. 替换 Firestore 调用
3. 改 Zustand user store 的用户结构
4. 改管理后台的数据来源

### Phase 3：把 Gemini 迁到后端
1. 前端不再直接拿 Gemini key
2. 前端改调用 `/api/ai/*`
3. 后端保存并调用 Gemini

### Phase 4：再决定要不要保留 Google 登录
如果先求跑通，建议：
- 第一版先只保留邮箱密码登录
- Google 登录后补

---

## 测试阶段你至少需要准备哪些 key / 密钥

### 必需（最低可运行）
1. `POSTGRES_PASSWORD`
   - PostgreSQL 数据库密码

2. `JWT_SECRET`
   - 用于签发登录 token
   - 必须是高强度随机字符串

3. `GEMINI_API_KEY`
   - 用于讲稿生成 / 心理疏导 / 视频分析
   - 测试阶段再补也行

### 建议但不是第一阶段必须
4. `ADMIN_BOOTSTRAP_EMAIL`
   - 首个管理员邮箱
   - 仅用于初始化管理员账号

5. `GOOGLE_CLIENT_ID`
6. `GOOGLE_CLIENT_SECRET`
   - 如果你要保留 Google 登录，再补
   - 如果先只做邮箱密码登录，这两个可以先不要

7. `SMTP_HOST`
8. `SMTP_PORT`
9. `SMTP_USER`
10. `SMTP_PASS`
   - 如果要做邮件验证码/找回密码，再补
   - 第一版可不做

### 如果你要对象存储
11. `MINIO_ROOT_USER`
12. `MINIO_ROOT_PASSWORD`
13. `MINIO_BUCKET`
   - 如果要存用户上传的视频/音频，再补
   - 第一版可以先不做持久化上传

### 域名 / HTTPS 相关
14. 域名 DNS 已解析到你的服务器公网 IP
15. 如果用 certbot HTTP challenge，一般不需要额外 key
16. 如果你用 DNS challenge，才需要 DNS 服务商 API Token

---

## 我对你当前场景的建议

你现在最稳的路线不是“继续修 Firebase”，而是：

### 推荐路线
1. 前端继续用现在这个项目
2. 新建一个本地后端服务
3. 本地数据库直接用 PostgreSQL
4. 第一版只做：
   - 邮箱密码登录
   - 用户表
   - 打卡 / 积分 / 会员
   - 历史记录
   - 管理员后台
   - Gemini 后端代理
5. Google 登录、邮件系统、对象存储放第二阶段

这样最省事，也最像真正长期可运营的系统。

---

## 下一步我可以继续帮你做的事

### 方案 A（推荐）
我直接开始给你设计并生成：
- PostgreSQL 表结构 SQL
- 后端 API 路由清单
- 前端哪些文件要改
- 分阶段改造计划

### 方案 B
我直接开始在仓库旁边给你搭一个后端骨架
比如：
- `backend/` FastAPI 或 Node/Fastify
- 数据库 schema
- 登录接口
- 用户接口

如果你要速度最快，我建议：
- 后端选 FastAPI
- 数据库选 PostgreSQL
- 前端先不动样式，只替换数据源
