import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Send, Bot, User as UserIcon, Mic } from "lucide-react";
import ReactMarkdown from 'react-markdown';
import { getPromptConfig } from "@/lib/ai";
import { useSpeechRecognition } from "@/lib/useSpeech";
import { HistoryPanel } from "@/components/HistoryPanel";
import { saveChatSession, ChatSession } from "@/lib/history";
import { KnowledgeItem, fetchKnowledgeBase, injectKnowledge } from "@/lib/knowledge";
import { useUserStore } from "@/store/userStore";
import { MEMBERSHIP_CONFIG } from "@/constants/membership";
import { toast } from "sonner";
import { consumePoints, psychologyChat } from "@/lib/api";

interface Message {
  role: "user" | "model" | "assistant" | "system";
  text: string;
}

export default function Psychology() {
  const { user, profile, setProfile, setUser } = useUserStore();
  const { t } = useTranslation();
  const tokenCost = profile?.tier === 'vip' ? MEMBERSHIP_CONFIG.CHAT_COST_VIP : MEMBERSHIP_CONFIG.CHAT_COST_REGULAR;
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', text: "您好！我是您的专属心理教练。对公开演讲感到紧张或恐惧是完全正常的。您对即将到来的演讲感觉如何？" }
  ]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const { isRecording, toggleRecording } = useSpeechRecognition((text) => setInput((prev) => prev + text));
  const [loading, setLoading] = useState(false);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const [knowledgeList, setKnowledgeList] = useState<KnowledgeItem[]>([]);
  
  const [systemInstruction, setSystemInstruction] = useState("您是一位极具同理心、专业的心理咨询教练，专注于帮助用户克服舞台恐惧（人群恐惧症）并建立公众演讲的自信。在对话中要运用如认知行为疗法（CBT）和积极强化等 NLP 心理学方法。保持回答简洁、实用且充满同理心。请始终使用纯中文与用户互动，对重点词可以 **加粗** 处理。");

  useEffect(() => {
    async function initSettings() {
      try {
        const promptConfig = await getPromptConfig();
        const currentSysInst = promptConfig.psychology_prompt || systemInstruction;
        if (promptConfig.psychology_prompt) {
          setSystemInstruction(currentSysInst);
        }
      } catch (err) {
        console.error(err);
      }
    }
    initSettings();
    fetchKnowledgeBase().then(setKnowledgeList);
  }, []);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading || !user || !profile) return;

    if (profile.points < tokenCost) {
      toast.error(t('not_enough_points'));
      return;
    }

    const userMsg = input.trim();
    const nextMessages = [...messages, { role: 'user' as const, text: userMsg }];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    try {
      const updatedProfile = await consumePoints(tokenCost, tokenCost);
      setProfile(updatedProfile);
      setUser(updatedProfile);
      const payloadMsg = injectKnowledge(userMsg, knowledgeList, 'psychology');
      const response = await psychologyChat(
        systemInstruction,
        messages.map((m) => ({ role: m.role === 'model' ? 'assistant' : m.role, content: m.text })),
        payloadMsg,
      );
      const finalMessages = [...nextMessages, { role: 'model' as const, text: response.text }];
      setMessages(finalMessages);
      const title = finalMessages.length > 2 ? finalMessages[1].text.substring(0, 20) : userMsg.substring(0, 20);
      const id = await saveChatSession(user.uid, 'psychology', sessionId, title || '心理疏导', finalMessages);
      if (id && id !== sessionId) setSessionId(id);
    } catch (err) {
      console.error(err);
      setMessages(prev => [...prev, { role: 'model', text: '连接发生了一点小问题，请检查您的网络或 API 配置后稍后再试。' }]);
    } finally {
      setLoading(false);
    }
  };

  const handleNewSession = () => {
    setSessionId(null);
    setMessages([{ role: 'model', text: "您好！我是您的专属心理教练。对公开演讲感到紧张或恐惧是完全正常的。您对即将到来的演讲感觉如何？" }]);
  };

  const handleSelectSession = (session: ChatSession) => {
    setSessionId(session.id);
    setMessages(session.messages || []);
    // Ensure the page scrolls to top when a history session is loaded
    const main = document.querySelector('main');
    if (main) main.scrollTop = 0;
  };

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)]">
      <div className="flex flex-col md:flex-row md:items-end justify-between items-start mb-4">
        <div className="w-full">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold uppercase tracking-[2px] text-primary whitespace-nowrap">自信实验室</span>
            <div className="md:hidden">
              <HistoryPanel 
                type="psychology" 
                currentSessionId={sessionId} 
                onSelectSession={handleSelectSession} 
                onNewSession={handleNewSession} 
              />
            </div>
          </div>
          <h2 className="text-[28px] md:text-[32px] font-sans font-light m-0">心理疏导</h2>
        </div>
        <div className="hidden md:flex items-center gap-3">
          <HistoryPanel 
             type="psychology" 
             currentSessionId={sessionId} 
             onSelectSession={handleSelectSession} 
             onNewSession={handleNewSession} 
           />
        </div>
      </div>
      
      <div className="flex-1 flex flex-col overflow-hidden bg-card border border-border">
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {messages.map((msg, i) => (
            <div key={i} className={`flex gap-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              
              <div className={`px-6 py-5 max-w-[80%] ${msg.role === 'user' ? 'bg-primary/10 border border-primary text-foreground' : 'bg-muted border-l-4 border-primary text-foreground'}`}>
                {msg.role === 'model' && (
                  <small className="text-primary uppercase text-xs tracking-[2px] font-bold block mb-3">专属心理教练</small>
                )}
                <div className={`prose prose-sm dark:prose-invert font-sans prose-p:text-foreground/90 prose-headings:text-foreground prose-strong:text-foreground ${msg.role === 'model' ? 'text-lg text-foreground/90' : 'text-base text-foreground'}`}>
                  <ReactMarkdown>{msg.text}</ReactMarkdown>
                </div>
              </div>

            </div>
          ))}
          {loading && messages[messages.length - 1]?.role !== 'model' && (
             <div className="flex gap-4 justify-start opacity-70">
               <div className="px-6 py-5 max-w-[80%] bg-muted border-l-4 border-primary text-foreground flex items-center gap-2">
                 <div className="w-1.5 h-1.5 bg-primary animate-bounce" />
                 <div className="w-1.5 h-1.5 bg-primary animate-bounce delay-150" />
                 <div className="w-1.5 h-1.5 bg-primary animate-bounce delay-300" />
               </div>
             </div>
          )}
          <div ref={endOfMessagesRef} />
        </div>
        
        <div className="p-4 border-t border-border bg-background">
          <form onSubmit={handleSend} className="flex gap-3">
            <div className="relative flex-1">
              <Input 
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder={isRecording ? "正在聆听..." : "输入您的情绪或困惑，或点击麦克风..."}
                disabled={loading}
                className="w-full text-base pr-12 h-12"
              />
              <Button
                type="button"
                variant={isRecording ? "secondary" : "ghost"}
                size="sm"
                onClick={toggleRecording}
                className={`absolute right-2 top-2 w-8 h-8 p-0 rounded-full transition-colors ${isRecording ? 'text-red-500 bg-red-50 hover:bg-red-100' : 'text-muted-foreground hover:text-foreground'}`}
              >
                <Mic className={`w-4 h-4 ${isRecording ? 'animate-pulse' : ''}`} />
              </Button>
            </div>
            <Button type="submit" disabled={loading || !input.trim()} className="w-12 h-12 flex items-center justify-center p-0 text-primary-foreground">
              <Send className="w-4 h-4 ml-1" />
            </Button>
          </form>
        </div>
      </div>
    </div>
  )
}
