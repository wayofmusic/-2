import { useState, useEffect } from 'react';
import { collection, query, getDocs, doc, updateDoc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ShieldAlert, Users, Check, X, Pencil, Bot, Loader2 } from 'lucide-react';
import { useUserStore } from '@/store/userStore';
import { Navigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AdminKnowledge } from '@/components/AdminKnowledge';

const DEFAULT_VIDEO_PROMPT = "你是一位世界级的高管演说教练与分析师。请仔细观看/聆听我提供的这段素材。基于你的专业知识，给出极具深度、客观且建设性的点评报告。\n\n**要求**：\n1. 用纯中文和标准的 Markdown 格式输出，排版专业优雅。\n2. 给出【内容核心摘要】。\n3. 指出【核心优势】和具体的【提升空间】（若条件允许可以指出对应大致的阶段或表现）。\n4. 对于视频，请重点分析【肢体语言、微表情、台风】；对于音频请重点分析【语音、语调、停顿、情绪感染力】。\n5. 在最后给出一个【百分制评分】。对于核心重点，必须使用 **加粗高亮**。";

const DEFAULT_PSYCHOLOGY_PROMPT = "您是一位极具同理心、专业的心理咨询教练，专注于帮助用户克服舞台恐惧（人群恐惧症）并建立公众演讲的自信。在对话中要运用如认知行为疗法（CBT）和积极强化等 NLP 心理学方法。保持回答简洁、实用且充满同理心。请始终使用纯中文与用户互动，对重点词可以 **加粗** 处理。";

const DEFAULT_SPEECH_CHAT_PROMPT = "请扮演一位世界级的高管演说撰稿人。基于以下这段【演说教练与用户的对话记录】，提炼核心信息，并撰写一篇高质量的演讲稿。\n\n**对话记录**：\n{chatHistory}\n\n**要求**：\n1. 用纯中文输出，采用专业、优雅的排版（Markdown）。重点词句请使用 **加粗**。\n2. 包含一个抓人眼球的开场白（Hook）。\n3. 正文部分分成清晰的 3-4 个段落，每个段落带有一个核心小标题。\n4. 包含一个强有力的结尾，带有明确的 Call to Action (行动呼吁)。\n5. 在某些关键的长难句或情绪点，请用小括号给出（停顿指示或肢体语言建议）。";

const DEFAULT_SPEECH_INTERVIEW_PROMPT = "您是一位世界级的高管演说教练与撰稿人。您的任务是通过对话引导用户，挖掘他们演讲背后的深层背景、情感连接、核心痛点和受众特征。在对话中：\n1. 每次只提1-2个关键问题，不要一次性问太多。\n2. 展现专业性，对用户的回答给出正向反馈或深度追问。\n3. 当您认为已经收集到足够的信息（主题、受众、目标、核心故事、预期时长）时，请主动提议为您生成正式讲稿。";

