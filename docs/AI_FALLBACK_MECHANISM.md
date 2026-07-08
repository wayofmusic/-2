# SpeechPro AI 端点自动降级机制

**实施日期：** 2026-05-30  
**问题：** 付费 AI 端点 API Key 失效导致讲稿生成失败  
**解决方案：** 实现自动降级机制，主端点失败时自动切换到备用端点

---

## 🎯 问题背景

### 原始错误
```
json.decoder.JSONDecodeError: Expecting value: line 1 column 1 (char 0)
POST /api/ai/speech/finalize HTTP/1.1" 500 Internal Server Error
```

### 根本原因
- 付费端点 `https://cli.deffc.cloudns.org/v1` 的 API Key 失效
- 返回 `401 Unauthorized - Invalid API key`
- 响应为空，导致 JSON 解析失败

---

## 🛠️ 实施的修复

### 1. 改进错误处理

**位置：** `/opt/speechpro/backend/app/services/ai_proxy.py`

**改进内容：**
```python
# 检查响应是否为空
if not response.content:
    logger.error(f"Empty response from {base_url}")
    raise HTTPException(status_code=502, detail='AI服务返回空响应，请稍后重试')

# 捕获 JSON 解析错误
try:
    data = response.json()
except Exception as e:
    logger.error(f"Failed to parse JSON: {response.text[:500]}")
    raise HTTPException(status_code=502, detail=f'AI服务返回无效响应: {str(e)}')

# 检查内容是否为空
text = _extract_openai_content(data)
if not text:
    logger.error(f"No content extracted from response")
    raise HTTPException(status_code=502, detail='AI服务返回空内容，请稍后重试')
```

### 2. 实现自动降级机制

**核心逻辑：**
```python
def generate_text(prompt: str, model: str = 'gemini-2.5-pro') -> str:
    provider = _current_provider_choice(for_finalize=True)
    
    # 尝试主端点（付费端点）
    if provider['kind'] == 'openai_compatible':
        try:
            return _text_via_openai_compatible(
                provider['base_url'], 
                provider['api_key'], 
                provider['model'], 
                prompt
            )
        except Exception as exc:
            logger.warning(f"Primary provider failed: {exc}")
            
            # 降级到备用端点（DeepSeek）
            config = _load_ai_config()
            if config and config.custom_base_url:
                logger.warning(f"Falling back to: {config.custom_base_url}")
                try:
                    return _text_via_openai_compatible(
                        config.custom_base_url,
                        config.custom_api_key,
                        config.custom_model,
                        prompt
                    )
                except Exception as fallback_exc:
                    logger.error(f"Fallback also failed: {fallback_exc}")
                    raise HTTPException(
                        status_code=502, 
                        detail=f'主端点和备用端点均失败'
                    )
            else:
                raise
    
    # Google Gemini 端点
    # ...
```

---

## 📊 当前配置

### AI 端点配置

| 用途 | 端点 | 模型 | 状态 |
|------|------|------|------|
| **主端点**（生成讲稿）| `https://cli.deffc.cloudns.org/v1` | `gpt-5.5` | ✅ 正常 |
| **备用端点**（降级）| `https://api.deepseek.com` | `deepseek-reasoner` | ✅ 待命 |
| **对话端点** | `https://api.deepseek.com` | `deepseek-reasoner` | ✅ 正常 |

### 降级策略

```
生成最终讲稿请求
    ↓
尝试 GPT-5.5 (主端点)
    ↓
成功？ ──Yes──> 返回结果
    ↓ No
记录警告日志
    ↓
尝试 DeepSeek (备用端点)
    ↓
成功？ ──Yes──> 返回结果
    ↓ No
返回 502 错误
```

---

## 🧪 测试结果

### 测试 1: 主端点正常工作
```bash
$ python /tmp/test_fallback.py

测试 1: 正常生成讲稿（使用 GPT-5.5）
✅ 成功生成
响应内容: 演讲的重要性在于它能有效传递思想、影响他人...
```

**结论：** ✅ GPT-5.5 正常工作，直接返回结果

### 测试 2: 主端点失败，自动降级
（模拟场景：API Key 失效）

**预期行为：**
1. 尝试 GPT-5.5，收到 401 错误
2. 记录警告日志：`Primary provider failed`
3. 自动切换到 DeepSeek
4. 记录警告日志：`Falling back to: https://api.deepseek.com`
5. 成功返回结果

### 测试 3: 两个端点都失败
（模拟场景：网络故障）

**预期行为：**
1. 尝试 GPT-5.5，失败
2. 尝试 DeepSeek，失败
3. 返回 502 错误：`主端点和备用端点均失败`

---

## 📝 日志监控

### 正常情况（主端点工作）
```
INFO: POST /api/ai/speech/finalize HTTP/1.1" 200 OK
```

