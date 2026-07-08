# 演说大师 (SpeechPro) 产品需求文档 (PRD)

| 项目 | 内容 |
|---|---|
| 产品名 | 演说大师 / SpeechPro |
| 版本 | v1.6 (2026-06) |
| 文档作者 | 许楚 / Truman |
| 部署域名 | https://speech.xuebage.top |
| 前端形态 | Web (React+Vite) + 微信小程序 (原生) |
| 后端 | FastAPI + PostgreSQL |
| AI 模型 | DeepSeek (chat/reasoner)、讯飞语音、视频测评第三方 |

---

## 1. 产品概述

### 1.1 一句话定位
**让每个人都能在 30 天内,把临场表达训练成可复用的优势。**

### 1.2 目标用户
- **职场人士**:述职、汇报、客户提案、晋升答辩
- **创业者**:路演、融资演讲、招商会、产品发布会
- **学生与教师**:答辩、竞选、公开课、毕业演讲
- **高敏感表达者**:有上台紧张、口头表达弱、想突破"怕说话"的人

### 1.3 核心价值
- **从想到说**:用 1v1 专家访谈,把零散想法梳成有结构的正式讲稿
- **从说到好**:用 AI 视频/音频测评,拿到具体可执行的改进点
- **从好到稳**:用心理疏导与信念重塑,缓解上台紧张,建立表达自信

### 1.4 不做什么
- ❌ 不做通用聊天机器人(只服务"表达"这一个核心场景)
- ❌ 不做 PPT 排版/视觉设计(讲稿文字稿为主,不做设计稿)
- ❌ 不做直播课/录播课(不做内容平台,做工具)
- ❌ 不做社群/打卡挑战(早期,先做单点工具,后做留存)

---

## 2. 用户旅程

```
[下载/打开] → [首屏:今日状态] → [选择任务路径]
                                    ↓
        ┌──────────────────┬─────────────────┬──────────────────┐
        ▼                  ▼                 ▼                  ▼
   讲稿生成          视频/音频测评        心理疏导            快速生成
   (专家访谈)        (上传素材)          (信念重塑)         (填表即得)
        │                  │                 │                  │
        └────────┬─────────┴────────┬────────┴────────┬─────────┘
                 ▼                  ▼                 ▼
           [生成讲稿]          [专家点评报告]      [情绪洞察]
                 │                  │                 │
                 └────────┬─────────┴────────┬────────┘
                          ▼                  ▼
                     [VIP/积分结算]     [历史记录]
```

---

## 3. 功能模块

### 3.1 讲稿生成 (主路径)

**用户故事:**
> 我下周要做一个产品发布会的主题演讲,主题是"AI 时代的产品经理",听众是 200 位互联网同行,我希望他们听完后能报名我们的产品试用。我现在脑子里只有零散想法,需要专家帮我梳理成 15 分钟的正式讲稿。

**核心流程:**
1. **首页** → 点击"讲稿生成" → 进入落地页
2. **落地页**:看到专家形象 + 3 个核心问题(主题/听众/行动目标),可点击任一问题进入编辑
3. **专家访谈页**:与"演说专家"多轮对话,每次 1-2 个追问
4. **智能就绪判断**:
   - 后端 `/api/ai/speech/check-readiness` 评估 5 维度(主题/受众/目标/时长/核心内容)
   - 5 轮对话后强制开启生成(兜底机制,避免 LLM 过度保守)
5. **生成正式讲稿** → `/api/ai/speech/finalize`
6. **历史记录** → `/api/history/speech` 可回看与重生成

**前端关键点:**
- 使用 `auto-height` 的多行 textarea,`adjust-position="false"` 让原生键盘处理
- 用户偏好专家口吻,不用"AI/智能"字样
- 提示词 admin 端可配(`system_prompts.speech_interview_prompt`)

### 3.2 视频/音频测评

