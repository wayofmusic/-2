# SpeechPro 生产部署说明

## 1. 构建

```bash
npm ci
cp .env.example .env.production
# 填写 .env.production
npm run build
```

如果你要按 `.env.production` 构建：

```bash
cp .env.production .env.local
npm run build
```

## 2. 上传静态文件

```bash
sudo mkdir -p /var/www/speechpro
sudo rsync -av --delete dist/ /var/www/speechpro/
```

## 3. 安装 Nginx

```bash
sudo apt-get update
sudo apt-get install -y nginx
```

## 4. 安装站点配置

```bash
sudo cp deploy/nginx/speechpro.conf /etc/nginx/sites-available/speechpro.conf
sudo ln -sf /etc/nginx/sites-available/speechpro.conf /etc/nginx/sites-enabled/speechpro.conf
sudo nginx -t
sudo systemctl reload nginx
```

## 5. 开 HTTPS

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

## 6. 管理员初始化

后台权限现在由自建后端控制，不再依赖 Firebase。

初始化步骤：

```bash
curl -X POST http://127.0.0.1:8000/api/admin/bootstrap-admin \
  -H 'Content-Type: application/json' \
  -d '{"email":"your-admin@example.com"}'
```

前提：
- `backend/.env` 中的 `ADMIN_BOOTSTRAP_EMAIL` 已设置为同一个邮箱
- 该邮箱已经先注册过普通账号
- 系统里还没有现成 admin

## 7. 验收清单

- 首页可正常打开
- 登录 / 注册可用
- `/api/health` 返回正常
- PostgreSQL 可读写
- 管理后台只对 admin 开放
- AI 功能在已配置 Gemini Key 时可用
- HTTPS 生效
- 刷新任意前端路由不会 404
