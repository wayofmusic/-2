import { useState, useEffect } from "react";
import { History, X, PlusCircle, MessageSquare } from "lucide-react";
import { Button } from "./ui/Button";
import { getChatHistory, ChatSession } from "@/lib/history";
import { useUserStore } from "@/store/userStore";

interface HistoryPanelProps {
  type: string;
  currentSessionId: string | null;
  onSelectSession: (session: ChatSession) => void;
  onNewSession: () => void;
}

export function HistoryPanel({ type, currentSessionId, onSelectSession, onNewSession }: HistoryPanelProps) {
  const { user } = useUserStore();
  const [isOpen, setIsOpen] = useState(false);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen && user) {
      loadHistory();
    }
  }, [isOpen, user]);

  const loadHistory = async () => {
    if (!user) return;
    setLoading(true);
    const data = await getChatHistory(user.uid, type);
    setSessions(data);
    setLoading(false);
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setIsOpen(true)} className="gap-2">
        <History className="w-4 h-4" />
        历史记录
      </Button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-background/80 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-card border-l border-border h-full flex flex-col shadow-2xl animate-in slide-in-from-right-full">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <History className="w-5 h-5 text-primary" />历史会话
              </h3>
              <Button variant="ghost" size="sm" className="w-8 h-8 p-0" onClick={() => setIsOpen(false)}>
                <X className="w-4 h-4" />
              </Button>
            </div>
            
            <div className="p-4 border-b border-border">
               <Button className="w-full gap-2" onClick={() => { onNewSession(); setIsOpen(false); }}>
                 <PlusCircle className="w-4 h-4" /> 开启新对话
               </Button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {loading ? (
                <p className="text-center text-muted-foreground text-sm py-8">正在加载...</p>
              ) : sessions.length === 0 ? (
                <p className="text-center text-muted-foreground text-sm py-8">暂无历史记录</p>
              ) : (
                sessions.map(session => (
                  <button
                    key={session.id}
                    onClick={() => { onSelectSession(session); setIsOpen(false); }}
                    className={`w-full text-left p-4 rounded-xl border transition-colors flex flex-col gap-2 ${currentSessionId === session.id ? 'bg-primary/10 border-primary shadow-sm' : 'bg-background hover:bg-muted/50 border-border'}`}
                  >
                    <div className="flex items-start gap-3">
                       <MessageSquare className={`w-4 h-4 mt-1 ${currentSessionId === session.id ? 'text-primary' : 'text-muted-foreground'}`} />
                       <div className="flex-1 overflow-hidden">
                         <div className="font-medium text-sm truncate text-foreground">{session.title || "未命名对话"}</div>
                         <div className="text-xs text-muted-foreground mt-1">
                           {session.updatedAt?.seconds ? new Date(session.updatedAt.seconds * 1000).toLocaleString() : '最近'}
                         </div>
                       </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
