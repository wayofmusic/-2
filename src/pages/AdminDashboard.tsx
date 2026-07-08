import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ShieldAlert, Users, Pencil, Bot, Loader2, Cpu, PlugZap, Trash2, Ban, CheckCircle2, CalendarClock } from 'lucide-react';
import { toast } from 'sonner';

import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { AdminKnowledge } from '@/components/AdminKnowledge';
import { useUserStore } from '@/store/userStore';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '@/lib/api';

const DEFAULT_VIDEO_PROMPT = "你是一位世界级的高管演说教练与分析师。请仔细观看/聆听我提供的这段素材。基于你的专业知识，给出极具深度、客观且建设性的点评报告。";
const DEFAULT_PSYCHOLOGY_PROMPT = "您是一位极具同理心、专业的心理咨询教练，专注于帮助用户克服舞台恐惧。";
const DEFAULT_SPEECH_CHAT_PROMPT = "请扮演一位世界级的高管演说撰稿人。基于以下这段【演说教练与用户的对话记录】，提炼核心信息，并撰写一篇高质量的演讲稿。";
const DEFAULT_SPEECH_INTERVIEW_PROMPT = "您是一位世界级的高管演说教练与撰稿人。您的任务是通过对话引导用户，挖掘他们演讲背后的深层背景。";
const DEFAULT_MEMORY_EXTRACTION_PROMPT = `你是 SpeechPro 的「用户表达记忆提炼官」。你的任务不是写讲稿，而是从用户上传资料、对话记录、讲稿、测评报告、心理疏导记录中，提炼可长期复用的用户表达记忆。

请将信息归入 8 类记忆：identity_role、expression_scene、audience_profile、expression_style、content_asset、expression_issue、psychological_state、growth_track。

只保存对后续表达训练有长期价值的信息；不保存一次性临时任务；不把 AI 生成但用户未确认的内容直接当事实；用户修改、保存、复制、反复使用的信息优先；不保存密码、密钥、身份证号、银行卡号等敏感信息。

输出严格 JSON：{"memories":[{"scope":"global|speech|psychology|video-analysis","category":"identity_role|expression_scene|audience_profile|expression_style|content_asset|expression_issue|psychological_state|growth_track|other","content":"一条可长期复用的表达记忆，80字以内","importance":1-5,"confidence":0-1,"status":"active|pending","reason":"为什么保存/更新"}]}
如果没有值得保存的信息，输出 {"memories":[]}。
默认 scope 可参考：{scope}

文本：
{text}`;

