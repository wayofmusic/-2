# 讯飞语音识别配置指南

## 概述

SpeechPro 已升级为使用讯飞（Xunfei）实时语音识别服务，替代原有的 Web Speech API。这样可以在中国大陆无需 VPN 即可使用语音识别功能。

## 为什么要替换？

原有的 Web Speech API 依赖 Google 服务器，在中国大陆无法访问。讯飞语音识别：
- ✅ 国内访问稳定
- ✅ 中文识别准确度高
- ✅ 每天 500 次免费调用
- ✅ 实时流式识别，体验流畅

## 配置步骤

### 1. 注册讯飞开放平台账号

访问 https://www.xfyun.cn/ 并注册账号。

### 2. 创建应用

1. 登录后进入控制台
2. 点击"创建新应用"
3. 选择"实时语音转写"服务
4. 填写应用信息：
   - 应用名称：SpeechPro（或自定义）
   - 应用平台：Web
   - 应用简介：演说大师语音识别

### 3. 获取凭证

创建应用后，在应用详情页面可以看到：
- **APPID**：应用唯一标识
- **APISecret**：API 密钥
- **APIKey**：API 密钥

### 4. 配置后端环境变量

编辑 `/opt/speechpro/backend/.env` 文件，添加以下配置：

```bash
# Xunfei Speech Recognition
XFYUN_APPID=your_app_id_here
XFYUN_API_SECRET=your_api_secret_here
XFYUN_API_KEY=
```

**重要**：将 `your_app_id_here` 等替换为实际的凭证。

### 5. 重启后端服务

```bash
sudo systemctl restart speechpro-api.service
```

### 6. 验证配置

访问 https://speech.xuebage.top，进入"演说讲稿生成"或"心理疏导"页面：

1. 点击麦克风图标
2. 允许浏览器麦克风权限
3. 开始说话
4. 应该能看到实时识别的文字

## 技术架构

### 前端
- 使用 `MediaRecorder` 录音
- 通过 WebSocket 连接到后端 `/api/ws/speech-recognition`
- 实时发送 PCM 音频流（16kHz 16bit mono）
- 接收识别结果并显示

### 后端
- FastAPI WebSocket 端点
- 转发音频流到讯飞 WebSocket API
- 处理认证和签名
- 返回识别结果给前端

## 免费额度

- **每天 500 次调用**
- 每次调用最长 60 秒
- 超出后按量计费：约 ¥0.003/次

对于个人或小团队使用，免费额度通常足够。

## 故障排查

### 1. 麦克风权限被拒绝

**症状**：点击麦克风按钮后提示"麦克风权限被拒绝"

**解决**：
- 点击浏览器地址栏左侧的锁图标
- 选择"网站设置"
- 将"麦克风"设置为"允许"

### 2. WebSocket 连接失败

**症状**：点击麦克风后提示"语音识别连接失败"

**检查**：
```bash
# 查看后端日志
journalctl -u speechpro-api.service -f

# 检查 WebSocket 端点
curl -i -N -H "Connection: Upgrade" -H "Upgrade: websocket" \
  http://127.0.0.1:8000/api/ws/speech-recognition
```

### 3. 讯飞认证失败

**症状**：后端日志显示 "Xunfei error: ..."

**检查**：
- 确认 `.env` 中的凭证正确
- 确认讯飞应用已启用"实时语音转写"服务
- 检查讯飞控制台的调用次数是否超限

### 4. 识别结果为空

**症状**：说话后没有文字显示

**检查**：
- 确认麦克风正常工作（在系统设置中测试）
- 确认说话音量足够大
- 查看浏览器控制台是否有错误

## 降级方案

如果讯飞服务不可用，可以临时切换回原有的 Web Speech API：

1. 编辑前端文件：
   - `/opt/speechpro/src/pages/SpeechGenerator.tsx`
   - `/opt/speechpro/src/pages/Psychology.tsx`

2. 将导入语句改回：
   ```typescript
   import { useSpeechRecognition } from "@/lib/useSpeech";
   ```

3. 重新编译前端：
   ```bash
   cd /opt/speechpro
   npm run build
   sudo rsync -a --delete dist/ /var/www/speechpro/
   ```

## 技术支持

- 讯飞开放平台文档：https://www.xfyun.cn/doc/
- 实时语音转写 API：https://www.xfyun.cn/doc/asr/rtasr/API.html
- SpeechPro 项目文档：`/opt/speechpro/docs/`

## 更新日志

- **2026-05-30**：初始版本，实现讯飞实时语音识别