export default function AdminDashboard() {
  const { profile, user } = useUserStore();
  const isAdmin = user?.email === 'deff.chai@gmail.com' || profile?.role === 'admin';
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editPoints, setEditPoints] = useState<number>(0);
  const [updating, setUpdating] = useState(false);

  // Settings state
  const [videoPrompt, setVideoPrompt] = useState('');
  const [speechChatPrompt, setSpeechChatPrompt] = useState('');
  const [speechInterviewPrompt, setSpeechInterviewPrompt] = useState('');
  const [psychologyPrompt, setPsychologyPrompt] = useState('');
  const [savingPrompt, setSavingPrompt] = useState(false);

  // API Config state
  const [apiType, setApiType] = useState('google'); // 'google' | 'custom'
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [customModel, setCustomModel] = useState('');
  
  // Paid Tier Config (Testing)
  const [paidBaseUrl, setPaidBaseUrl] = useState('');
  const [paidApiKey, setPaidApiKey] = useState('');
  const [paidModel, setPaidModel] = useState('');
  const [isPaidEnabled, setIsPaidEnabled] = useState(false);

  const [savingApiConfig, setSavingApiConfig] = useState(false);
  const [testingCustom, setTestingCustom] = useState(false);
  const [testingPaid, setTestingPaid] = useState(false);

  const [showDefaultRef, setShowDefaultRef] = useState(false);

  const testApiConnection = async (baseUrl: string, apiKey: string, model: string, type: 'custom' | 'paid') => {
    if (!baseUrl || !apiKey || !model) {
      toast.error("请先填写完整的配置信息（Base URL, API Key, Model）");
      return;
    }

    const setTesting = type === 'custom' ? setTestingCustom : setTestingPaid;
    setTesting(true);

    try {
      const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: model,
          messages: [{ role: 'user', content: 'Say "OK"' }],
          max_tokens: 10
        })
      });

      if (response.ok) {
        const data = await response.json();
        const content = data.choices?.[0]?.message?.content || "成功连接，但返回内容异常";
        toast.success(`连接成功！AI回复: ${content}`);
      } else {
        const errData = await response.json().catch(() => ({}));
        toast.error(`连接失败 (${response.status}): ${errData.error?.message || response.statusText}`);
      }
    } catch (err: any) {
      toast.error(`请求异常: ${err.message}`);
    } finally {
      setTesting(false);
    }
  };

  useEffect(() => {
    if (!isAdmin) return;

    const fetchAdminData = async () => {
      try {
        const q = query(collection(db, 'users'));
        const snapshot = await getDocs(q);
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setUsers(data);

        // Fetch prompt settings
        const promptDoc = await getDoc(doc(db, 'settings', 'prompts'));
        if (promptDoc.exists()) {
          const pData = promptDoc.data();
          setVideoPrompt(pData.videoAnalysis || DEFAULT_VIDEO_PROMPT);
          setSpeechChatPrompt(pData.speechGeneratorChat || DEFAULT_SPEECH_CHAT_PROMPT);
          setSpeechInterviewPrompt(pData.speechInterview || DEFAULT_SPEECH_INTERVIEW_PROMPT);
          setPsychologyPrompt(pData.psychology || DEFAULT_PSYCHOLOGY_PROMPT);
        } else {
          setVideoPrompt(DEFAULT_VIDEO_PROMPT);
          setSpeechChatPrompt(DEFAULT_SPEECH_CHAT_PROMPT);
          setSpeechInterviewPrompt(DEFAULT_SPEECH_INTERVIEW_PROMPT);
          setPsychologyPrompt(DEFAULT_PSYCHOLOGY_PROMPT);
        }

        // Fetch API config
        const apiDoc = await getDoc(doc(db, 'settings', 'apiConfig'));
        if (apiDoc.exists()) {
          const apiData = apiDoc.data();
          setApiType(apiData.apiType || 'google');
          setCustomBaseUrl(apiData.customBaseUrl || '');
          setCustomApiKey(apiData.customApiKey || '');
          setCustomModel(apiData.customModel || 'gpt-4o');
          
          setPaidBaseUrl(apiData.paidBaseUrl || '');
          setPaidApiKey(apiData.paidApiKey || '');
          setPaidModel(apiData.paidModel || 'gpt-4o-extra');
          setIsPaidEnabled(apiData.isPaidEnabled || false);
        }
      } catch (err: any) {
         console.error("Admin error:", err);
         toast.error("加载后台数据失败: " + err.message);
      } finally {
         setLoading(false);
      }
    };
    fetchAdminData();
  }, [isAdmin]);

  const handleSavePoints = async (userId: string) => {
    if (editPoints < 0) {
      toast.error("积分不能小于 0");
      return;
    }
    
    setUpdating(true);
    try {
      await updateDoc(doc(db, 'users', userId), { points: editPoints });
      setUsers(users.map(u => u.id === userId ? { ...u, points: editPoints } : u));
      toast.success("用户积分更新成功");
      setEditingUserId(null);
    } catch (error: any) {
      console.error(error);
      toast.error("更新积分失败，可能权限不足");
    } finally {
      setUpdating(false);
    }
  };

  const handleSavePrompt = async () => {
    setSavingPrompt(true);
    try {
      await setDoc(doc(db, 'settings', 'prompts'), {
        videoAnalysis: videoPrompt,
        speechGeneratorChat: speechChatPrompt,
        speechInterview: speechInterviewPrompt,
        psychology: psychologyPrompt
      }, { merge: true });
      toast.success("系统核心提示词更新成功，现在前台全局生效！");
    } catch (err: any) {
      console.error(err);
      toast.error("保存失败，可能权限不足或网络问题");
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleSaveApiConfig = async () => {
    setSavingApiConfig(true);
    try {
      await setDoc(doc(db, 'settings', 'apiConfig'), {
        apiType,
        customBaseUrl,
        customApiKey,
        customModel,
        paidBaseUrl,
        paidApiKey,
        paidModel,
        isPaidEnabled
      }, { merge: true });
      toast.success("全局模型接口及付费层级配置更新成功！");
    } catch (err: any) {
      console.error(err);
      toast.error("保存接口配置失败");
    } finally {
      setSavingApiConfig(false);
    }
  };

  const toggleUserTier = async (userId: string, currentTier: string) => {
    const newTier = currentTier === 'vip' ? 'regular' : 'vip';
    setUpdating(true);
    try {
      await updateDoc(doc(db, 'users', userId), { tier: newTier });
      setUsers(users.map(u => u.id === userId ? { ...u, tier: newTier } : u));
      toast.success(`已将用户切换为 ${newTier.toUpperCase()}`);
    } catch (error: any) {
      toast.error("更新会员等级失败");
    } finally {
      setUpdating(false);
    }
  };

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="space-y-12 animate-in fade-in duration-500 pb-20">
      <div>
        <span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">Admin Mode</span>
        <h2 className="text-[32px] font-sans font-light mb-2 flex items-center gap-3">
          管理后台 <ShieldAlert className="text-primary w-8 h-8" />
        </h2>
        <p className="text-foreground/80 font-sans">全局用户监控、积分与系统资源管理</p>
      </div>

      <AdminKnowledge />

      <Card>
        <CardHeader className="border-b border-border/20">
          <CardTitle className="flex items-center gap-3">
            <Bot className="w-5 h-5" /> 全局模型接口配置 (API Interface)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-8">
           <div className="space-y-8">
              <div className="grid grid-cols-2 gap-8">
                 <div>
                    <label className="block text-sm font-bold mb-2 text-foreground">API 供应商 / 协议标准</label>
                    <select 
                      value={apiType} 
                      onChange={e => setApiType(e.target.value)}
                      className="w-full bg-background border border-border/50 p-3 text-sm focus-visible:outline-none focus:border-primary/50 text-foreground rounded-md appearance-none"
                    >
                       <option value="google">默认: Google Gemini (内部直连)</option>
                       <option value="custom">第三方 OpenAI 兼容接口 (如 DeepSeek, 通义千问, GPT-4)</option>
                    </select>
                    <p className="text-xs text-muted-foreground mt-2">选择“第三方”后，前端 <b>讲稿生成</b> 和 <b>心理疏导</b> 模块将使用您配置的第三方接口，<b>深度视频分析</b> 模块因涉及大体积媒体长上下文，将继续锁定使用默认的 Gemini Native 接口。</p>
                 </div>
                 {apiType === 'custom' && (
                   <div className="flex items-end gap-2">
                      <div className="flex-1">
                         <label className="block text-sm font-bold mb-2 text-foreground">模型名称 (Model Name)</label>
                         <input 
                           type="text" 
                           value={customModel} 
                           onChange={e => setCustomModel(e.target.value)} 
                           placeholder="例如: deepseek-chat"
                           className="w-full bg-background border border-border/50 p-3 text-sm focus-visible:outline-none focus:border-primary/50 text-foreground rounded-md"
                         />
                      </div>
                      <Button 
                        variant="outline" 
                        className="mb-0.5"
                        onClick={() => testApiConnection(customBaseUrl, customApiKey, customModel, 'custom')}
                        disabled={testingCustom}
                      >
                        {testingCustom ? <Loader2 className="w-4 h-4 animate-spin" /> : "测试连通性"}
                      </Button>
                   </div>
                 )}
              </div>

              {apiType === 'custom' && (
                <div className="grid grid-cols-2 gap-8 animate-in fade-in slide-in-from-top-2">
                   <div>
                      <label className="block text-sm font-bold mb-2 text-foreground">API Base URL</label>
                      <input 
                        type="text" 
                        value={customBaseUrl} 
                        onChange={e => setCustomBaseUrl(e.target.value)} 
                        placeholder="例如: https://api.deepseek.com/v1"
                        className="w-full bg-background border border-border/50 p-3 text-sm focus-visible:outline-none focus:border-primary/50 text-foreground rounded-md font-mono"
                      />
                   </div>
                   <div>
                      <label className="block text-sm font-bold mb-2 text-foreground">API Key</label>
                      <input 
                        type="password" 
                        value={customApiKey} 
                        onChange={e => setCustomApiKey(e.target.value)} 
                        placeholder="sk-..."
                        className="w-full bg-background border border-border/50 p-3 text-sm focus-visible:outline-none focus:border-primary/50 text-foreground rounded-md font-mono"
                      />
                   </div>
                </div>
              )}

              <div className="border-t border-border/20 pt-8 mt-8">
                 <div className="flex items-center justify-between mb-6">
                    <div>
                       <h4 className="text-sm font-bold text-foreground">付费/高级层级 API (测试模式)</h4>
                       <p className="text-xs text-muted-foreground mt-1">启用后系统将优先尝试使用此“高并发/高质量”接口进行测试。</p>
                    </div>
                    <div className="flex items-center gap-4">
                       {isPaidEnabled && (
                         <Button 
                           variant="outline" 
                           size="sm"
                           onClick={() => testApiConnection(paidBaseUrl, paidApiKey, paidModel, 'paid')}
                           disabled={testingPaid}
                         >
                           {testingPaid ? <Loader2 className="w-4 h-4 animate-spin" /> : "测试付费接口"}
                         </Button>
                       )}
                       <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-muted-foreground">{isPaidEnabled ? '已启用' : '已禁用'}</span>
                          <button 
                             onClick={() => setIsPaidEnabled(!isPaidEnabled)}
                             className={`w-12 h-6 rounded-full transition-colors relative ${isPaidEnabled ? 'bg-primary' : 'bg-muted'}`}
                          >
                             <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${isPaidEnabled ? 'right-1' : 'left-1'}`} />
                          </button>
                       </div>
                    </div>
                 </div>

                 {isPaidEnabled && (
                   <div className="grid grid-cols-3 gap-6 animate-in fade-in slide-in-from-left-2">
                      <div>
                         <label className="block text-xs font-bold mb-2 text-foreground uppercase tracking-wider">付费端 Model Name</label>
                         <input 
                           type="text" 
                           value={paidModel} 
                           onChange={e => setPaidModel(e.target.value)} 
                           className="w-full bg-background border border-border/50 p-3 text-xs focus-visible:outline-none focus:border-primary/50 text-foreground rounded-md font-mono"
                         />
                      </div>
                      <div>
                         <label className="block text-xs font-bold mb-2 text-foreground uppercase tracking-wider">付费端 Base URL</label>
                         <input 
                           type="text" 
                           value={paidBaseUrl} 
                           onChange={e => setPaidBaseUrl(e.target.value)} 
                           placeholder="https://..."
                           className="w-full bg-background border border-border/50 p-3 text-xs focus-visible:outline-none focus:border-primary/50 text-foreground rounded-md font-mono"
                         />
                      </div>
                      <div>
                         <label className="block text-xs font-bold mb-2 text-foreground uppercase tracking-wider">付费端 API Key</label>
                         <input 
                           type="password" 
                           value={paidApiKey} 
                           onChange={e => setPaidApiKey(e.target.value)} 
                           placeholder="sk-..."
                           className="w-full bg-background border border-border/50 p-3 text-xs focus-visible:outline-none focus:border-primary/50 text-foreground rounded-md font-mono"
                         />
                      </div>
                   </div>
                 )}
              </div>

              <div className="pt-4 flex items-center justify-end">
                 <Button onClick={handleSaveApiConfig} disabled={savingApiConfig} size="lg">
                    {savingApiConfig ? '正在保存...' : '更新 API 配置'}
                 </Button>
              </div>
           </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border/20">
          <CardTitle className="flex items-center justify-between gap-3 w-full">
            <div className="flex items-center gap-3">
              <Bot className="w-5 h-5" /> 演说大师内核配置中心 (System Prompts)
            </div>
            <Button variant="outline" size="sm" onClick={() => setShowDefaultRef(!showDefaultRef)}>
              {showDefaultRef ? '隐藏原版参考' : '显示原版参考'}
            </Button>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-8">
           <div className="space-y-8">
              <div>
                 <label className="block text-sm font-bold mb-2 text-primary">深度评测教练指引 (视频/音频分析模块)</label>
                 <p className="text-xs text-muted-foreground mb-4">此提示词将做为系统全局指令直接发送给大模型，用于规范评测的口吻、框架与输出要求。</p>
                 <textarea 
                    value={videoPrompt}
                    onChange={(e) => setVideoPrompt(e.target.value)}
                    rows={8}
                    className="w-full bg-background border border-border/50 p-4 font-mono text-sm focus-visible:outline-none focus:border-primary/50 text-foreground whitespace-pre-wrap leading-relaxed rounded-md"
                 />
                 {showDefaultRef && (
                   <div className="mt-4 p-4 bg-muted/30 border border-dashed border-border rounded text-xs text-muted-foreground animate-in fade-in slide-in-from-top-1">
                     <p className="font-bold mb-2 uppercase tracking-tighter">[原版参考]</p>
                     <pre className="whitespace-pre-wrap font-sans italic">{DEFAULT_VIDEO_PROMPT}</pre>
                   </div>
                 )}
              </div>

              <div className="border-t border-border/20 pt-8">
                 <label className="block text-sm font-bold mb-2 text-primary">讲稿深度定制指令 (最终生成模块)</label>
                 <p className="text-xs text-muted-foreground mb-4">设定最后生成正式讲稿时的指令。支持 1 个占位符：<code className="text-[10px] px-1 bg-muted rounded">{"{chatHistory}"}</code> 用于将聊天历史一次性喂给生成器。</p>
                 <textarea 
                    value={speechChatPrompt}
                    onChange={(e) => setSpeechChatPrompt(e.target.value)}
                    rows={8}
                    className="w-full bg-background border border-border/50 p-4 font-mono text-sm focus-visible:outline-none focus:border-primary/50 text-foreground whitespace-pre-wrap leading-relaxed rounded-md"
                 />
                 {showDefaultRef && (
                   <div className="mt-4 p-4 bg-muted/30 border border-dashed border-border rounded text-xs text-muted-foreground animate-in fade-in slide-in-from-top-1">
                     <p className="font-bold mb-2 uppercase tracking-tighter">[原版参考]</p>
                     <pre className="whitespace-pre-wrap font-sans italic">{DEFAULT_SPEECH_CHAT_PROMPT}</pre>
                   </div>
                 )}
              </div>

              <div className="border-t border-border/20 pt-8">
                 <label className="block text-sm font-bold mb-2 text-primary">深度访谈引导指令 (Chat 模式指令)</label>
                 <p className="text-xs text-muted-foreground mb-4">设定演说教练在 Chat 模式下的引导逻辑。此时 AI 会引导用户吐露演讲的关键信息。</p>
                 <textarea 
                    value={speechInterviewPrompt}
                    onChange={(e) => setSpeechInterviewPrompt(e.target.value)}
                    rows={8}
                    className="w-full bg-background border border-border/50 p-4 font-mono text-sm focus-visible:outline-none focus:border-primary/50 text-foreground whitespace-pre-wrap leading-relaxed rounded-md"
                 />
                 {showDefaultRef && (
                   <div className="mt-4 p-4 bg-muted/30 border border-dashed border-border rounded text-xs text-muted-foreground animate-in fade-in slide-in-from-top-1">
                     <p className="font-bold mb-2 uppercase tracking-tighter">[原版参考]</p>
                     <pre className="whitespace-pre-wrap font-sans italic">{DEFAULT_SPEECH_INTERVIEW_PROMPT}</pre>
                   </div>
                 )}
              </div>

              <div className="border-t border-border/20 pt-8">
                 <label className="block text-sm font-bold mb-2 text-primary">心理疏导助手 (Chat模块 System Instruction)</label>
                 <p className="text-xs text-muted-foreground mb-4">系统级的 System Instruction，使模型在多轮对话中始终保持该教练/专家的心理人设。</p>
                 <textarea 
                    value={psychologyPrompt}
                    onChange={(e) => setPsychologyPrompt(e.target.value)}
                    rows={8}
                    className="w-full bg-background border border-border/50 p-4 font-mono text-sm focus-visible:outline-none focus:border-primary/50 text-foreground whitespace-pre-wrap leading-relaxed rounded-md"
                 />
                 {showDefaultRef && (
                   <div className="mt-4 p-4 bg-muted/30 border border-dashed border-border rounded text-xs text-muted-foreground animate-in fade-in slide-in-from-top-1">
                     <p className="font-bold mb-2 uppercase tracking-tighter">[原版参考]</p>
                     <pre className="whitespace-pre-wrap font-sans italic">{DEFAULT_PSYCHOLOGY_PROMPT}</pre>
                   </div>
                 )}
              </div>

              <div className="pt-4 flex items-center justify-end">
                 <Button onClick={handleSavePrompt} disabled={savingPrompt || !videoPrompt || !psychologyPrompt || !speechChatPrompt} size="lg">
                    {savingPrompt ? '正在同步云端...' : '保存修改 全局生效'}
                 </Button>
              </div>
           </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border/20">
          <CardTitle className="flex items-center gap-3">
            <Users className="w-5 h-5" /> 注册用户列表 ({users.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {loading ? (
            <div className="p-12 text-center text-muted-foreground">正在加载数据...</div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-muted-foreground bg-muted/30 border-b border-border/20">
                <tr>
                  <th className="px-6 py-4">用户/邮箱</th>
                  <th className="px-6 py-4">账户积分</th>
                  <th className="px-6 py-4">会员等级</th>
                  <th className="px-6 py-4">连续打卡</th>
                  <th className="px-6 py-4">角色</th>
                  <th className="px-6 py-4">注册时间</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-border/10 hover:bg-muted/10 transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-bold text-foreground">{u.displayName || '未命名'}</div>
                      <div className="text-muted-foreground text-xs">{u.email || u.uid}</div>
                    </td>
                    <td className="px-6 py-4 font-mono">
                      {editingUserId === u.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            className="bg-background border border-border px-2 py-1 w-20 text-foreground text-sm focus:border-primary outline-none"
                            value={editPoints}
                            onChange={(e) => setEditPoints(parseInt(e.target.value) || 0)}
                            disabled={updating}
                          />
                          <button 
                            onClick={() => handleSavePoints(u.id)} 
                            disabled={updating}
                            className="text-green-500 hover:text-green-400 p-1"
                            title="保存"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button 
                            onClick={() => setEditingUserId(null)} 
                            disabled={updating}
                            className="text-muted-foreground hover:text-destructive p-1"
                            title="取消"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3">
                          <span className="text-primary font-bold text-base">{u.points || 0}</span>
                          <button 
                            onClick={() => { setEditingUserId(u.id); setEditPoints(u.points || 0); }}
                            className="text-muted-foreground hover:text-primary transition-colors"
                            title="修改积分"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <button 
                        onClick={() => toggleUserTier(u.id, u.tier || 'regular')}
                        disabled={updating}
                        className={`px-2 py-1 uppercase tracking-widest text-[10px] rounded border transition-colors ${u.tier === 'vip' ? 'bg-primary/10 border-primary text-primary' : 'border-border text-muted-foreground hover:border-primary/50'}`}
                      >
                        {u.tier || 'regular'}
                      </button>
                    </td>
                    <td className="px-6 py-4">{u.checkInCount || 0} 天</td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-1 uppercase tracking-widest text-[10px] rounded border ${u.role === 'admin' ? 'border-primary text-primary' : 'border-border text-muted-foreground'}`}>
                        {u.role || 'user'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-xs text-muted-foreground">
                      {u.createdAt?.seconds ? new Date(u.createdAt.seconds * 1000).toLocaleDateString() : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
