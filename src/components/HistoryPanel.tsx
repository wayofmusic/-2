import { useState, useEffect } from "react";
import { Download, FileText, History, MessageSquare, PlusCircle, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/Button";
import { deleteChatSession, getChatHistory, ChatSession } from "@/lib/history";
import { useUserStore } from "@/store/userStore";

interface HistoryPanelProps {
  type: string;
  currentSessionId: string | null;
  onSelectSession: (session: ChatSession) => void;
  onNewSession: () => void;
}

function moduleCopy(type: string) {
  if (type === 'video-analysis') {
    return {
      button: '历史报告',
      title: '历史报告',
      subtitle: '管理每次专家点评报告',
      emptyTitle: '暂无历史报告',
      emptyDesc: '完成一次专家点评后，会自动保存到这里',
      newLabel: '开始新测评',
      exportToast: '已复制完整报告',
      deleteTitle: '删除历史报告？',
      deleteDesc: '删除后不可恢复。',
      assistantName: '专家教练',
      bodyTitle: '专家点评报告',
    };
  }
  if (type === 'psychology') {
    return {
      button: '辅导历史',
      title: '辅导历史',
      subtitle: '管理每次演说信念辅导',
      emptyTitle: '暂无辅导历史',
      emptyDesc: '完成一次信念辅导后，会自动保存到这里',
      newLabel: '开始新辅导',
      exportToast: '已复制完整记录',
      deleteTitle: '删除辅导记录？',
      deleteDesc: '删除后不可恢复。',
      assistantName: '心理顾问',
      bodyTitle: '辅导记录',
    };
  }
  return {
    button: '历史记录',
    title: '历史对话',
    subtitle: '管理每次演说梳理记录',
    emptyTitle: '暂无历史对话',
    emptyDesc: '完成一次演说梳理后，会自动保存到这里',
    newLabel: '开启新对话',
    exportToast: '已复制完整记录',
    deleteTitle: '删除历史对话？',
    deleteDesc: '删除后不可恢复，已生成的讲稿记录也会一并删除。',
    assistantName: '演说专家',
    bodyTitle: '对话记录',
  };
}

function formatTime(value?: string) {
  if (!value) return '刚刚';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '刚刚';
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `今天 ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${time}`;
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function truncate(text: string, limit = 72) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > limit ? `${clean.slice(0, limit)}...` : clean;
}

function sessionSummary(session: ChatSession) {
  const firstUser = session.messages?.find((message) => message.role === 'user' && message.text)?.text;
  const firstAssistant = session.messages?.find((message) => (message.role === 'assistant' || message.role === 'model') && message.text)?.text;
  return truncate(firstUser || firstAssistant || '暂无摘要');
}

function roundLabel(session: ChatSession, type: string) {
  if (type === 'video-analysis') return '报告';
  const userCount = session.messages?.filter((message) => message.role === 'user' && message.text).length || 0;
  const assistantCount = session.messages?.filter((message) => (message.role === 'assistant' || message.role === 'model') && message.text).length || 0;
  return `${Math.max(userCount, assistantCount, session.messages?.length || 0)} 轮`;
}

function hasGeneratedOutput(session: ChatSession, type: string) {
  if (type === 'video-analysis') return Boolean(session.messages?.some((m) => (m.role === 'assistant' || m.role === 'model') && m.text));
  return Boolean(session.extraData?.generatedScript);
}

function buildExportText(session: ChatSession, type: string) {
  const copy = moduleCopy(type);
  const lines: string[] = [];
  lines.push(`《${session.title || copy.title}》`);
  lines.push('');
  lines.push(`更新时间：${formatTime(session.updatedAt || session.createdAt)}`);
  lines.push(`记录类型：${copy.title}`);
  lines.push('');

  if (type === 'video-analysis') {
    const report = [...(session.messages || [])].reverse().find((m) => (m.role === 'assistant' || m.role === 'model') && m.text)?.text || '';
    lines.push(`【${copy.bodyTitle}】`);
    lines.push(report);
    return lines.join('\n');
  }

  lines.push(`【${copy.bodyTitle}】`);
  (session.messages || []).forEach((message) => {
    if (!message.text) return;
    const role = message.role === 'assistant' || message.role === 'model' ? copy.assistantName : '用户';
    lines.push('');
    lines.push(`${role}：`);
    lines.push(message.text);
  });

  if (session.extraData?.generatedScript) {
    lines.push('');
    lines.push('【正式讲稿】');
    lines.push(session.extraData.generatedScript);
  }

  return lines.join('\n');
}

export function HistoryPanel({ type, currentSessionId, onSelectSession, onNewSession }: HistoryPanelProps) {
  const { user } = useUserStore();
  const copy = moduleCopy(type);
  const [isOpen, setIsOpen] = useState(false);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && user) {
      loadHistory();
    }
  }, [isOpen, user, type]);

  const loadHistory = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const data = await getChatHistory(user.uid, type);
      setSessions(data);
    } catch (error: any) {
      toast.error(error?.message || '历史记录加载失败');
    } finally {
      setLoading(false);
    }
  };

  const exportSession = async (session: ChatSession) => {
    setExportingId(session.id);
    try {
      await navigator.clipboard.writeText(buildExportText(session, type));
      toast.success(copy.exportToast);
    } catch {
      toast.error('复制失败，请检查浏览器剪贴板权限');
    } finally {
      setExportingId(null);
    }
  };

  const removeSession = async (session: ChatSession) => {
    if (!window.confirm(`${copy.deleteTitle}\n${copy.deleteDesc}`)) return;
    setDeletingId(session.id);
    try {
      await deleteChatSession(type, session.id);
      setSessions((items) => items.filter((item) => item.id !== session.id));
      if (currentSessionId === session.id) onNewSession();
      toast.success('已删除');
    } catch (error: any) {
      toast.error(error?.message || '删除失败');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setIsOpen(true)} className="gap-2 rounded-full border-primary/20 bg-background/60 hover:bg-primary/10">
        <History className="w-4 h-4" />
        {copy.button}
      </Button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/35 dark:bg-black/60 backdrop-blur-sm" onClick={() => setIsOpen(false)}>
          <div className="w-full max-w-md bg-gradient-to-b from-card to-background border-l border-border h-full flex flex-col shadow-2xl animate-in slide-in-from-right-full" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-border/70 bg-card/80 backdrop-blur">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-bold text-xl flex items-center gap-2 text-foreground"><History className="w-5 h-5 text-primary" />{copy.title}</h3>
                  <p className="text-xs text-muted-foreground mt-1">共 {sessions.length} 条 · {copy.subtitle}</p>
                </div>
                <Button variant="ghost" size="sm" className="w-9 h-9 p-0 rounded-full" onClick={() => setIsOpen(false)}><X className="w-4 h-4" /></Button>
              </div>
              <div className="mt-4 flex gap-2">
                <Button className="flex-1 gap-2 rounded-full" onClick={() => { onNewSession(); setIsOpen(false); }}><PlusCircle className="w-4 h-4" /> {copy.newLabel}</Button>
                <Button variant="outline" size="sm" className="gap-2 rounded-full" onClick={loadHistory} disabled={loading}><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />刷新</Button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loading ? (
                <div className="text-center text-muted-foreground text-sm py-12">正在加载...</div>
              ) : sessions.length === 0 ? (
                <div className="text-center py-16 px-6 rounded-2xl border border-dashed border-primary/20 bg-primary/5">
                  <FileText className="w-10 h-10 mx-auto text-primary/70 mb-3" />
                  <div className="font-semibold text-foreground">{copy.emptyTitle}</div>
                  <div className="text-sm text-muted-foreground mt-2">{copy.emptyDesc}</div>
                </div>
              ) : sessions.map(session => {
                const active = currentSessionId === session.id;
                return (
                  <div key={session.id} className={`rounded-2xl border p-4 transition-colors ${active ? 'bg-primary/10 border-primary/40 shadow-sm' : 'bg-card/80 hover:bg-muted/40 border-border'}`}>
                    <button onClick={() => { onSelectSession(session); setIsOpen(false); }} className="w-full text-left">
                      <div className="flex items-start gap-3">
                        <div className={`mt-0.5 h-9 w-9 shrink-0 rounded-full flex items-center justify-center ${active ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary'}`}>
                          <MessageSquare className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="font-semibold text-sm truncate text-foreground">{session.title || '未命名记录'}</div>
                            {hasGeneratedOutput(session, type) ? <span className="shrink-0 rounded-full bg-primary/10 text-primary px-2 py-0.5 text-[11px] font-medium">{type === 'video-analysis' ? '报告' : '已生成'}</span> : null}
                          </div>
                          <div className="text-xs text-muted-foreground mt-1 line-clamp-2">{sessionSummary(session)}</div>
                          <div className="text-[11px] text-muted-foreground/80 mt-2 flex gap-2">
                            <span>{formatTime(session.updatedAt)}</span>
                            <span>·</span>
                            <span>{roundLabel(session, type)}</span>
                          </div>
                        </div>
                      </div>
                    </button>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <Button size="sm" className="rounded-full" onClick={() => { onSelectSession(session); setIsOpen(false); }}>打开</Button>
                      <Button size="sm" variant="outline" className="gap-1 rounded-full" disabled={exportingId === session.id} onClick={() => exportSession(session)}><Download className="w-3.5 h-3.5" />导出</Button>
                      <Button size="sm" variant="ghost" className="gap-1 rounded-full text-red-500 hover:text-red-600 hover:bg-red-500/10" disabled={deletingId === session.id} onClick={() => removeSession(session)}><Trash2 className="w-3.5 h-3.5" />删除</Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
