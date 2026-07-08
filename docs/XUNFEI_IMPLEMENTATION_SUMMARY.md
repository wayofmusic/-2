# SpeechPro 讯飞语音识别升级总结

## 已完成的工作

### 1. 后端实现 ✅

**新增文件：**
- `/opt/speechpro/backend/app/services/xfyun_speech.py` - 讯飞 WebSocket 客户端
- `/opt/speechpro/backend/app/api/routes/speech_ws.py` - WebSocket API 端点

**修改文件：**
- `/opt/speechpro/backend/app/core/config.py` - 添加讯飞配置项
- `/opt/speechpro/backend/app/api/router.py` - 注册 WebSocket 路由
- `/opt/speechpro/backend/requirements.txt` - 添加 websockets 依赖

**新增 API 端点：**
- `wss://speech.xuebage.top/api/ws/speech-recognition` - 实时语音识别 WebSocket

### 2. 前端实现 ✅

**新增文件：**
- `/opt/speechpro/src/lib/useSpeechXunfei.ts` - 讯飞语音识别 Hook

**修改文件：**
- `/opt/speechpro/src/pages/SpeechGenerator.tsx` - 使用新的语音识别
- `/opt/speechpro/src/pages/Psychology.tsx` - 使用新的语音识别

### 3. 部署 ✅

- 前端已编译并部署到 `/var/www/speechpro/`
- 后端服务已重启并正常运行
- WebSocket 端点已注册

### 4. 文档 ✅

- `/opt/speechpro/docs/XUNFEI_SPEECH_SETUP.md` - 完整配置指南
- `/opt/speechpro/backend/.env.example` - 添加讯飞配置示例

## 下一步：配置讯飞凭证

### 必须完成才能使用

语音识别功能需要讯飞 API 凭证才能工作。请按以下步骤配置：

#### 1. 注册讯飞账号

访问 https://www.xfyun.cn/ 并注册账号（免费）

#### 2. 创建应用

1. 登录讯飞控制台
2. 创建新应用
3. 选择"实时语音转写"服务
4. 获取三个凭证：
   - APPID
   - APISecret
   - APIKey

#### 3. 配置后端

编辑 `/opt/speechpro/backend/.env`，添加：

```bash
XFYUN_APPID=你的APPID
XFYUN_API_SECRET=你的APISecret
XFYUN_API_KEY=你的APIKey
```

#### 4. 重启服务

```bash
sudo systemctl restart speechpro-api.service
```

#### 5. 测试

访问 https://speech.xuebage.top，进入"演说讲稿生成"页面：
1. 点击麦克风图标
2. 允许麦克风权限
3. 开始说话
4. 应该能看到实时识别的文字

## 技术架构

### 工作流程

```
用户浏览器
    ↓ (麦克风录音)
MediaRecorder (PCM 16kHz)
    ↓ (WebSocket)
FastAPI Backend (/api/ws/speech-recognition)
    ↓ (WebSocket)
讯飞实时语音转写 API
    ↓ (识别结果)
FastAPI Backend
    ↓ (WebSocket)
用户浏览器 (显示文字)
```

### 优势

1. **无需 VPN**：讯飞服务器在国内，访问稳定
2. **实时识别**：流式传输，边说边显示
3. **免费额度**：每天 500 次调用
4. **高准确度**：讯飞中文识别领先

### 降级方案

如果讯飞服务不可用，可以切换回原有的 Web Speech API（需要 VPN）：

1. 修改前端导入：
   ```typescript
   // 从
   import { useSpeechRecognition } from "@/lib/useSpeechXunfei";
   // 改为
   import { useSpeechRecognition } from "@/lib/useSpeech";
   ```

2. 重新编译部署：
   ```bash
   cd /opt/speechpro
   npm run build
   sudo rsync -a --delete dist/ /var/www/speechpro/
   ```

## 故障排查

### 问题 1：点击麦克风无反应

**可能原因：**
- 讯飞凭证未配置
- 后端服务未启动

**检查：**
```bash
# 查看后端日志
journalctl -u speechpro-api.service -f

# 检查配置
grep XFYUN /opt/speechpro/backend/.env
```

### 问题 2：WebSocket 连接失败

**可能原因：**
- Nginx 未配置 WebSocket 支持

**检查：**
```bash
# 测试 WebSocket 端点
curl -i -N -H "Connection: Upgrade" -H "Upgrade: websocket" \
  http://127.0.0.1:8000/api/ws/speech-recognition
```

### 问题 3：识别结果为空

**可能原因：**
- 麦克风权限被拒绝
- 音频格式不正确

**检查：**
- 浏览器控制台（F12）查看错误
- 确认麦克风权限已允许

## 成本估算

### 免费额度
- 讯飞：500 次/天
- 每次最长 60 秒

### 超出后付费
- 约 ¥0.003/次
- 月使用 1000 次约 ¥1.5

对于个人或小团队，免费额度通常足够。

## 相关文档

- 完整配置指南：`/opt/speechpro/docs/XUNFEI_SPEECH_SETUP.md`
- 讯飞官方文档：https://www.xfyun.cn/doc/asr/rtasr/API.html
- WebSocket 协议：RFC 6455

## 更新日志

**2026-05-30**
- ✅ 实现讯飞实时语音识别
- ✅ 替换 Web Speech API
- ✅ 添加 WebSocket 端点
- ✅ 前端适配完成
- ✅ 部署到生产环境
- ⏳ 等待配置讯飞凭证

---

**当前状态：** 代码已部署，等待配置讯飞 API 凭证后即可使用。