**用户故事:**
> 我准备了一段 5 分钟的演讲视频,想听听专家怎么看我的台风、内容、语音表现。

**核心流程:**
1. **首页** → 点击"视频/音频测评" → 进入测评页
2. **选择文件**:`wx.chooseMedia` 选视频 / `wx.chooseMessageFile` 选音频
3. **上传**:`wx.uploadFile` → `POST /api/ai/video-analysis`
4. **专家分析**:
   - 阶段反馈:上传中 → 专家解析中 → 整理报告
   - 后端调用第三方 Gemini 兼容模型做多模态理解
5. **生成结构化报告**:`reportBlocks` (h1/h2/list/quote) 原生 WXML 渲染
6. **保存历史**:作为 `video-analysis` session 存档

**前端关键点:**
- 上传超时 ≥ 180s(避免大文件被前端 20s 默认超时打断)
- 进度条:真实 XHR 上传进度(60% 之前),之后用近似进度条到 95%,完成后才到 100%
- 报告用 native 块渲染,不用 `<rich-text>`,因为 WXML 渲染 class 不稳定

### 3.3 心理疏导 (演说信念)

**用户故事:**
> 我每次上台前都特别紧张,心跳加速、手抖、大脑空白,这种状态持续几年了。

**核心流程:**
1. **首页** → 点击"心理疏导" → 进入对话页
2. **与心理顾问对话**:多轮倾听 + 情绪标注 + 信念探索
3. **洞察输出**:识别核心信念(如"我不够好""别人在评判我"),给出疏导建议
4. **保存历史** → `/api/history/psychology`

**前端关键点:**
- 对话风格偏温暖、不评判,像真人咨询
- 回复优先用心理顾问语言,隐藏"AI"字样
- admin 提示词 `psychology_prompt` 注入

### 3.4 快速生成 (无对话路径)

**用户故事:**
> 我时间很紧,没空和专家聊,直接填表给我一份讲稿。

**核心流程:**
1. **首页 tab** → "快速生成"
2. **表单**:主题、听众、行动目标、时长(可自定义)、核心内容、风格
3. **提交** → `/api/ai/speech/quick-generate` → 实时流式输出
4. **结果弹窗** → 复制 / 保存 / 重新生成

**前端关键点:**
- 表单 4-5 字段,2-3 分钟填完
- 流式输出用 `RequestTask.onChunkReceived` 解码 UTF-8 块
- 自定义 picker 选项(其他)做成同卡片内嵌输入,不做双卡片

### 3.5 用户体系

**注册/登录:**
- **Web 端**:邮箱 + 密码
- **小程序端**:微信 `wx.login` → `jscode2session` → OpenID 关联
- **合成邮箱**:`wx_<openid>@wx.speech.xuebage.top`(用真实部署域名,不用 example/local)
- **首次登录**:未绑定邮箱显示"未绑定邮箱",提供补全入口

**VIP / 积分:**
- **积分**:每次 AI 调用扣费(对讲 -10/-15/-20,生成 -30,测评 -50)
- **VIP**:月度/年度会员,享 5 折 + 不限量
- **支付**:
  - Web 端:支付宝当面付 QR 码 + 支付宝网页支付
  - 小程序端:微信支付 JSAPI
- **结算**:服务端幂等,防止重复发权益

**每日签到:**
- `POST /api/me/check-in` → 每日 +10 积分(UTC 一天一次)
- 自动弹窗,带"已签到/未签到"双态

### 3.6 多端适配

**Web 端 (React + Vite):**
- PC 端布局,响应式
- 部署在 `/var/www/speechpro`(Nginx 静态目录)

**小程序端:**
- 原生 WXML,5 个 tabBar 页面
- 主题三态:跟随系统 / 浅色 / 深色(`speechpro_theme_mode`)
- 浅色 #fff5e1 暖米黄底 / 深色 #0b0806 深棕底
- 金色 #b8860b 作为强调色