export default function AdminDashboard() {
  const { profile } = useUserStore();
  const isAdmin = profile?.role === 'admin';
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editPoints, setEditPoints] = useState<number>(0);
  const [editingVipUserId, setEditingVipUserId] = useState<string | null>(null);
  const [editVipExpiresAt, setEditVipExpiresAt] = useState<string>('');
  const [videoPrompt, setVideoPrompt] = useState(DEFAULT_VIDEO_PROMPT);
  const [speechChatPrompt, setSpeechChatPrompt] = useState(DEFAULT_SPEECH_CHAT_PROMPT);
  const [speechInterviewPrompt, setSpeechInterviewPrompt] = useState(DEFAULT_SPEECH_INTERVIEW_PROMPT);
  const [psychologyPrompt, setPsychologyPrompt] = useState(DEFAULT_PSYCHOLOGY_PROMPT);
  const [memoryExtractionPrompt, setMemoryExtractionPrompt] = useState(DEFAULT_MEMORY_EXTRACTION_PROMPT);
  const [apiType, setApiType] = useState('google');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [paidBaseUrl, setPaidBaseUrl] = useState('');
  const [paidModel, setPaidModel] = useState('');
  const [paidApiKey, setPaidApiKey] = useState('');
  const [videoApiType, setVideoApiType] = useState('google');
  const [videoBaseUrl, setVideoBaseUrl] = useState('');
  const [videoModel, setVideoModel] = useState('');
  const [videoApiKey, setVideoApiKey] = useState('');
  const [isPaidEnabled, setIsPaidEnabled] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [savingApiConfig, setSavingApiConfig] = useState(false);
  const [testingCustom, setTestingCustom] = useState(false);
  const [testingPaid, setTestingPaid] = useState(false);
  const [testingVideo, setTestingVideo] = useState(false);
  const [customApiKeyMasked, setCustomApiKeyMasked] = useState('');
  const [paidApiKeyMasked, setPaidApiKeyMasked] = useState('');
  const [videoApiKeyMasked, setVideoApiKeyMasked] = useState('');
  const [showPromptReference, setShowPromptReference] = useState(false);
  const [wechatPayEnabled, setWechatPayEnabled] = useState(false);
  const [savingWechatPay, setSavingWechatPay] = useState(false);
  const [checkinEnabled, setCheckinEnabled] = useState(false);
  const [savingCheckin, setSavingCheckin] = useState(false);

  const providerLabel = apiType === 'custom'
    ? '第三方 OpenAI 兼容接口 (如 DeepSeek, 通义千问, GPT-4)'
    : 'Gemini Native 接口（默认内建）';

  const videoProviderLabel = videoApiType === 'custom'
    ? '第三方 Gemini / 多模态兼容接口（可配置独立 Base URL、模型与 Key）'
    : 'Gemini Native 视频识别（默认内建）';

  useEffect(() => {
    if (!isAdmin) return;
    (async () => {
      try {
        const [userData, prompts, aiConfig, features] = await Promise.all([
          apiGet<any[]>('/api/admin/users'),
          apiGet<any>('/api/admin/prompts'),
          apiGet<any>('/api/admin/ai-config'),
          apiGet<any>('/api/admin/features'),
        ]);
        setUsers(userData);
        setVideoPrompt(prompts.video_analysis_prompt || DEFAULT_VIDEO_PROMPT);
        setSpeechChatPrompt(prompts.speech_generator_chat_prompt || DEFAULT_SPEECH_CHAT_PROMPT);
        setSpeechInterviewPrompt(prompts.speech_interview_prompt || DEFAULT_SPEECH_INTERVIEW_PROMPT);
        setPsychologyPrompt(prompts.psychology_prompt || DEFAULT_PSYCHOLOGY_PROMPT);
        setMemoryExtractionPrompt(prompts.memory_extraction_prompt || DEFAULT_MEMORY_EXTRACTION_PROMPT);
        setApiType(aiConfig.provider_type || 'google');
        setCustomBaseUrl(aiConfig.custom_base_url || '');
        setCustomModel(aiConfig.custom_model || '');
        setCustomApiKey(aiConfig.custom_api_key || '');
        setCustomApiKeyMasked(aiConfig.custom_api_key_masked || '');
        setPaidBaseUrl(aiConfig.paid_base_url || '');
        setPaidModel(aiConfig.paid_model || '');
        setPaidApiKey(aiConfig.paid_api_key || '');
        setPaidApiKeyMasked(aiConfig.paid_api_key_masked || '');
        setVideoApiType(aiConfig.video_provider_type || 'google');
        setVideoBaseUrl(aiConfig.video_base_url || '');
        setVideoModel(aiConfig.video_model || '');
        setVideoApiKey(aiConfig.video_api_key || '');
        setVideoApiKeyMasked(aiConfig.video_api_key_masked || '');
        setIsPaidEnabled(Boolean(aiConfig.is_paid_enabled));
        setWechatPayEnabled(Boolean(features.wechat_pay_enabled));
        setCheckinEnabled(Boolean(features.checkin_enabled));
      } catch (error: any) {
        toast.error(error.message || '加载后台数据失败');
      } finally {
        setLoading(false);
      }
    })();
  }, [isAdmin]);

  const handleSavePoints = async (userId: string) => {
    try {
      const updated = await apiPatch<any>(`/api/admin/users/${userId}`, { points: editPoints });
      setUsers((prev) => prev.map((user) => user.id === userId ? updated : user));
      setEditingUserId(null);
      toast.success('用户积分更新成功');
    } catch (error: any) {
      toast.error(error.message || '更新积分失败');
    }
  };

  const toDateTimeLocalValue = (value?: string | null) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return localDate.toISOString().slice(0, 16);
  };

  const handleSaveVipExpiry = async (userId: string) => {
    try {
      const expiresAt = editVipExpiresAt ? new Date(editVipExpiresAt).toISOString() : null;
      const updated = await apiPatch<any>(`/api/admin/users/${userId}`, {
        tier: expiresAt ? 'vip' : 'regular',
        vip_expires_at: expiresAt,
      });
      setUsers((prev) => prev.map((user) => user.id === userId ? updated : user));
      setEditingVipUserId(null);
      toast.success('VIP 会期更新成功');
    } catch (error: any) {
      toast.error(error.message || '更新 VIP 会期失败');
    }
  };

  const toggleUserTier = async (userId: string, currentTier: string) => {
    try {
      const nextTier = currentTier === 'vip' ? 'regular' : 'vip';
      const updated = await apiPatch<any>(`/api/admin/users/${userId}`, { tier: nextTier });
      setUsers((prev) => prev.map((user) => user.id === userId ? updated : user));
      toast.success('会员等级更新成功');
    } catch (error: any) {
      toast.error(error.message || '更新会员等级失败');
    }
  };

  const toggleUserActive = async (userId: string, isActive: boolean) => {
    try {
      const updated = await apiPatch<any>(`/api/admin/users/${userId}`, { is_active: !isActive });
      setUsers((prev) => prev.map((user) => user.id === userId ? updated : user));
      toast.success(!isActive ? '账户已恢复为有效' : '账户已设为无效/封禁');
    } catch (error: any) {
      toast.error(error.message || '更新账户状态失败');
    }
  };

  const handleDeleteUser = async (userId: string, label: string) => {
    const confirmed = window.confirm(`确认删除用户「${label}」吗？这会删除注册数据、积分、历史记录与订单记录，操作不可恢复。`);
    if (!confirmed) return;
    try {
      await apiDelete<void>(`/api/admin/users/${userId}`);
      setUsers((prev) => prev.filter((user) => user.id !== userId));
      toast.success('用户已删除');
    } catch (error: any) {
      toast.error(error.message || '删除用户失败');
    }
  };

  const formatVipExpiry = (value?: string | null) => {
    if (!value) return '未设置';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '未设置';
    return date.toLocaleString('zh-CN', { hour12: false });
  };

  const handleSavePrompt = async () => {
    setSavingPrompt(true);
    try {
      await apiPut('/api/admin/prompts', {
        video_analysis_prompt: videoPrompt,
        speech_generator_chat_prompt: speechChatPrompt,
        speech_interview_prompt: speechInterviewPrompt,
        psychology_prompt: psychologyPrompt,
        memory_extraction_prompt: memoryExtractionPrompt,
      });
      toast.success('系统提示词更新成功');
    } catch (error: any) {
      toast.error(error.message || '保存失败');
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleSaveApiConfig = async () => {
    setSavingApiConfig(true);
    try {
      const saved = await apiPut<any>('/api/admin/ai-config', {
        provider_type: apiType,
        custom_base_url: customBaseUrl,
        custom_model: customModel,
        custom_api_key: customApiKey,
        paid_base_url: paidBaseUrl,
        paid_model: paidModel,
        paid_api_key: paidApiKey,
        video_provider_type: videoApiType,
        video_base_url: videoBaseUrl,
        video_model: videoModel,
        video_api_key: videoApiKey,
        is_paid_enabled: isPaidEnabled,
      });
      setCustomApiKey(saved.custom_api_key || '');
      setCustomApiKeyMasked(saved.custom_api_key_masked || '');
      setPaidApiKey(saved.paid_api_key || '');
      setPaidApiKeyMasked(saved.paid_api_key_masked || '');
      setVideoApiKey(saved.video_api_key || '');
      setVideoApiKeyMasked(saved.video_api_key_masked || '');
      toast.success('AI 配置更新成功');
    } catch (error: any) {
      toast.error(error.message || '保存 AI 配置失败');
    } finally {
      setSavingApiConfig(false);
    }
  };

  const handleSaveWechatPayFeature = async (enabled: boolean) => {
    setSavingWechatPay(true);
    try {
      const saved = await apiPut<any>('/api/admin/features/wechat-pay', { enabled });
      setWechatPayEnabled(Boolean(saved.wechat_pay_enabled));
      toast.success(enabled ? '微信支付充值功能已打开' : '微信支付充值功能已关闭');
    } catch (error: any) {
      toast.error(error.message || '保存微信支付开关失败');
    } finally {
      setSavingWechatPay(false);
    }
  };

  const handleSaveCheckinFeature = async (enabled: boolean) => {
    setSavingCheckin(true);
    try {
      const saved = await apiPut<any>('/api/admin/features/checkin', { enabled });
      setCheckinEnabled(Boolean(saved.checkin_enabled));
      toast.success(enabled ? '签到奖励功能已打开' : '签到奖励功能已关闭');
    } catch (error: any) {
      toast.error(error.message || '保存签到开关失败');
    } finally {
      setSavingCheckin(false);
    }
  };

  const handleTestApiConfig = async (target: 'custom' | 'paid' | 'video') => {
    const setLoading = target === 'custom' ? setTestingCustom : target === 'paid' ? setTestingPaid : setTestingVideo;
    setLoading(true);
    try {
      const result = await apiPost<any>('/api/admin/ai-config/test', {
        provider_type: apiType,
        custom_base_url: customBaseUrl,
        custom_model: customModel,
        custom_api_key: customApiKey,
        paid_base_url: paidBaseUrl,
        paid_model: paidModel,
        paid_api_key: paidApiKey,
        video_provider_type: videoApiType,
        video_base_url: videoBaseUrl,
        video_model: videoModel,
        video_api_key: videoApiKey,
        is_paid_enabled: isPaidEnabled,
        target,
      });
      toast.success(result.message || '接口连通成功');
    } catch (error: any) {
      toast.error(error.message || '接口测试失败');
    } finally {
      setLoading(false);
    }
  };

  if (!isAdmin) return <Navigate to="/dashboard" replace />;

  return (
    <div className="space-y-12 animate-in fade-in duration-500 pb-20">
      <div>
        <span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">Admin Mode</span>
        <h2 className="text-[32px] font-sans font-light mb-2 flex items-center gap-3">管理后台 <ShieldAlert className="text-primary w-8 h-8" /></h2>
        <p className="text-foreground/80 font-sans">全局用户监控、积分与系统资源管理</p>
      </div>

      <AdminKnowledge />

      <Card>
        <CardHeader className="border-b border-border/20">
          <CardTitle className="flex items-center gap-3 text-primary">
            <PlugZap className="w-5 h-5" /> 小程序支付功能开关
          </CardTitle>
        </CardHeader>
        <CardContent className="p-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2">
              <div className="text-base font-medium text-foreground">微信支付充值 / VIP 开通</div>
              <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
                关闭后，小程序端会隐藏“VIP 与积分充值”入口和充值页面内容；用户直接调用微信支付下单接口也会被后端拒绝，看起来就像没有这个功能。
              </p>
              <div className={`inline-flex rounded-full px-3 py-1 text-xs ${wechatPayEnabled ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}`}>
                当前状态：{wechatPayEnabled ? '已打开，用户可见' : '已关闭，用户不可见'}
              </div>
            </div>
            <button
              type="button"
              disabled={savingWechatPay}
              onClick={() => handleSaveWechatPayFeature(!wechatPayEnabled)}
              className={`relative h-8 w-16 shrink-0 rounded-full transition ${wechatPayEnabled ? 'bg-primary' : 'bg-muted border border-border'} disabled:opacity-60`}
              aria-label="切换微信支付充值功能"
            >
              <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition ${wechatPayEnabled ? 'left-9' : 'left-1'}`} />
            </button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border/20">
          <CardTitle className="flex items-center gap-3 text-primary">
            <CalendarClock className="w-5 h-5" /> 小程序签到功能开关
          </CardTitle>
        </CardHeader>
        <CardContent className="p-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2">
              <div className="text-base font-medium text-foreground">签到中心与每日打卡奖励</div>
              <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
                关闭后，小程序「我的」页里的"当前积分"入口会隐藏，用户看不到签到中心；后端每日打卡接口也会拒绝调用。21 天阶梯奖励：1-6 天 +10 / 第 7 天 +10+100 / 8-13 天 +20 / 第 14 天 +20+200 / 15-20 天 +30 / 第 21 天 +30+300，第 22 天重新开始。
              </p>
              <div className={`inline-flex rounded-full px-3 py-1 text-xs ${checkinEnabled ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}`}>
                当前状态：{checkinEnabled ? '已打开，用户可见' : '已关闭，用户不可见'}
              </div>
            </div>
            <button
              type="button"
              disabled={savingCheckin}
              onClick={() => handleSaveCheckinFeature(!checkinEnabled)}
              className={`relative h-8 w-16 shrink-0 rounded-full transition ${checkinEnabled ? 'bg-primary' : 'bg-muted border border-border'} disabled:opacity-60`}
              aria-label="切换签到奖励功能"
            >
              <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition ${checkinEnabled ? 'left-9' : 'left-1'}`} />
            </button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border/20">
          <CardTitle className="flex items-center gap-3 text-primary">
            <Bot className="w-5 h-5" /> 全局模型接口配置 (API INTERFACE)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-8 space-y-8">
          <div className="grid md:grid-cols-[1.3fr_1fr] gap-6 items-start">
            <div className="space-y-3">
              <label className="text-sm font-medium text-foreground/90 flex items-center gap-2"><PlugZap className="w-4 h-4 text-primary" /> API 供应商 / 协议标准</label>
              <select
                value={apiType}
                onChange={(e) => setApiType(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-4 py-4 text-sm text-foreground outline-none"
              >
                <option value="google">Gemini Native 接口（默认内建）</option>
                <option value="custom">第三方 OpenAI 兼容接口</option>
              </select>
              <div className="rounded-xl border border-border/60 bg-background/60 px-4 py-4 text-sm text-foreground/90">
                {providerLabel}
              </div>
              <p className="text-xs leading-6 text-muted-foreground">
                选择第三方后，讲稿生成 / 心理疏导 / 终稿生成将改走你配置的 API。视频分析仍优先保留 Gemini Native，以保证多模态文件链路稳定。
              </p>
            </div>

            <div className="space-y-3">
              <label className="text-sm font-medium text-foreground/90 flex items-center gap-2"><Cpu className="w-4 h-4 text-primary" /> 模型名称 (Model Name)</label>
              <div className="flex gap-3">
                <input
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  className="flex-1 rounded-xl border border-border bg-background px-4 py-4 text-sm text-foreground"
                  placeholder={apiType === 'google' ? '例如 gemini-2.5-flash' : '例如 gpt-5.4 / deepseek-chat'}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleTestApiConfig('custom')}
                  disabled={testingCustom}
                >
                  {testingCustom ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  测试连通性
                </Button>
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <label className="text-sm font-medium text-foreground/90">API Base URL</label>
              <input
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-4 py-4 text-sm text-foreground"
                placeholder={apiType === 'google' ? 'Google 模式可留空，默认走 Gemini Native' : 'https://api.example.com/v1'}
              />
            </div>
            <div className="space-y-3">
              <label className="text-sm font-medium text-foreground/90">API Key</label>
              <input
                value={customApiKey}
                onChange={(e) => setCustomApiKey(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-4 py-4 text-sm text-foreground"
                placeholder={customApiKeyMasked ? `已保存：${customApiKeyMasked}` : '输入主链路 API Key'}
                type="password"
              />
            </div>
          </div>

          <div className="grid md:grid-cols-[1.4fr_1fr] gap-6 items-start border-t border-border/30 pt-6">
            <div className="space-y-4">
              <div className="text-sm font-medium text-foreground">付费高级层级 API (测试模式)</div>
              <p className="text-xs leading-6 text-muted-foreground">
                启用后，终稿生成等高价值链路将优先使用此付费接口。适合接高质量模型或更稳定的商用代理。
              </p>
              <div className="grid md:grid-cols-2 gap-4">
                <input
                  value={paidBaseUrl}
                  onChange={(e) => setPaidBaseUrl(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-4 py-4 text-sm text-foreground"
                  placeholder="付费层 Base URL"
                />
                <input
                  value={paidModel}
                  onChange={(e) => setPaidModel(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-4 py-4 text-sm text-foreground"
                  placeholder="付费层 Model"
                />
                <input
                  value={paidApiKey}
                  onChange={(e) => setPaidApiKey(e.target.value)}
                  className="md:col-span-2 w-full rounded-xl border border-border bg-background px-4 py-4 text-sm text-foreground"
                  placeholder={paidApiKeyMasked ? `已保存：${paidApiKeyMasked}` : '输入付费层 API Key'}
                  type="password"
                />
              </div>
            </div>

            <div className="space-y-4 md:pt-8">
              <div className="flex md:justify-end">
                <label className="inline-flex items-center gap-3 text-sm text-foreground cursor-pointer select-none">
                  <span className={isPaidEnabled ? 'text-primary' : 'text-muted-foreground'}>{isPaidEnabled ? '已启用' : '已禁用'}</span>
                  <button
                    type="button"
                    onClick={() => setIsPaidEnabled((prev) => !prev)}
                    className={`relative h-7 w-14 rounded-full transition ${isPaidEnabled ? 'bg-primary' : 'bg-muted border border-border'}`}
                  >
                    <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${isPaidEnabled ? 'left-8' : 'left-1'}`} />
                  </button>
                </label>
              </div>
              <div className="flex md:justify-end">
                <Button type="button" variant="outline" onClick={() => handleTestApiConfig('paid')} disabled={testingPaid}>
                  {testingPaid ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  测试付费层连通性
                </Button>
              </div>
            </div>
          </div>

          <div className="space-y-6 border-t border-border/30 pt-6">
            <div className="grid md:grid-cols-[1.3fr_1fr] gap-6 items-start">
              <div className="space-y-3">
                <label className="text-sm font-medium text-foreground/90 flex items-center gap-2"><PlugZap className="w-4 h-4 text-primary" /> 视频识别专用模型 / 协议</label>
                <select
                  value={videoApiType}
                  onChange={(e) => setVideoApiType(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-4 py-4 text-sm text-foreground outline-none"
                >
                  <option value="google">Gemini Native 视频识别（默认）</option>
                  <option value="custom">第三方 Gemini / 多模态接口</option>
                </select>
                <div className="rounded-xl border border-border/60 bg-background/60 px-4 py-4 text-sm text-foreground/90">
                  {videoProviderLabel}
                </div>
                <p className="text-xs leading-6 text-muted-foreground">
                  这一路径只影响视频/音频分析模块。你可以单独接入第三方 gemini-3.1-pro-preview，用独立 Key 完成视频识别，不影响讲稿生成与心理疏导配置。
                </p>
              </div>

              <div className="space-y-3">
                <label className="text-sm font-medium text-foreground/90 flex items-center gap-2"><Cpu className="w-4 h-4 text-primary" /> 视频模型名称 (Model Name)</label>
                <div className="flex gap-3">
                  <input
                    value={videoModel}
                    onChange={(e) => setVideoModel(e.target.value)}
                    className="flex-1 rounded-xl border border-border bg-background px-4 py-4 text-sm text-foreground"
                    placeholder={videoApiType === 'google' ? '例如 gemini-2.5-pro' : '例如 gemini-3.1-pro-preview'}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleTestApiConfig('video')}
                    disabled={testingVideo}
                  >
                    {testingVideo ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                    测试视频链路
                  </Button>
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <label className="text-sm font-medium text-foreground/90">视频识别 Base URL</label>
                <input
                  value={videoBaseUrl}
                  onChange={(e) => setVideoBaseUrl(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-4 py-4 text-sm text-foreground"
                  placeholder={videoApiType === 'google' ? '原生 Gemini 可留空' : '例如 https://cli.deffc.cloudns.org'}
                />
              </div>
              <div className="space-y-3">
                <label className="text-sm font-medium text-foreground/90">视频识别 API Key</label>
                <input
                  value={videoApiKey}
                  onChange={(e) => setVideoApiKey(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-4 py-4 text-sm text-foreground"
                  placeholder={videoApiKeyMasked ? `已保存：${videoApiKeyMasked}` : '输入视频识别专用 Key'}
                  type="password"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button onClick={handleSaveApiConfig} disabled={savingApiConfig}>
              {savingApiConfig ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              更新 API 配置
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border/20 space-y-4">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <span className="text-xs uppercase tracking-[2px] text-primary/80 block mb-2">Prompt Control Center</span>
              <CardTitle className="flex items-center gap-3 text-primary">
                <Pencil className="w-5 h-5" /> 演说大师内嵌配置中心（SYSTEM PROMPTS）
              </CardTitle>
              <p className="mt-3 text-sm leading-6 text-muted-foreground max-w-3xl">
                在这里统一调整视频/音频分析、讲稿生成、访谈引导、心理疏导、用户表达记忆提炼等核心模块的系统提示词。修改后会实时影响对应业务链路。
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowPromptReference((prev) => !prev)}
            >
              {showPromptReference ? '隐藏原版参考' : '显示原版参考'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-8 space-y-8">
          {showPromptReference ? (
            <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 text-sm text-foreground/90 space-y-3">
              <div className="font-medium text-primary">原版参考结构提示</div>
              <ul className="list-disc space-y-2 pl-5 leading-6 text-muted-foreground">
                <li>使用 Role / Task / Rules 的清晰结构组织系统提示词。</li>
                <li>视频/音频分析模块建议输出《高管级演说诊断与提升报告》式结构化结果。</li>
                <li>最终生成模块建议保留 {'{chatHistory}'} 占位符，以便注入完整对话历史。</li>
                <li>所有提示词建议使用中文、专业教练口吻，并避免空泛泛化表述。</li>
              </ul>
            </div>
          ) : null}

          <div className="space-y-6">
            <section className="rounded-2xl border border-border/40 bg-background/40 overflow-hidden">
              <div className="border-b border-border/30 px-6 py-5">
                <h3 className="text-lg font-medium text-primary">音视频深度点评教练指令</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  用于向模型发送用户上传的视频/音频内容及转写结果，输出高密度、专业化的深度分析报告。
                </p>
              </div>
              <div className="p-6">
                <textarea
                  value={videoPrompt}
                  onChange={(e) => setVideoPrompt(e.target.value)}
                  className="w-full min-h-[320px] rounded-2xl border border-border/60 bg-background dark:bg-neutral-950 px-5 py-4 text-sm leading-7 text-foreground outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                  style={{ backgroundColor: 'var(--background)', color: 'var(--foreground)' }}
                  placeholder="请输入视频/音频分析模块提示词"
                />
              </div>
            </section>

            <section className="rounded-2xl border border-border/40 bg-background/40 overflow-hidden">
              <div className="border-b border-border/30 px-6 py-5">
                <h3 className="text-lg font-medium text-primary">讲稿深度定制指令（最终生成模块）</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  用于最终讲稿输出阶段。建议保留 {'{chatHistory}'} 变量，将前序对话、访谈记录与需求上下文整合为一体化成稿。
                </p>
              </div>
              <div className="p-6">
                <textarea
                  value={speechChatPrompt}
                  onChange={(e) => setSpeechChatPrompt(e.target.value)}
                  className="w-full min-h-[320px] rounded-2xl border border-border/60 bg-background dark:bg-neutral-950 px-5 py-4 text-sm leading-7 text-foreground outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                  style={{ backgroundColor: 'var(--background)', color: 'var(--foreground)' }}
                  placeholder="请输入最终讲稿生成提示词"
                />
              </div>
            </section>

            <div className="space-y-6">
              <section className="rounded-2xl border border-border/40 bg-background/40 overflow-hidden">
                <div className="border-b border-border/30 px-6 py-5">
                  <h3 className="text-base font-medium text-primary">访谈引导提示词（讲稿生成前置模块）</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    控制 AI 与用户的访谈方式、追问深度与信息采集策略，决定最终成稿素材质量。
                  </p>
                </div>
                <div className="p-6">
                  <textarea
                    value={speechInterviewPrompt}
                    onChange={(e) => setSpeechInterviewPrompt(e.target.value)}
                    className="w-full min-h-[260px] rounded-2xl border border-border/60 bg-background dark:bg-neutral-950 px-5 py-4 text-sm leading-7 text-foreground outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                    style={{ backgroundColor: 'var(--background)', color: 'var(--foreground)' }}
                    placeholder="请输入演说访谈提示词"
                  />
                </div>
              </section>

              <section className="rounded-2xl border border-border/40 bg-background/40 overflow-hidden">
                <div className="border-b border-border/30 px-6 py-5">
                  <h3 className="text-base font-medium text-primary">心理疏导提示词（情绪支持模块）</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    用于舞台焦虑、紧张、表达压力等心理场景，建议保持高共情、高安全感与陪伴式教练风格。
                  </p>
                </div>
                <div className="p-6">
                  <textarea
                    value={psychologyPrompt}
                    onChange={(e) => setPsychologyPrompt(e.target.value)}
                    className="w-full min-h-[260px] rounded-2xl border border-border/60 bg-background dark:bg-neutral-950 px-5 py-4 text-sm leading-7 text-foreground outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                    style={{ backgroundColor: 'var(--background)', color: 'var(--foreground)' }}
                    placeholder="请输入心理疏导提示词"
                  />
                </div>
              </section>

              <section className="rounded-2xl border border-border/40 bg-background/40 overflow-hidden">
                <div className="border-b border-border/30 px-6 py-5">
                  <h3 className="text-base font-medium text-primary">用户表达记忆提炼官提示词</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    用于“我的表达档案”的记忆抽取预览，把用户资料、讲稿、测评报告、心理疏导内容提炼成 8 类长期表达记忆。可使用 {'{scope}'} 和 {'{text}'} 占位符。
                  </p>
                </div>
                <div className="p-6">
                  <textarea
                    value={memoryExtractionPrompt}
                    onChange={(e) => setMemoryExtractionPrompt(e.target.value)}
                    className="w-full min-h-[320px] rounded-2xl border border-border/60 bg-background dark:bg-neutral-950 px-5 py-4 text-sm leading-7 text-foreground outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                    style={{ backgroundColor: 'var(--background)', color: 'var(--foreground)' }}
                    placeholder="请输入用户表达记忆提炼官提示词"
                  />
                </div>
              </section>
            </div>
          </div>

          <div className="flex justify-end">
            <Button onClick={handleSavePrompt} disabled={savingPrompt}>
              {savingPrompt ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              更新系统提示词
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border/20"><CardTitle className="flex items-center gap-3"><Users className="w-5 h-5" /> 用户管理</CardTitle></CardHeader>
        <CardContent className="p-8">
          {loading ? <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin" /></div> : <div className="space-y-4">{users.map((user) => {
            const label = user.display_name || user.email;
            const isActive = user.is_active !== false;
            const isSelf = profile?.id === user.id;
            return (
            <div key={user.id} className={`border rounded-xl p-4 flex flex-col gap-4 ${isActive ? 'border-border/60' : 'border-red-500/40 bg-red-500/5'}`}>
              <div className="flex flex-col md:flex-row md:items-start gap-4 justify-between">
                <div>
                  <div className="font-semibold flex flex-wrap items-center gap-2">
                    <span>{label}</span>
                    <span className={`text-[11px] rounded-full px-2 py-0.5 ${isActive ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-red-700 dark:text-red-300'}`}>
                      {isActive ? '有效' : '无效/封禁'}
                    </span>
                    {user.tier === 'vip' ? <span className="text-[11px] rounded-full bg-primary/10 text-primary px-2 py-0.5">VIP</span> : null}
                  </div>
                  <div className="text-sm text-muted-foreground">{user.email}</div>
                  <div className="text-xs text-muted-foreground mt-1">
                    积分 {user.points} · 学分 {user.credits} · {user.tier} · VIP 到期：{formatVipExpiry(user.vip_expires_at)}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" onClick={() => toggleUserTier(user.id, user.tier || 'regular')}>{user.tier === 'vip' ? '降级 VIP' : '升为 VIP'}</Button>
                  <Button variant="outline" onClick={() => toggleUserActive(user.id, isActive)} disabled={isSelf}>
                    {isActive ? <Ban className="w-4 h-4 mr-1" /> : <CheckCircle2 className="w-4 h-4 mr-1" />}
                    {isActive ? '设为无效' : '恢复有效'}
                  </Button>
                  <Button variant="outline" onClick={() => handleDeleteUser(user.id, label)} disabled={isSelf} className="text-red-600 border-red-500/40 hover:bg-red-500/10">
                    <Trash2 className="w-4 h-4 mr-1" /> 删除
                  </Button>
                </div>
              </div>

              <div className="flex flex-col lg:flex-row lg:items-center gap-3 border-t border-border/40 pt-4">
                {editingUserId === user.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">积分</span>
                    <input type="number" value={editPoints} onChange={(e) => setEditPoints(Number(e.target.value))} className="w-28 border rounded-md px-3 py-2 bg-background text-foreground" />
                    <Button onClick={() => handleSavePoints(user.id)}>保存积分</Button>
                    <Button variant="outline" onClick={() => setEditingUserId(null)}>取消</Button>
                  </div>
                ) : (
                  <Button variant="outline" onClick={() => { setEditingUserId(user.id); setEditPoints(user.points || 0); }}>改积分</Button>
                )}

                {editingVipUserId === user.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">VIP 到期</span>
                    <input
                      type="datetime-local"
                      value={editVipExpiresAt}
                      onChange={(e) => setEditVipExpiresAt(e.target.value)}
                      className="border rounded-md px-3 py-2 bg-background text-foreground"
                    />
                    <Button onClick={() => handleSaveVipExpiry(user.id)}>保存会期</Button>
                    <Button variant="outline" onClick={() => setEditingVipUserId(null)}>取消</Button>
                  </div>
                ) : (
                  <Button variant="outline" onClick={() => { setEditingVipUserId(user.id); setEditVipExpiresAt(toDateTimeLocalValue(user.vip_expires_at)); }}>
                    <CalendarClock className="w-4 h-4 mr-1" /> 修改 VIP 会期
                  </Button>
                )}
              </div>
            </div>
            );
          })}</div>}
        </CardContent>
      </Card>
    </div>
  );
}