### 降级情况（主端点失败，备用端点成功）
```
WARNING: Primary provider failed (https://cli.deffc.cloudns.org/v1): ...
WARNING: Falling back to custom provider: https://api.deepseek.com
INFO: POST /api/ai/speech/finalize HTTP/1.1" 200 OK
```

### 完全失败（两个端点都失败）
```
WARNING: Primary provider failed (https://cli.deffc.cloudns.org/v1): ...
WARNING: Falling back to custom provider: https://api.deepseek.com
ERROR: Fallback provider also failed: ...
ERROR: POST /api/ai/speech/finalize HTTP/1.1" 502 Bad Gateway
```

### 查看实时日志
```bash
# 查看最近的错误和警告
journalctl -u speechpro-api.service -n 100 --no-pager | grep -E "WARNING|ERROR"

# 实时监控日志
journalctl -u speechpro-api.service -f

# 查看最近 5 分钟的日志
journalctl -u speechpro-api.service --since "5 minutes ago"
```

---

## 🔧 维护指南

### 更新主端点 API Key

1. **通过管理后台更新**（推荐）
   - 登录管理后台
   - 找到 AI 配置页面
   - 更新付费端点的 API Key
   - 保存配置

2. **通过数据库更新**
   ```python
   from app.db.session import SessionLocal
   from app.models.settings import AIProviderConfig
   
   db = SessionLocal()
   config = db.get(AIProviderConfig, 1)
   config.paid_api_key = "新的 API Key"
   db.commit()
   db.close()
   ```

3. **重启服务**
   ```bash
   sudo systemctl restart speechpro-api.service
   ```

### 禁用主端点（强制使用备用端点）

```python
from app.db.session import SessionLocal
from app.models.settings import AIProviderConfig

db = SessionLocal()
config = db.get(AIProviderConfig, 1)
config.is_paid_enabled = False
db.commit()
db.close()
```

### 测试端点连通性

```bash
cd /opt/speechpro/backend
python -c "
from app.services.ai_proxy import generate_text
result = generate_text('测试')
print(f'✅ 成功: {result[:50]}...')
"
```

---

## 💡 优化建议

### 短期改进
1. ✅ **已实现：** 自动降级机制
2. ✅ **已实现：** 详细的错误日志
3. 🔄 **待实现：** 降级事件通知（发送告警）
4. 🔄 **待实现：** 端点健康检查（定期测试）

### 中期改进
1. **重试机制** — 主端点失败后重试 2-3 次再降级
2. **熔断器模式** — 主端点连续失败 N 次后暂时禁用
3. **性能监控** — 记录每个端点的响应时间和成功率
4. **成本追踪** — 记录每个端点的使用次数和成本

### 长期改进
1. **多端点负载均衡** — 支持多个备用端点
2. **智能路由** — 根据请求类型选择最优端点
3. **A/B 测试** — 对比不同端点的生成质量
4. **缓存机制** — 缓存常见问题的答案

---

## 🎓 经验教训

1. **错误处理的重要性** — 空响应、JSON 解析失败都需要明确处理
2. **降级策略的必要性** — 单点故障会导致整个功能不可用
3. **日志的价值** — 详细的日志帮助快速定位问题
4. **测试的重要性** — 需要测试正常、降级、完全失败三种场景

---

## 📞 故障排查

### 问题：生成讲稿失败，显示"生成失败"

**排查步骤：**

1. **查看日志**
   ```bash
   journalctl -u speechpro-api.service -n 50 | grep -E "ERROR|WARNING"
   ```

2. **检查主端点**
   ```bash
   cd /opt/speechpro/backend
   python -c "
   from app.db.session import SessionLocal
   from app.models.settings import AIProviderConfig
   db = SessionLocal()
   config = db.get(AIProviderConfig, 1)
   print(f'Paid enabled: {config.is_paid_enabled}')
   print(f'Paid URL: {config.paid_base_url}')
   print(f'Paid model: {config.paid_model}')
   db.close()
   "
   ```

3. **测试端点连通性**
   ```bash
   python /tmp/test_fallback.py
   ```

4. **如果主端点失败，检查是否降级到备用端点**
   - 查看日志中是否有 `Falling back to` 消息
   - 如果有，说明降级机制正常工作
   - 如果没有，检查备用端点配置

5. **临时解决方案：禁用主端点**
   ```python
   from app.db.session import SessionLocal
   from app.models.settings import AIProviderConfig
   db = SessionLocal()
   config = db.get(AIProviderConfig, 1)
   config.is_paid_enabled = False
   db.commit()
   db.close()
   ```

---

**文档版本：** 1.0  
**最后更新：** 2026-05-30  
**维护人：** Kiro AI Assistant
