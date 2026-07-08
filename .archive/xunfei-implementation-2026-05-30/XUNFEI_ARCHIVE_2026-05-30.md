# 讯飞语音识别实现存档

**存档日期：** 2026-05-30  
**状态：** 已回退到 Web Speech API，讯飞实现代码保留但未使用  
**原因：** 文字重复问题未完全解决，用户选择回退到原版

---

## 📋 目录

1. [背景与动机](#背景与动机)
2. [技术方案](#技术方案)
3. [完整实现](#完整实现)
4. [遇到的问题](#遇到的问题)
5. [尝试的解决方案](#尝试的解决方案)
6. [如何重新启用](#如何重新启用)
7. [未来改进方向](#未来改进方向)

---

## 背景与动机

### 原始问题
- SpeechPro 网页端使用 Web Speech API 进行语音识别
- Web Speech API 依赖 Google 服务器
- 在中国大陆无法访问，导致功能完全失效

### 解决目标
- 实现国内可用的语音识别功能
- 保持实时流式识别体验
- 免费或低成本方案

### 方案选择
选择**讯飞实时语音转写 WebSocket API**：
- ✅ 免费额度：500次/天
- ✅ 实时流式识别
- ✅ WebSocket 协议，易于集成
- ✅ 国内服务，网络稳定
- ✅ 支持中文识别

---

## 技术方案

### 架构设计

```
┌─────────────┐     WebSocket      ┌──────────────┐     WebSocket     ┌─────────────┐
│   浏览器    │ ─────────────────> │ FastAPI 后端 │ ───────────────> │  讯飞 API   │
│  麦克风录音  │                    │   中继服务    │                   │  语音识别    │
└─────────────┘                    └──────────────┘                   └─────────────┘
      │                                    │                                  │
      │ MediaRecorder                      │ audio_chunk_generator            │
      │ PCM 16kHz 16bit                    │ Base64 编码                       │
      │                                    │                                  │
      v                                    v                                  v
   音频块 ──────> WebSocket 消息 ──────> 讯飞识别 ──────> 累积文本 ──────> 前端显示
```

### 关键技术点

1. **音频采集**
   - 使用 `MediaRecorder` API 获取麦克风音频
   - 使用 `ScriptProcessorNode` 转换为 PCM 格式
   - 采样率：16kHz，位深：16bit，单声道

2. **WebSocket 通信**
   - 前端连接：`wss://speech.xuebage.top/api/ws/speech-recognition`
   - 后端中继：FastAPI WebSocket 端点
   - 讯飞 API：`wss://iat-api.xfyun.cn/v2/iat`

3. **认证机制**
   - 讯飞 API 使用 HMAC-SHA256 签名
   - 需要 APPID、APISecret、APIKey
   - 签名包含在 WebSocket URL 中

4. **文本处理**
   - 后端发送累积文本（cumulative）
   - 前端负责提取增量（delta）
   - 处理讯飞的动态修正（correction）

---

## 完整实现

### 1. 后端实现

#### 文件：`/opt/speechpro/backend/app/services/xfyun_speech.py`

**核心功能：**
- 讯飞 WebSocket 客户端
- 音频数据 Base64 编码
- 识别结果解析
- 动态修正检测

**关键配置：**
```python
params = {
    "domain": "iat",
    "language": "zh_cn",
    "accent": "mandarin",
    "vad_eos": 10000,  # VAD 超时 10 秒
    "dwa": "wpgs"      # 启用动态修正
}
```

**返回格式：**
```python
{
    "text": "累积的完整文本",
    "is_final": True/False
}
```

#### 文件：`/opt/speechpro/backend/app/api/routes/speech_ws.py`

**核心功能：**
- WebSocket API 端点 `/api/ws/speech-recognition`
- 接收前端音频块
- 调用讯飞服务
- 转发识别结果

**消息格式：**
```json
// 前端 -> 后端
{
  "type": "audio",
  "data": "base64_audio_data"
}
{
  "type": "stop"
}

// 后端 -> 前端
{
  "type": "final",
  "text": "累积文本"
}
```

#### 文件：`/opt/speechpro/backend/app/core/config.py`

**新增配置项：**
```python
xfyun_appid: str = Field(default="", env="XFYUN_APPID")
xfyun_api_secret: str = Field(default="", env="XFYUN_API_SECRET")
xfyun_api_key: str = Field(default="", env="XFYUN_API_KEY")
```

#### 文件：`/opt/speechpro/backend/.env`

**讯飞凭证：**
```bash
XFYUN_APPID=
XFYUN_API_SECRET=
XFYUN_API_KEY=
```

### 2. 前端实现

#### 文件：`/opt/speechpro/src/lib/useSpeechXunfei.ts`

**核心功能：**
- WebSocket 连接管理
- 麦克风音频采集
- PCM 格式转换
- 增量文本提取

**关键算法（最终版本）：**
```typescript
// 公共前缀算法
if (cumulativeText.startsWith(lastDisplayed)) {
  // 简单追加
  const deltaText = cumulativeText.slice(lastDisplayed.length);
  onResult(deltaText, false);
} else {
  // 找到最长公共前缀
  let commonPrefixLength = 0;
  for (let i = 0; i < Math.min(lastDisplayed.length, cumulativeText.length); i++) {
    if (lastDisplayed[i] === cumulativeText[i]) {
      commonPrefixLength = i + 1;
    } else {
      break;
    }
  }
  // 发送公共前缀之后的新内容
  const newPart = cumulativeText.slice(commonPrefixLength);
  onResult(newPart, false);
}
```

**音频处理：**
```typescript
// 使用 ScriptProcessorNode 转换为 PCM
const processor = audioContext.createScriptProcessor(4096, 1, 1);
processor.onaudioprocess = (e) => {
  const inputData = e.inputBuffer.getChannelData(0);
  const pcmData = convertFloat32ToPCM16(inputData);
  const base64Audio = arrayBufferToBase64(pcmData.buffer);
  ws.send(JSON.stringify({ type: 'audio', data: base64Audio }));
};
```

#### 文件修改：
- `/opt/speechpro/src/pages/SpeechGenerator.tsx` — 导入 `useSpeechXunfei`
- `/opt/speechpro/src/pages/Psychology.tsx` — 导入 `useSpeechXunfei`

### 3. Nginx 配置

#### 文件：`/etc/nginx/sites-available/speechpro.conf`

**WebSocket 支持：**
```nginx
location /api/ {
    proxy_pass http://127.0.0.1:8000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

### 4. 依赖安装

#### 后端：
```bash
pip install websockets==15.0.1
```

#### 前端：
无需额外依赖，使用浏览器原生 API

---

## 遇到的问题

### 问题时间线

| 时间 | 问题 | 严重程度 |
|------|------|----------|
| 初期 | WebSocket 连接失败 | 🔴 阻塞 |
| 初期 | 识别 4-5 个字就停止 | 🔴 阻塞 |
| 中期 | 日志不输出 | 🟡 调试困难 |
| 中期 | 文字重复 | 🔴 阻塞 |
| 中期 | 文字被清空 | 🔴 阻塞 |
| 后期 | 文字支离破碎 | 🔴 阻塞 |
| 最终 | 文字仍然重复 | 🔴 未解决 |

### 详细问题分析

#### 1. WebSocket 连接失败
**现象：** 点击麦克风显示"语音识别连接失败"  
**原因：** Nginx 缺少 WebSocket 升级 headers  
**解决：** 添加 `Upgrade` 和 `Connection` headers  
**状态：** ✅ 已解决

#### 2. 识别 4-5 个字就自动停止
**现象：** 说话稍有停顿就结束识别  
**原因：** VAD 超时设置太短（2000ms）  
**解决：** 增加到 10000ms（10秒）  
**状态：** ✅ 已解决

#### 3. 日志不输出
**现象：** 添加的 `logger.info()` 日志看不到  
**原因：** Logger 有效级别为 WARNING（30），INFO 被过滤  
**解决：** 改用 `logger.warning()` 确保日志可见  
**状态：** ✅ 已解决

#### 4. 文字重复
**现象：** 每个字都重复多次，例如 "我我我伟伟伟大大大"  
**原因：** 后端发送累积文本，前端直接追加导致重复  
**尝试方案：**
- ❌ 后端发送增量 → 讯飞修正导致增量计算错误
- ✅ 前端计算增量 → 部分解决，但修正时仍有问题  
**状态：** ⚠️ 部分解决

#### 5. 文字被清空
**现象：** 说了很长一段话，突然只剩最后一句  
**原因：** 讯飞频繁修正触发 `replace` 模式，清空输入框  
**解决：** 改为始终追加模式，不再清空  
**状态：** ✅ 已解决

#### 6. 文字支离破碎
**现象：** 大段内容丢失，只剩零散几个字  
**原因：** 缓冲区机制在多次修正时被覆盖，最后的缓冲文字未发送  
**解决：** 放弃缓冲区，改用简单增量算法  
**状态：** ✅ 已解决

#### 7. 文字仍然重复（最终未解决）
**现象：** 当讯飞修正文字时，出现重复字符  
**例子：**
```
已显示: "我伟大的思想不再沉默让"
收到:   "然后伟大的思想不再沉默让感"
算法:   slice(12) = "让感"
结果:   "我伟大的思想不再沉默让让感" ← 重复了"让"
```
**原因：** 讯飞动态修正导致累积文本不再以已显示文本开头  
**尝试方案：**
- ❌ 简单增量 `slice(lastDisplayed.length)` → 修正时重复
- ❓ 公共前缀算法 → 用户测试失败（未提供详细信息）  
**状态：** ❌ 未解决

---

## 尝试的解决方案

### 方案演进历史

#### v1: 后端发送增量
```python
# 后端计算增量
delta = new_text[len(last_text):]
yield {"type": "result", "text": delta}
```
**结果：** ❌ 失败  
**问题：** 讯飞修正文字时，增量计算错误

#### v2: 后端发送累积 + 前端直接追加
```typescript
// 前端直接追加
onResult(message.text, false);
```
**结果：** ❌ 失败  
**问题：** 文字重复

#### v3: 前端简单增量
```typescript
// 前端计算增量
const delta = cumulativeText.slice(lastDisplayed.length);
onResult(delta, false);
```
**结果：** ⚠️ 部分成功  
**问题：** 修正时重复

#### v4: 缓冲区机制
```typescript
// 收到修正时先缓冲，等下一条消息再发送
if (isCorrection) {
  buffer = newText;
} else {
  if (buffer) {
    onResult(buffer, false);
    buffer = null;
  }
  onResult(delta, false);
}
```
**结果：** ❌ 失败  
**问题：** 文字丢失

#### v5: 简单增量（放弃缓冲区）
```typescript
// 始终计算增量，不使用缓冲区
const delta = cumulativeText.slice(lastDisplayed.length);
onResult(delta, false);
```
**结果：** ⚠️ 部分成功  
**问题：** 修正时重复

#### v6: 公共前缀算法（最终版本）
```typescript
// 找到最长公共前缀，只发送之后的新内容
if (cumulativeText.startsWith(lastDisplayed)) {
  delta = cumulativeText.slice(lastDisplayed.length);
} else {
  commonPrefix = findLongestCommonPrefix(lastDisplayed, cumulativeText);
  delta = cumulativeText.slice(commonPrefix.length);
}
onResult(delta, false);
```
**结果：** ❓ 用户测试失败（未提供详细信息）  
**问题：** 未知

---

## 如何重新启用

### 快速切换步骤

#### 1. 修改前端导入
```bash
cd /opt/speechpro

# SpeechGenerator.tsx
sed -i 's|useSpeech"|useSpeechXunfei"|' src/pages/SpeechGenerator.tsx

# Psychology.tsx
sed -i 's|useSpeech"|useSpeechXunfei"|' src/pages/Psychology.tsx
```

#### 2. 修改回调函数
在两个文件中，将：
```typescript
const { isRecording, toggleRecording } = useSpeechRecognition((text) => {
  setInput((prev) => prev + text);
});
```

改为：
```typescript
const { isRecording, toggleRecording } = useSpeechRecognition((text, replace) => {
  if (replace) {
    setInput(text);
  } else {
    setInput((prev) => prev + text);
  }
});
```

#### 3. 编译并部署
```bash
npm run build
rsync -av --delete dist/ /var/www/speechpro/
```

#### 4. 验证后端配置
```bash
# 检查环境变量
cd /opt/speechpro/backend
source .venv/bin/activate
python -c "from app.core.config import get_settings; s = get_settings(); print(f'APPID: {s.xfyun_appid}')"

# 检查服务状态
systemctl status speechpro-api.service
```

### 完整文件列表

**需要保留的文件：**
- `/opt/speechpro/src/lib/useSpeechXunfei.ts` — 前端 WebSocket hook
- `/opt/speechpro/backend/app/services/xfyun_speech.py` — 讯飞客户端
- `/opt/speechpro/backend/app/api/routes/speech_ws.py` — WebSocket 端点
- `/opt/speechpro/backend/.env` — 讯飞凭证（已配置）
- `/etc/nginx/sites-available/speechpro.conf` — WebSocket 支持（已配置）

**文档文件：**
- `/opt/speechpro/docs/XUNFEI_SPEECH_SETUP.md` — 配置指南
- `/opt/speechpro/docs/XUNFEI_IMPLEMENTATION_SUMMARY.md` — 实施总结
- `/opt/speechpro/docs/SPEECH_RECOGNITION_STRATEGY.md` — 方案对比

---

## 未来改进方向

### 短期改进（如果重新启用）

#### 1. 禁用讯飞动态修正
```python
# 在 xfyun_speech.py 中修改
params = {
    "dwa": ""  # 关闭动态修正
}
```
**优点：** 文本流稳定，不会修正  
**缺点：** 准确度可能下降

#### 2. 完全替换模式
```typescript
// 前端始终替换整个输入框
onResult(cumulativeText, true);  // replace=true
```
**优点：** 简单可靠，不会重复  
**缺点：** 可能影响用户正在编辑的内容

#### 3. 编辑距离算法
```typescript
// 使用 Levenshtein 距离找到最佳对齐
const alignment = findBestAlignment(lastDisplayed, cumulativeText);
const delta = extractNewText(alignment);
onResult(delta, false);
```
**优点：** 最准确  
**缺点：** 复杂度高，性能开销大

### 中期改进

#### 1. 切换到百度语音识别
- 百度 API 可能有不同的修正策略
- 需要重新集成
- 免费额度：50000次/天（更多）

#### 2. 实施使用量监控
- 已有代码：`/opt/speechpro/backend/app/services/xfyun_usage_tracker.py`
- 需要集成到 WebSocket 端点
- 显示剩余额度

#### 3. 多服务商路由
- 已有代码：`/opt/speechpro/backend/app/services/speech_router.py`
- 讯飞 + 百度双备份
- 自动切换

### 长期改进

#### 1. 本地语音识别
- 使用 Whisper 模型
- 完全离线，无额度限制
- 需要 GPU 服务器

#### 2. 自定义语音模型
- 针对演讲场景微调
- 提高专业术语识别准确度
- 需要训练数据和算力

#### 3. 混合方案
- 短句用实时识别（讯飞/百度）
- 长段用离线识别（Whisper）
- 根据场景自动选择

---

## 技术债务

### 当前遗留问题

1. **文字重复问题未完全解决**
   - 公共前缀算法仍有问题
   - 需要更深入的调试和测试

2. **ScriptProcessorNode 已废弃**
   - 浏览器控制台显示警告
   - 应该迁移到 AudioWorkletNode
   - 但 AudioWorkletNode 需要单独的 JS 文件

3. **WebSocket 端点无认证**
   - 任何人都可以连接
   - 可能被滥用消耗额度
   - 应该添加 token 验证

4. **错误处理不完善**
   - 网络断开时的重连机制
   - 讯飞 API 错误的友好提示
   - 音频采集失败的降级方案

5. **性能优化空间**
   - 音频块大小可调优
   - WebSocket 消息批处理
   - 前端状态管理优化

### 代码质量问题

1. **日志级别混乱**
   - 使用 `logger.warning()` 输出 INFO 级别信息
   - 应该修复 logger 配置

2. **类型定义不完整**
   - `useSpeechXunfei.ts` 有 TypeScript 错误
   - 需要补充类型定义

3. **测试覆盖不足**
   - 没有单元测试
   - 没有集成测试
   - 完全依赖手动测试

---

## 参考资料

### 讯飞 API 文档
- [实时语音转写 WebSocket API](https://www.xfyun.cn/doc/asr/rtasr/API.html)
- [错误码说明](https://www.xfyun.cn/document/error-code)

### 相关技术文档
- [Web Audio API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)
- [MediaRecorder API](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder)
- [WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket)
- [FastAPI WebSocket](https://fastapi.tiangolo.com/advanced/websockets/)

### 项目文档
- `/opt/speechpro/docs/XUNFEI_SPEECH_SETUP.md`
- `/opt/speechpro/docs/XUNFEI_IMPLEMENTATION_SUMMARY.md`
- `/opt/speechpro/docs/SPEECH_RECOGNITION_STRATEGY.md`

---

## 总结

### 成就
- ✅ 成功集成讯飞 WebSocket API
- ✅ 实现实时流式语音识别
- ✅ 解决了大部分技术问题
- ✅ 建立了完整的文档体系

### 遗憾
- ❌ 文字重复问题未完全解决
- ❌ 用户体验未达到预期
- ❌ 最终选择回退到原版

### 经验教训
1. **实时语音识别比想象中复杂** — 不仅是技术集成，还要处理动态修正、网络延迟、用户体验
2. **增量算法的挑战** — 当数据源会修正历史时，简单的追加算法不够用
3. **日志的重要性** — 没有详细日志，调试几乎不可能
4. **迭代测试的必要性** — 每次修改都需要实际测试，不能假设会工作
5. **用户反馈的价值** — 需要更详细的测试反馈才能定位问题

### 未来展望
这次实现虽然未能完全成功，但积累了宝贵的经验和完整的代码基础。如果未来需要重新启用或改进，可以基于这次的工作快速迭代。

**建议的下一步：**
1. 如果重新启用，先尝试禁用讯飞动态修正（`dwa: ""`）
2. 如果仍有问题，考虑切换到百度语音识别
3. 长期考虑使用 Whisper 本地识别方案

---

**存档人：** Kiro AI Assistant  
**存档日期：** 2026-05-30  
**项目状态：** 已回退到 Web Speech API，讯飞代码保留待用
