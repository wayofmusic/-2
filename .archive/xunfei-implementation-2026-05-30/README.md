# 讯飞语音识别实现存档

**存档日期：** 2026-05-30  
**存档原因：** 文字重复问题未完全解决，用户选择回退到 Web Speech API

## 📦 存档内容

### 核心代码文件
- `useSpeechXunfei.ts` — 前端 WebSocket 语音识别 hook
- `xfyun_speech.py` — 后端讯飞 WebSocket 客户端服务
- `speech_ws.py` — 后端 WebSocket API 端点

### 文档文件
- `XUNFEI_ARCHIVE_2026-05-30.md` — 完整的实现复盘文档
- `XUNFEI_SPEECH_SETUP.md` — 配置指南
- `XUNFEI_IMPLEMENTATION_SUMMARY.md` — 实施总结
- `SPEECH_RECOGNITION_STRATEGY.md` — 方案对比

## 🔄 如何恢复

### 1. 恢复代码文件
```bash
cd /opt/speechpro

# 恢复前端文件
cp .archive/xunfei-implementation-2026-05-30/useSpeechXunfei.ts src/lib/

# 恢复后端文件
cp .archive/xunfei-implementation-2026-05-30/xfyun_speech.py backend/app/services/
cp .archive/xunfei-implementation-2026-05-30/speech_ws.py backend/app/api/routes/
```

### 2. 修改前端页面
在 `src/pages/SpeechGenerator.tsx` 和 `src/pages/Psychology.tsx` 中：

```typescript
// 修改导入
import { useSpeechRecognition } from "@/lib/useSpeechXunfei";

// 修改回调
const { isRecording, toggleRecording } = useSpeechRecognition((text, replace) => {
  if (replace) {
    setInput(text);
  } else {
    setInput((prev) => prev + text);
  }
});
```

### 3. 编译部署
```bash
npm run build
rsync -av --delete dist/ /var/www/speechpro/
systemctl restart speechpro-api.service
```

## ⚙️ 配置要求

### 后端环境变量（已配置）
```bash
XFYUN_APPID=
XFYUN_API_SECRET=
XFYUN_API_KEY=
```

### Nginx 配置（已配置）
WebSocket 支持已添加到 `/etc/nginx/sites-available/speechpro.conf`

### Python 依赖（已安装）
```bash
websockets==15.0.1
```

## 🐛 已知问题

### 未解决的问题
1. **文字重复** — 当讯飞修正文字时，可能出现重复字符
2. **ScriptProcessorNode 已废弃** — 应迁移到 AudioWorkletNode
3. **WebSocket 端点无认证** — 可能被滥用

### 尝试过的解决方案
1. ❌ 后端发送增量 — 讯飞修正导致增量计算错误
2. ⚠️ 前端简单增量 — 修正时重复
3. ❌ 缓冲区机制 — 文字丢失
4. ❓ 公共前缀算法 — 用户测试失败

## 💡 改进建议

### 如果重新启用
1. **禁用讯飞动态修正** — 设置 `dwa: ""` 关闭动态修正
2. **完全替换模式** — 每次都替换整个输入框内容
3. **编辑距离算法** — 使用 Levenshtein 距离找到最佳对齐

### 替代方案
1. **百度语音识别** — 可能有不同的修正策略
2. **Whisper 本地识别** — 完全离线，无额度限制
3. **混合方案** — 短句用实时识别，长段用离线识别

## 📚 参考文档

详细的实现过程、问题分析和解决方案，请查看：
- `XUNFEI_ARCHIVE_2026-05-30.md` — 完整复盘文档（17KB）

## 📊 实现统计

- **开发时间：** 约 2 小时
- **代码行数：** 
  - 前端：~300 行（useSpeechXunfei.ts）
  - 后端：~200 行（xfyun_speech.py + speech_ws.py）
- **尝试方案：** 6 个版本
- **解决问题：** 6 个（连接失败、自动停止、日志、清空、丢失、部分重复）
- **未解决问题：** 1 个（完全消除重复）

## 🎯 项目状态

**当前状态：** 已回退到 Web Speech API  
**讯飞代码：** 保留在项目中，未使用  
**配置状态：** 完整，随时可重新启用  
**测试状态：** 部分功能正常，文字重复问题未完全解决

---

**存档人：** Kiro AI Assistant  
**联系方式：** 通过 Hermes Agent 访问  
**最后更新：** 2026-05-30
