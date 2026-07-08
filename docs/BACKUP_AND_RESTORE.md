# 演说大师 GitHub 备份与恢复

最后更新：2026-07-08

## 1. 备份目标

GitHub 仓库保存“可接手开发”的完整工程资料：

- Web 前端源码。
- FastAPI 后端源码与测试。
- 微信小程序源码。
- 配置模板、部署脚本、Nginx/systemd 示例。
- 产品文档、开发文档、使用文档、支付/语音/记忆等专题文档。

不提交到 GitHub：

- 真实 `.env*`、API Key、JWT Secret、微信 AppSecret、支付密钥。
- PostgreSQL 数据库、备份 SQL、SQLite/DB 文件。
- 上传文件、用户媒体、日志。
- `node_modules/`、`backend/.venv/`、`dist/`、`__pycache__/`、`.pytest_cache/`。
- 小程序私有 IDE 配置 `project.private.config.json`。

## 2. 当前生产信息

- 生产域名：`https://speech.xuebage.top`
- 服务器源码目录：`/opt/speechpro`
- Web 静态目录：`/var/www/speechpro/`
- 后端 systemd 服务：`speechpro-api.service`
- 后端监听：`127.0.0.1:8000`
- GitHub remote：`https://github.com/wayofmusic/-2.git`

## 3. GitHub 备份流程

```bash
cd /opt/speechpro

git status --short
npm run lint
npm run build
cd backend && source .venv/bin/activate && python -m compileall app && pytest
cd /opt/speechpro

git add -A

git diff --cached --name-only | grep -E '(^|/)\.env($|\.)|node_modules/|backend/\.venv/|dist/|__pycache__/|\.pyc$|\.pytest_cache/|project\.private\.config\.json|\.db$|\.sqlite$' && exit 1 || true

git commit -m "Backup SpeechPro production project"
git push origin main
```

如果远端 `main` 与服务器当前状态差异较大，而当前任务只是保存生产快照，可推送日期备份分支：

```bash
git checkout -B backup/speechpro-YYYYMMDD
git push -u origin backup/speechpro-YYYYMMDD
```

## 4. 数据库与上传文件单独备份

GitHub 不保存业务数据。生产迁移或灾备时应单独备份 PostgreSQL 和上传目录。

示例：

```bash
# 数据库，具体库名/用户以 backend/.env 为准
pg_dump "$DATABASE_URL" > speechpro-$(date +%Y%m%d-%H%M%S).sql

# 上传文件，路径以实际 STATIC/UPLOAD 配置为准
sudo tar -czf speechpro-uploads-$(date +%Y%m%d-%H%M%S).tar.gz /opt/speechpro/backend/static
```

备份文件应放在服务器安全目录或对象存储，不提交 GitHub。

## 5. 新服务器恢复步骤

### 5.1 克隆与依赖

```bash
git clone https://github.com/wayofmusic/-2.git speechpro
cd speechpro
npm install
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 5.2 配置环境变量

```bash
cd /opt/speechpro
cp .env.example .env.local
cp backend/.env.example backend/.env
```

补全：

- 数据库连接。
- JWT Secret。
- 管理员初始化账号。
- AI Provider Key。
- 讯飞语音识别 Key。
- 微信小程序 AppID/AppSecret。
- 支付相关配置。

真实值从安全渠道获取，不应出现在 GitHub。

### 5.3 恢复数据库和静态文件

```bash
psql "$DATABASE_URL" < speechpro-YYYYMMDD-HHMMSS.sql
sudo tar -xzf speechpro-uploads-YYYYMMDD-HHMMSS.tar.gz -C /
```

### 5.4 启动服务

```bash
cd /opt/speechpro
npm run build
sudo rsync -a --delete dist/ /var/www/speechpro/

cd backend
source .venv/bin/activate
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

生产建议用 systemd：

```ini
ExecStart=/opt/speechpro/backend/.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 4 --timeout-keep-alive 75
```

### 5.5 验证

```bash
curl http://127.0.0.1:8000/api/health
curl -I https://speech.xuebage.top/
```

再人工验证：

- 登录/注册/当前用户。
- 讲稿生成、心理顾问、视频分析。
- 历史记录和用户表达记忆。
- 小程序静默登录和核心页面。
- 管理端 Prompt、Provider、功能开关。
- 支付/充值功能只在沙箱或小额真实订单验证。

## 6. 接手开发检查清单

- [ ] `README.md`、`docs/DEVELOPMENT.md`、`docs/USER_GUIDE.md` 已读。
- [ ] GitHub 仓库可克隆。
- [ ] `.env.example` / `backend/.env.example` 只有占位符。
- [ ] `npm install && npm run build` 通过。
- [ ] `backend` 依赖安装成功，`python -m compileall app` 通过。
- [ ] 测试或已记录不可运行原因。
- [ ] Web 生产静态目录与源码构建目录区分清楚。
- [ ] 小程序发布需要微信开发者工具重新上传。
- [ ] 数据库、上传文件、支付密钥有单独安全备份。