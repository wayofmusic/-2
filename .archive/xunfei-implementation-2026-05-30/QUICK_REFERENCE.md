# 讯飞语音识别实现 - 快速参考

**存档日期：** 2026-05-30  
**项目：** SpeechPro (speech.xuebage.top)

---

## 🎯 一句话总结

尝试用讯飞 WebSocket API 替代 Web Speech API，解决了连接、停止、日志等 6 个问题，但文字重复问题未完全解决，最终回退到原版。

---

## 📂 存档位置

```
/opt/speechpro/.archive/xunfei-implementation-2026-05-30/
├── README.md                              # 存档说明
├── QUICK_REFERENCE.md                     # 本文件
├── useSpeechXunfei.ts                     # 前端 hook
├── xfyun_speech.py                        # 后端服务
├── speech_ws.py                           # WebSocket 端点
├── XUNFEI_ARCHIVE_2026-05-30.md          # 完整复盘（17KB）
├── XUNFEI_SPEECH_SETUP.md                # 配置指南
├── XUNFEI_IMPLEMENTATION_SUMMARY.md      # 实施总结
└── SPEECH_RECOGNITION_STRATEGY.md        # 方案对比
```

---

## ⚡ 快速恢复（3 步）

### 1. 恢复代码
```bash
cd /opt/speechpro
cp .archive/xunfei-implementation-2026-05-30/useSpeechXunfei.ts src/lib/
cp .archive/xunfei-implementation-2026-05-30/xfyun_speech.py backend/app/services/
cp .archive/xunfei-implementation-2026-05-30/speech_ws.py backend/app/api/routes/
```

### 2. 修改页面导入
```bash
# SpeechGenerator.tsx 和 Psychology.tsx
sed -i 's|useSpeech"|useSpeechXunfei"|' src/pages/SpeechGenerator.tsx
sed -i 's|useSpeech"|useSpeechXunfei"|' src/pages/Psychology.tsx
```

### 3. 编译部署
```bash
npm run build
rsync -av --delete dist/ /var/www/speechpro/
systemctl restart speechpro-api.service
```

---

## 🔑 关键信息

### 讯飞凭证（已配置在 `/opt/speechpro/backend/.env`）
```bash
XFYUN_APPID=
XFYUN_API_SECRET=
XFYUN_API_KEY=
```

### WebSocket 端点
- 前端连接：`wss://speech.xuebage.top/api/ws/speech-recognition`
- 后端监听：`ws://127.0.0.1:8000/api/ws/speech-recognition`
- 讯飞 API：`wss://iat-api.xfyun.cn/v2/iat`

### 免费额度
- 500 次/天
- 单次最长 60 秒

---

## ✅ 已解决的问题

1. ✅ WebSocket 连接失败 → 添加 Nginx headers
2. ✅ 识别 4-5 个字就停止 → VAD 超时增加到 10 秒
3. ✅ 日志不输出 → 改用 `logger.warning()`
4. ✅ 文字被清空 → 改为始终追加模式
5. ✅ 文字支离破碎 → 放弃缓冲区机制
6. ⚠️ 文字重复 → 部分解决（公共前缀算法）

---

## ❌ 未解决的问题

**文字重复：** 当讯飞修正文字时，可能出现重复字符

**例子：**
```
已显示: "我伟大的思想不再沉默让"
收到:   "然后伟大的思想不再沉默让感"
结果:   "我伟大的思想不再沉默让让感" ← 重复了"让"
```

---

## 💡 改进建议

### 方案 A: 禁用动态修正
```python
# 在 xfyun_speech.py 中修改
params = {
    "dwa": ""  # 关闭动态修正
}
```
**优点：** 文本流稳定  
**缺点：** 准确度可能下降

### 方案 B: 完全替换模式
```typescript
// 前端始终替换整个输入框
onResult(cumulativeText, true);
```
**优点：** 简单可靠  
**缺点：** 可能影响用户编辑

### 方案 C: 切换到百度
- 免费额度更多（50000次/天）
- 可能有不同的修正策略

### 方案 D: Whisper 本地识别
- 完全离线，无额度限制
- 需要 GPU 服务器

---

## 📊 实现统计

| 项目 | 数值 |
|------|------|
| 开发时间 | ~2 小时 |
| 前端代码 | ~300 行 |
| 后端代码 | ~200 行 |
| 尝试方案 | 6 个版本 |
| 解决问题 | 6 个 |
| 未解决问题 | 1 个 |

---

## 📚 详细文档

- **完整复盘：** `XUNFEI_ARCHIVE_2026-05-30.md` (17KB)
  - 背景与动机
  - 技术方案
  - 完整实现
  - 遇到的问题
  - 尝试的解决方案
  - 未来改进方向

- **配置指南：** `XUNFEI_SPEECH_SETUP.md`
  - 讯飞账号注册
  - 环境变量配置
  - 测试验证

- **实施总结：** `XUNFEI_IMPLEMENTATION_SUMMARY.md`
  - 架构设计
  - 代码结构
  - 部署步骤

- **方案对比：** `SPEECH_RECOGNITION_STRATEGY.md`
  - Web Speech API vs 讯飞 vs 百度
  - 优缺点分析

---

## 🎓 经验教训

1. **实时语音识别比想象中复杂** — 动态修正、网络延迟、用户体验都是挑战
2. **增量算法的挑战** — 当数据源会修正历史时，简单追加不够用
3. **日志的重要性** — 没有详细日志，调试几乎不可能
4. **迭代测试的必要性** — 每次修改都需要实际测试
5. **用户反馈的价值** — 需要详细的测试反馈才能定位问题

---

## 🔮 下次尝试建议

如果未来重新启用讯飞方案：

1. **先禁用动态修正** — 看看是否能消除重复问题
2. **收集详细日志** — 记录每次修正的具体内容
3. **小步迭代** — 每次只改一个地方，立即测试
4. **考虑替代方案** — 百度或 Whisper 可能更适合

---

**存档人：** Kiro AI Assistant  
**最后更新：** 2026-05-30  
**项目状态：** 已回退到 Web Speech API，代码保留待用