**多屏适配 (v1.6+):**
- 5 套断点:< 768 phone / 768 tablet / 1024 desktop / landscape phone / 21:9
- 横屏自动两栏布局(chat 页:左侧专家 + 右侧聊天)
- 横屏隐藏装饰元素(满屏 banner、副标题、装饰 tags)

---

## 4. 数据模型

### 4.1 用户 (User)
| 字段 | 类型 | 说明 |
|---|---|---|
| id | int | 主键 |
| email | str | 唯一(小程序合成邮箱 wx_<openid>@wx.speech.xuebage.top) |
| password_hash | str | 首次可能为空(微信登录),需设置密码 |
| wechat_openid | str | nullable,微信 OpenID |
| wechat_unionid | str | nullable |
| wechat_session_key | str | nullable,临时 |
| nickname | str | 显示名 |
| photo_url | str | 头像 URL |
| tier | enum | `free` / `vip` |
| vip_expire_at | datetime | nullable |
| points | int | 积分余额 |
| check_in_count | int | 累计签到 |
| is_active | bool | 管理员可禁用 |
| is_admin | bool | 管理员标识 |
| created_at | datetime | 注册时间 |

### 4.2 ChatSession / ChatMessage
| 字段 | 类型 | 说明 |
|---|---|---|
| session.id | int | 主键 |
| session.user_id | int | 关联用户 |
| session.type | enum | `speech` / `psychology` / `video-analysis` |
| session.title | str | 自动生成(取首条用户消息) |
| session.created_at | datetime | |
| message.role | enum | `user` / `assistant` |
| message.content | str | 原始文本(用于复制/导出) |
| message.blocks | jsonb | 结构化 Markdown 块(用于 native 渲染) |
| extra_data | jsonb | 可选,如生成的讲稿、视频报告等 |

### 4.3 AIProviderConfig (管理员配置)
| 字段 | 类型 | 说明 |
|---|---|---|
| id | int | 主键 1 |
| provider | enum | `custom` / `gemini` / `paid` |
| api_base | str | API base URL |
| api_key | str | 加密存储 |
| custom_model | str | 如 `deepseek-chat` / `deepseek-reasoner` |
| is_paid_enabled | bool | 启用付费模型 |
| is_free_enabled | bool | 启用免费模型 |

### 4.4 SystemPrompt (管理员配置)
| 字段 | 类型 | 说明 |
|---|---|---|
| key | str | `speech_interview_prompt` / `speech_generator_chat_prompt` / `psychology_prompt` / `video_analysis_prompt` |
| value | str | 提示词正文(可含 `{chatHistory}` / `{input}` 占位符) |
| updated_at | datetime | |
| updated_by | int | admin user id |

### 4.5 Order (支付订单)
| 字段 | 类型 | 说明 |
|---|---|---|
| id | int | 主键 |
| out_trade_no | str | 业务订单号 |
| user_id | int | |
| provider | enum | `alipay_f2f` / `alipay_web` / `wechat_jsapi` |
| product_code | str | `vip_yearly` / `points_100` / `points_300` / `points_1200` |
| amount_cents | int | 金额(分) |
| status | enum | `pending` / `paid` / `closed` |
| paid_at | datetime | |
| idempotent_key | str | 幂等键(防重复发权益) |

### 4.6 FeatureFlag (功能开关)
| 字段 | 类型 | 说明 |
|---|---|---|
| key | str | `wechat_pay_enabled` 等 |
| enabled | bool | |
| updated_at | datetime | |

---

## 5. API 设计 (核心路由)

### 5.1 认证
- `POST /api/mp/auth/login` — 小程序 code 登录
- `POST /api/auth/login` — Web 邮箱密码登录
- `GET /api/auth/me` — 当前用户
- `PATCH /api/me/profile` — 修改昵称/邮箱/手机/头像
- `PATCH /api/me/password` — 设置/修改密码

