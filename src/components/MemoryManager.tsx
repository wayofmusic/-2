import { useEffect, useState } from 'react';
import { Brain, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { createMemory, deleteMemory, extractMemoryPreview, extractMemoryUploadPreview, listMemories, MemoryExtractCandidate, updateMemory, UserMemory } from '@/lib/api';

const scopeOptions = [
  { value: 'global', label: '全局' },
  { value: 'speech', label: '讲稿' },
  { value: 'psychology', label: '演说信念' },
  { value: 'video-analysis', label: '专家点评' },
];

const categoryOptions = [
  { value: 'identity_role', label: '身份角色', hint: '我是谁、行业、角色、阶段' },
  { value: 'expression_scene', label: '表达场景', hint: '述职、路演、答辩、直播等' },
  { value: 'audience_profile', label: '听众画像', hint: '讲给谁听、他们关心什么' },
  { value: 'expression_style', label: '表达风格', hint: '正式、口语、有力量、温和' },
  { value: 'content_asset', label: '内容资产', hint: '故事、案例、数据、金句' },
  { value: 'expression_issue', label: '表达问题', hint: '逻辑、语速、台风、结尾等' },
  { value: 'psychological_state', label: '心理状态', hint: '紧张触发、信念、鼓励方式' },
  { value: 'growth_track', label: '成长轨迹', hint: '训练主题、进步、下次重点' },
  { value: 'other', label: '其他', hint: '其他长期有用信息' },
  // legacy fallback labels
  { value: 'identity', label: '身份' },
  { value: 'style_preference', label: '风格偏好' },
  { value: 'common_scene', label: '常用场景' },
  { value: 'business_material', label: '业务素材' },
  { value: 'audience', label: '常见听众' },
  { value: 'speech_asset', label: '表达资产' },
  { value: 'psychology_pattern', label: '信念模式' },
];

function label(options: { value: string; label: string }[], value: string) {
  return options.find((option) => option.value === value)?.label || value;
}

export function MemoryManager() {
  const [memories, setMemories] = useState<UserMemory[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ scope: 'global', category: 'identity_role', content: '', importance: 4 });
  const [analysisScope, setAnalysisScope] = useState('speech');
  const [analysisText, setAnalysisText] = useState('');
  const [analysisFile, setAnalysisFile] = useState<File | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [candidates, setCandidates] = useState<MemoryExtractCandidate[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      setMemories(await listMemories());
    } catch (error: any) {
      toast.error(error?.message || '记忆加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const addMemory = async () => {
    if (!form.content.trim()) {
      toast.error('请先填写记忆内容');
      return;
    }
    setSaving(true);
    try {
      await createMemory({ ...form, content: form.content.trim() });
      setForm({ scope: 'global', category: 'identity_role', content: '', importance: 4 });
      await load();
      toast.success('已保存到表达记忆');
    } catch (error: any) {
      toast.error(error?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const analyzeMaterial = async () => {
    if (!analysisFile && !analysisText.trim()) {
      toast.error('请上传 txt/md/docx 文档，或粘贴一段资料');
      return;
    }
    setAnalyzing(true);
    try {
      const result = analysisFile
        ? await extractMemoryUploadPreview(analysisScope, analysisFile)
        : await extractMemoryPreview({ scope: analysisScope, text: analysisText.trim() });
      setCandidates(result.memories || []);
      if (!result.memories?.length) toast.info('没有提炼出适合长期保存的表达记忆');
      else toast.success(`已提炼 ${result.memories.length} 条候选记忆，请确认后保存`);
    } catch (error: any) {
      toast.error(error?.message || '分析失败');
    } finally {
      setAnalyzing(false);
    }
  };

  const saveCandidate = async (candidate: MemoryExtractCandidate) => {
    try {
      await createMemory({
        scope: candidate.scope,
        category: candidate.category,
        content: candidate.content,
        importance: candidate.importance,
        confidence: candidate.confidence,
        source: analysisFile ? 'uploaded_document' : 'material_analysis',
        status: candidate.confidence >= 0.55 ? 'active' : 'pending',
      });
      setCandidates((items) => items.filter((item) => item !== candidate));
      await load();
      toast.success('已保存候选记忆');
    } catch (error: any) {
      toast.error(error?.message || '保存失败');
    }
  };

  const saveAllCandidates = async () => {
    if (!candidates.length) return;
    setSaving(true);
    try {
      for (const candidate of candidates) {
        await createMemory({
          scope: candidate.scope,
          category: candidate.category,
          content: candidate.content,
          importance: candidate.importance,
          confidence: candidate.confidence,
          source: analysisFile ? 'uploaded_document' : 'material_analysis',
          status: candidate.confidence >= 0.55 ? 'active' : 'pending',
        });
      }
      setCandidates([]);
      await load();
      toast.success('候选记忆已全部保存');
    } catch (error: any) {
      toast.error(error?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const archiveMemory = async (memory: UserMemory) => {
    try {
      await updateMemory(memory.id, { status: 'archived' });
      setMemories((items) => items.filter((item) => item.id !== memory.id));
      toast.success('已归档');
    } catch (error: any) {
      toast.error(error?.message || '归档失败');
    }
  };

  const removeMemory = async (memory: UserMemory) => {
    if (!window.confirm('确认删除这条表达记忆？删除后不可恢复。')) return;
    try {
      await deleteMemory(memory.id);
      setMemories((items) => items.filter((item) => item.id !== memory.id));
      toast.success('已删除');
    } catch (error: any) {
      toast.error(error?.message || '删除失败');
    }
  };

  return (
    <Card className="border border-primary/20 md:col-span-2 overflow-hidden">
      <CardHeader className="border-b border-border/20 bg-primary/5">
        <CardTitle className="flex items-center gap-3 text-sm"><Brain className="w-4 h-4 text-primary" /> 我的表达档案</CardTitle>
        <p className="text-xs text-muted-foreground mt-2">让 SpeechPro 记住你的身份、场景、听众、风格、素材、问题、心理状态和成长轨迹。后续生成讲稿、测评反馈和演说信念辅导会按场景调用相关记忆。</p>
      </CardHeader>
      <CardContent className="pt-6 space-y-5">
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_120px]">
          <select className="h-12 rounded-md border border-border bg-background px-3 text-sm" value={form.scope} onChange={(e) => setForm((prev) => ({ ...prev, scope: e.target.value }))}>
            {scopeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select className="h-12 rounded-md border border-border bg-background px-3 text-sm" value={form.category} onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}>
            {categoryOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select className="h-12 rounded-md border border-border bg-background px-3 text-sm" value={form.importance} onChange={(e) => setForm((prev) => ({ ...prev, importance: Number(e.target.value) }))}>
            {[5,4,3,2,1].map((value) => <option key={value} value={value}>{value}星</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          <Input value={form.content} onChange={(e) => setForm((prev) => ({ ...prev, content: e.target.value }))} placeholder="例如：用户是创业者，经常做客户提案；过往测评显示结尾行动召唤偏弱。" />
          <Button onClick={addMemory} disabled={saving || !form.content.trim()} className="gap-2 shrink-0">{saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}保存</Button>
        </div>

        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-5 space-y-4">
          <div>
            <div className="font-semibold text-sm">资料 / 文档自动提炼</div>
            <div className="text-xs text-muted-foreground mt-1">上传 txt / md / docx，或粘贴个人介绍、过往讲稿、路演稿、测评报告、心理疏导记录。系统只生成候选记忆，必须由你确认后才保存。</div>
          </div>
          <div className="grid gap-3 md:grid-cols-[160px_1fr]">
            <select className="h-11 rounded-md border border-border bg-background px-3 text-sm" value={analysisScope} onChange={(e) => setAnalysisScope(e.target.value)}>
              {scopeOptions.filter((option) => option.value !== 'global').map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <input type="file" accept=".txt,.md,.markdown,.docx,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => setAnalysisFile(e.target.files?.[0] || null)} className="h-11 rounded-md border border-border bg-background px-3 py-2 text-sm" />
          </div>
          <textarea value={analysisText} onChange={(e) => setAnalysisText(e.target.value)} placeholder="也可以直接粘贴资料文本。若同时上传文件，将优先分析文件。" className="w-full min-h-[120px] rounded-xl border border-border bg-background px-4 py-3 text-sm leading-6 text-foreground outline-none focus:border-primary/50" />
          <div className="flex flex-wrap gap-2 justify-between items-center">
            <div className="text-xs text-muted-foreground">触发方式：点击“分析资料”时启动记忆提炼官；平时不会自动读取你的资料。</div>
            <Button onClick={analyzeMaterial} disabled={analyzing || (!analysisFile && !analysisText.trim())} className="gap-2">{analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}分析资料</Button>
          </div>
          {candidates.length ? (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold">候选记忆</div>
                <Button size="sm" variant="outline" disabled={saving} onClick={saveAllCandidates}>全部确认保存</Button>
              </div>
              {candidates.map((candidate, index) => (
                <div key={`${candidate.category}-${index}`} className="rounded-xl border border-border bg-card p-3 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs">{label(scopeOptions, candidate.scope)}</span>
                    <span className="rounded-full bg-muted text-muted-foreground px-2 py-0.5 text-xs">{label(categoryOptions, candidate.category)}</span>
                    <span className="rounded-full bg-muted text-muted-foreground px-2 py-0.5 text-xs">重要度 {candidate.importance}/5</span>
                    <span className="rounded-full bg-muted text-muted-foreground px-2 py-0.5 text-xs">置信度 {Math.round(candidate.confidence * 100)}%</span>
                  </div>
                  <div className="text-sm text-foreground">{candidate.content}</div>
                  {candidate.reason ? <div className="text-xs text-muted-foreground">理由：{candidate.reason}</div> : null}
                  <div className="flex justify-end"><Button size="sm" onClick={() => saveCandidate(candidate)}>确认保存</Button></div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <div className="space-y-3">
          {loading ? <div className="text-sm text-muted-foreground py-8 text-center">正在加载...</div> : memories.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-primary/20 bg-primary/5 p-8 text-center">
              <div className="font-semibold">还没有表达记忆</div>
              <div className="text-sm text-muted-foreground mt-2">先保存一条身份或风格偏好，演说大师就会开始变得更懂你。</div>
            </div>
          ) : memories.map((memory) => (
            <div key={memory.id} className="rounded-2xl border border-border bg-card/70 p-4 flex flex-col md:flex-row md:items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap gap-2 mb-2">
                  <span className="rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs">{label(scopeOptions, memory.scope)}</span>
                  <span className="rounded-full bg-muted text-muted-foreground px-2 py-0.5 text-xs">{label(categoryOptions, memory.category)}</span>
                  <span className="rounded-full bg-muted text-muted-foreground px-2 py-0.5 text-xs">{memory.importance}星</span>
                </div>
                <div className="text-sm text-foreground">{memory.content}</div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="gap-1" onClick={() => archiveMemory(memory)}><Save className="w-3.5 h-3.5" />归档</Button>
                <Button variant="ghost" size="sm" className="gap-1 text-red-500 hover:bg-red-500/10" onClick={() => removeMemory(memory)}><Trash2 className="w-3.5 h-3.5" />删除</Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