### 5.2 AI
- `POST /api/ai/speech/chat` — 讲稿访谈对话
- `POST /api/ai/speech/chat/stream` — 流式
- `POST /api/ai/speech/finalize` — 整理生成讲稿
- `POST /api/ai/speech/finalize/stream` — 流式
- `POST /api/ai/speech/check-readiness` — 就绪判断
- `POST /api/ai/speech/quick-generate` — 快速生成
- `POST /api/ai/psychology/chat` / `/stream` — 心理疏导
- `POST /api/ai/video-analysis` — 视频/音频测评(支持 formData 上传 + 直传对象存储)

### 5.3 用户
- `GET /api/me/check-in` — 签到状态
- `POST /api/me/check-in` — 签到
- `POST /api/me/avatar` — 头像上传

### 5.4 历史
- `GET /api/history/speech` — 讲稿历史
- `GET /api/history/psychology` — 心理疏导历史
- `GET /api/history/video-analysis` — 测评历史

### 5.5 支付
- `POST /api/payments/alipay/precreate` — 当面付 QR
- `POST /api/payments/alipay/page` — 页面支付
- `POST /api/payments/alipay/notify` — 异步回调
- `POST /api/payments/wechat/jsapi` — 微信支付下单
- `POST /api/payments/wechat/notify` — 微信支付回调

### 5.6 管理后台 (admin only)
- `GET/PUT /api/admin/prompts` — 提示词 CRUD
- `GET/POST/PATCH /api/admin/users` — 用户管理
- `GET/PUT /api/admin/features` — 功能开关
- `GET /api/admin/providers` — AI 提供商配置

### 5.7 公开
- `GET /api/app/features` — 公开功能开关(用于前端判断)
- `GET /api/app/prompts` — 返回空提示词(安全考虑)
- `GET /api/health` — 健康检查

---

## 6. 非功能性需求

### 6.1 性能
- 首屏加载 < 1.5s(有缓存)
- 讲稿访谈回复延迟 < 5s
- 流式输出首字 < 2s
- 视频测评 < 60s(直传对象存储 + 后端异步)
- API P99 < 800ms(非 AI 接口)

### 6.2 容量
- 免费层 DeepSeek-chat:60 RPM、10 并发
- 4 Uvicorn workers 支撑 ~50 并发用户
- 数据库连接池 20,可水平扩展

### 6.3 安全
- API 密钥存 `.env`,不进 git
- 管理端路由必须 admin 角色
- 支付回调验签
- 提示词 admin 端可写,但暴露给前端的 `/api/app/prompts` 返回空
- 输入 prompt-security 边界防护(防注入)

### 6.4 可用性
- 服务 7x24,目标 99.5%
- AI 提供商失败自动降级(reasoner → chat)
- 流式响应 post-stream 异常不破坏客户端体验(容错 + 前端 90s 兜底)

### 6.5 可观测
- Uvicorn access log → Nginx
- FastAPI 应用 log → journalctl
- 关键事件:[WS]、[AUDIO_GEN]、[BILL] 等 marker 日志
- 错误上报:全局 Exception handler

---

## 7. 商业化

### 7.1 计费规则
| 行为 | 扣分 | 备注 |
|---|---|---|
| 讲稿对话(单轮) | 10 | LLM 输入+输出 |
| 讲稿生成(finalize) | 30 | 一次完整输出 |
| 快速生成 | 20 | 一次性 |
| 心理疏导对话 | 15 | 较重的 prompt |
| 视频/音频测评 | 50 | 多模态调用贵 |

### 7.2 套餐
- **免费**:注册送 100 积分(约 5 轮对话或 2 次测评)
- **VIP 月度**:¥29.9,享 5 折 + 不限量
- **VIP 年度**:¥299,享 5 折 + 不限量
- **积分包**:
  - 100 积分 ¥9.9
  - 300 积分 ¥24.9
  - 1200 积分 ¥89.9

### 7.3 支付
- Web:支付宝当面付 + 支付宝网页支付
- 小程序:微信支付 JSAPI(未上线,等商户号)

### 7.4 留资与召回
- 签到每天 +10 积分
- 历史记录可回看
- (规划)成就系统:完成 N 次讲稿解锁"讲稿大师"徽章

---

## 8. 路线图

### v1.0 (2025-Q4) ✓
- Web 端讲稿生成 + 心理疏导
- DeepSeek 接入
- 基础用户体系 + 支付宝当面付

### v1.5 (2026-Q1) ✓
- 视频/音频测评
- 微信小程序
- 支付宝网页支付
- 流式生成
- LLM-readiness 检查

### v1.6 (2026-Q2) ✓ 当前
- 多屏适配(横屏/平板/大屏)
- 微信小程序主题三态
- 演讲专家/心理顾问口吻改造
- admin 端提示词管理
- 每日签到

### v1.7 (规划)
- 微信支付 JSAPI(等商户号)
- 成就/勋章系统
- 视频直传对象存储 + 异步测评
- prompt-security 增强
- 召回邮件(签到提醒 / 7 天未用)

### v2.0 (远期)
- 直播课/小班课
- 表达力测评(SRI 量表化)
- 行业垂直包(教师/律师/医生)
- 企业版

---

## 9. 风险与对策

| 风险 | 等级 | 对策 |
|---|---|---|
| DeepSeek API 限流 | 中 | reasoner → chat 自动降级;Uvicorn 多 worker |
| 视频测评失败率高 | 中 | 后端重试 1 次 + 退款 |
| 讯飞语音识别失败 | 中 | 回退 Web Speech API(国际用户) |
| 支付通道不稳定 | 低 | 双通道(支付宝/微信) |
| 用户留存低 | 中 | 签到 + 历史记录 + 通知 |
| AI 提示词注入 | 中 | 服务端 prompt-security 边界 + 输出过滤 |
| 微信小程序 2MB 限制 | 低 | 资产压缩 + 删除冗余资源 |

---

## 10. 验收标准 (v1.6 当前)

### 10.1 功能
- [x] 小程序能登录、签到、查看积分
- [x] 讲稿生成对话 5 轮后必能生成
- [x] 视频/音频测评能上传并返回报告
- [x] 心理疏导对话能正常进行
- [x] 快速生成表单能填并得到结果
- [x] 充值(支付宝)在 Web 端可用
- [x] admin 端提示词能改能生效

### 10.2 体验
- [x] 浅色/深色/跟随系统 三态可切换
- [x] 横屏自动两栏布局不挤压
- [x] 手机横屏 3 列横排不"挤"
- [x] iPad 横屏内容居中(1200rpx)
- [x] 切主题不闪白屏

### 10.3 工程
- [x] 后端 P99 < 800ms
- [x] 流式输出首字 < 2s
- [x] AI 失败有降级
- [x] 支付幂等
- [x] 关键日志可观测
- [x] 文档完整(README + docs/)

---

## 11. 关键决策记录

| 日期 | 决策 | 原因 |
|---|---|---|
| 2025-12 | 选 DeepSeek chat 模型 | 性价比,中文好 |
| 2026-01 | 选讯飞语音识别 | 国内稳定,Web Speech 不可用 |
| 2026-02 | 不用 <rich-text> 渲染 Markdown | 微信 WXML class 不稳定 |
| 2026-03 | readiness 5 轮强制开启 | 避免 LLM 过度保守 |
| 2026-04 | admin 提示词优先于客户端 | 统一产品口吻,降低前端逻辑 |
| 2026-05 | 切"专家/顾问"口吻 | 提升用户感知,避免"AI"标签焦虑 |
| 2026-06 | 横屏两栏布局 | 横屏原本"窄长条"体验差 |

---

**文档维护者**:许楚 · 最后更新 2026-06-04
