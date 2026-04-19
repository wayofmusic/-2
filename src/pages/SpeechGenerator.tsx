import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useUserStore } from "@/store/userStore";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { auth, db } from "@/lib/firebase";
import { doc, updateDoc, getDoc, increment } from "firebase/firestore";
import { getEffectiveAIConfig } from "@/lib/ai";
import { toast } from "sonner";
import { Loader2, PenTool, ClipboardCopy, MessageSquareText, Settings2, Send, Bot, User as UserIcon, Sparkles, Mic } from "lucide-react";
import ReactMarkdown from 'react-markdown';
import { GoogleGenAI } from "@google/genai";
import { useSpeechRecognition } from "@/lib/useSpeech";
import { HistoryPanel } from "@/components/HistoryPanel";
import { saveChatSession, ChatSession } from "@/lib/history";
import { KnowledgeItem, fetchKnowledgeBase, injectKnowledge } from "@/lib/knowledge";
import { MEMBERSHIP_CONFIG } from "@/constants/membership";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

interface Message {
  role: "user" | "model" | "assistant" | "system";
  text: string;
}

export default function SpeechGenerator() {
  const { t } = useTranslation();
  const { user, profile } = useUserStore();
  const tokenCost = profile?.tier === 'vip' ? MEMBERSHIP_CONFIG.CHAT_COST_VIP : MEMBERSHIP_CONFIG.CHAT_COST_REGULAR;
  const [loading, setLoading] = useState(false);
  const [finalLoading, setFinalLoading] = useState(false);
  const [generatedScript, setGeneratedScript] = useState<string | null>(null);

  // Chat Mode State
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', text: "您好 我是您的专属演说教练 你可以和我讲讲你在演说上有什么需求 ？比如你要讲的主题是什么？讲多久？听众是谁等等~\n\n不必紧张，我会陪着你理清思路的" }
  ]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");
  const { isRecording, toggleRecording } = useSpeechRecognition((text) => setChatInput((prev) => prev + text));
  const [chatRef, setChatRef] = useState<any>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const [knowledgeList, setKnowledgeList] = useState<KnowledgeItem[]>([]);
  const [interviewPrompt, setInterviewPrompt] = useState("您是一位世界级的顶尖演讲教练与撰稿人。您的任务是通过对话引导用户，挖掘他们演讲背后的深层背景、情感连接、核心痛点和受众特征。在对话中：\n1. 每次只提1-2个关键问题，不要一次性问太多。\n2. 展现专业性，对用户的回答给出正向反馈或深度追问。\n3. 当您认为已经收集到足够的信息（主题、受众、目标、核心故事、预期时长）时，请主动提议为您生成正式讲稿。");

  useEffect(() => {
    chatScrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Initializing Chat for Chat Mode
  useEffect(() => {
    const loadInterviewPrompt = async () => {
      try {
        const promptDoc = await getDoc(doc(db, 'settings', 'prompts'));
        if (promptDoc.exists() && promptDoc.data().speechInterview) {
          setInterviewPrompt(promptDoc.data().speechInterview);
        }
      } catch (e) {
        console.error("Failed to load interview prompt:", e);
      }
    };
    loadInterviewPrompt().then(() => {
      if (!chatRef) {
          initChatMode();
      }
    });
    fetchKnowledgeBase().then(setKnowledgeList);
  }, []);

  const initChatMode = async () => {
      try {
          const config = await getEffectiveAIConfig();
          const pDoc = await getDoc(doc(db, 'settings', 'prompts'));
          const sysInst = pDoc.exists() && pDoc.data().speechInterview ? pDoc.data().speechInterview : interviewPrompt;
          
          if (config.isNativeGemini) {
              setChatRef(ai.chats.create({
                  model: config.model,
                  config: { systemInstruction: sysInst }
              }));
          } else {
              setChatRef("custom");
          }
      } catch (e) {
          console.error(e);
      }
  };

  const handleNewSession = () => {
    setSessionId(null);
    setMessages([{ role: 'model', text: "您好 我是您的专属演说教练 你可以和我讲讲你在演说上有什么需求 ？比如你要讲的主题是什么？讲多久？听众是谁等等~\n\n不必紧张，我会陪着你理清思路的" }]);
    setGeneratedScript(null);
  };

  const handleSelectSession = (session: ChatSession) => {
    setSessionId(session.id);
    setMessages(session.messages || []);
    setGeneratedScript(session.extraData?.generatedScript || null);
    // Ensure the page scrolls to top when a history session is loaded
    const main = document.querySelector('main');
    if (main) main.scrollTop = 0;
  };

  const handleChatSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || loading || !chatRef) return;

    const userMsg = chatInput.trim();
    setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setChatInput("");
    setLoading(true);

    try {
        const config = await getEffectiveAIConfig();
        const pDoc = await getDoc(doc(db, 'settings', 'prompts'));
        const sysInst = pDoc.exists() && pDoc.data().speechInterview ? pDoc.data().speechInterview : interviewPrompt;
        
        let fullResponse = "";
        setMessages(prev => [...prev, { role: 'model', text: "" }]);

        const payloadMsg = injectKnowledge(userMsg, knowledgeList, 'speech');

        if (config.isNativeGemini) {
            const stream = await chatRef.sendMessageStream({ message: payloadMsg });
            for await (const chunk of stream) {
                if (chunk.text) {
                    fullResponse += chunk.text;
                    setMessages(prev => {
                        const newMsgs = [...prev];
                        newMsgs[newMsgs.length - 1].text = fullResponse;
                        return newMsgs;
                    });
                }
            }
        } else {
            // Custom API Flow
            const openAiMessages = [
                { role: 'system', content: sysInst },
                ...messages.map(m => ({
                    role: m.role === 'model' ? 'assistant' : 'user',
                    content: m.text
                })),
                { role: 'user', content: payloadMsg }
            ];

            const response = await fetch(`${config.baseUrl.replace(/\/$/, '')}/chat/completions`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${config.apiKey}`
                },
                body: JSON.stringify({
                    model: config.model,
                    messages: openAiMessages,
                    stream: true
                })
            });

            if (!response.body) throw new Error("No stream content");
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let done = false;
            let buffer = "";

            while (!done) {
                const { value, done: doneReading } = await reader.read();
                done = doneReading;
                if (value) {
                    buffer += decoder.decode(value, { stream: true });
                    const lines = buffer.split('\n');
                    buffer = lines.pop() || "";
                    for (const line of lines) {
                        if (line.trim().startsWith('data: ') && line.trim() !== 'data: [DONE]') {
                            try {
                                const parsed = JSON.parse(line.trim().substring(6));
                                const content = parsed.choices?.[0]?.delta?.content || "";
                                if (content) {
                                    fullResponse += content;
                                    setMessages(prev => {
                                        const newMsgs = [...prev];
                                        newMsgs[newMsgs.length - 1].text = fullResponse;
                                        return newMsgs;
                                    });
                                }
                            } catch (e) { }
                        }
                    }
                }
            }
        }
    } catch (e) {
        console.error(e);
        toast.error("对话引擎连接失败");
    } finally {
        setLoading(false);
        if (user) {
            setMessages(prev => {
                const title = prev.length > 2 ? prev[1].text.substring(0, 20) : userMsg.substring(0, 20);
                saveChatSession(user.uid, 'speech', sessionId, title || "新演说", prev, { generatedScript }).then(id => {
                   if (id && id !== sessionId) setSessionId(id);
                });
                return prev;
            });
        }
    }
  };

  const handleFinalGenerateFromChat = async () => {
    if (!user || !profile || loading) return;
    if (profile.points < tokenCost) {
      toast.error(t('not_enough_points'));
      return;
    }

    setLoading(true);
    setFinalLoading(true);
    setGeneratedScript("");

    try {
        await updateDoc(doc(db, 'users', user.uid), {
            points: profile.points - tokenCost,
            credits: increment(tokenCost)
        });
        toast("演说大师正在为您捕捉对话灵感...");

        const config = await getEffectiveAIConfig();
        const chatHistoryStr = messages.map(m => `${m.role === 'user' ? '用户' : '教练'}: ${m.text}`).join('\n');
        
        let promptTemplate = "请扮演一位世界级的高管演说撰稿人。基于以下这段【演说教练与用户的对话记录】，提炼核心信息，并撰写一篇高质量的演讲稿。\n\n**对话记录**：\n{chatHistory}\n\n**要求**：\n1. 用纯中文输出，采用专业、优雅的排版（Markdown）。重点词句请使用 **加粗**。\n2. 包含一个抓人眼球的开场白（Hook）。\n3. 正文部分分成清晰的 3-4 个段落，每个段落带有一个核心小标题。\n4. 包含一个强有力的结尾，带有明确的 Call to Action (行动呼吁)。\n5. 在某些关键的长难句或情绪点，请用小括号给出（停顿指示或肢体语言建议）。";
        
        try {
            const promptDoc = await getDoc(doc(db, 'settings', 'prompts'));
            if (promptDoc.exists() && promptDoc.data().speechGeneratorChat) {
                promptTemplate = promptDoc.data().speechGeneratorChat;
            } else if (promptDoc.exists() && promptDoc.data().speechGenerator) {
                // Fallback to basic prompt but adapt it for chat history context
                promptTemplate = "请扮演一位世界级的高管演说撰稿人。基于以下这段【对话记录】提炼信息：\n{chatHistory}\n\n" + promptDoc.data().speechGenerator;
            }
        } catch (e) { }

        const finalPrompt = promptTemplate.replace(/{chatHistory}/g, chatHistoryStr);
        let contentBuffer = "";

        if (!config.isNativeGemini) {
            const response = await fetch(`${config.baseUrl.replace(/\/$/, '')}/chat/completions`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${config.apiKey}`
                },
                body: JSON.stringify({
                    model: config.model,
                    messages: [{ role: 'user', content: finalPrompt }],
                    stream: true
                })
            });

            if (!response.body) throw new Error("No stream content");
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let done = false;
            let buffer = "";

            while (!done) {
                const { value, done: doneReading } = await reader.read();
                done = doneReading;
                if (value) {
                    buffer += decoder.decode(value, { stream: true });
                    const lines = buffer.split('\n');
                    buffer = lines.pop() || "";
                    for (const line of lines) {
                        if (line.trim().startsWith('data: ') && line.trim() !== 'data: [DONE]') {
                            try {
                                const parsed = JSON.parse(line.trim().substring(6));
                                const content = parsed.choices?.[0]?.delta?.content || "";
                                if (content) {
                                    contentBuffer += content;
                                    setGeneratedScript(contentBuffer);
                                }
                            } catch (e) { }
                        }
                    }
                }
            }
            if (user && sessionId) {
              const title = messages.length > 1 ? messages[1].text.substring(0, 20) : "新演说";
              await saveChatSession(user.uid, 'speech', sessionId, title, messages, { generatedScript: contentBuffer });
            }
        } else {
            const model = ai.getGenerativeModel({ model: config.model });
            const result = await model.generateContentStream(finalPrompt);
            for await (const chunk of result.stream) {
                const chunkText = chunk.text();
                if (chunkText) {
                    contentBuffer += chunkText;
                    setGeneratedScript(contentBuffer);
                }
            }
            if (user && sessionId) {
              const title = messages.length > 1 ? messages[1].text.substring(0, 20) : "新演说";
              await saveChatSession(user.uid, 'speech', sessionId, title, messages, { generatedScript: contentBuffer });
            }
        }
    } catch (e) {
        console.error(e);
        toast.error("生成失败");
    } finally {
        setLoading(false);
        setFinalLoading(false);
    }
  };

  const handleCopy = () => {
    if (generatedScript) {
      navigator.clipboard.writeText(generatedScript);
      toast.success("讲稿已复制到剪贴板！");
    }
  }

  return (
    <div className="space-y-8 pb-20">
       <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="w-full">
          <div className="flex items-center justify-between mb-4">
            <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-[2px] text-primary whitespace-nowrap">智能创作</span>
            <div className="md:hidden">
              <HistoryPanel 
                type="speech" 
                currentSessionId={sessionId} 
                onSelectSession={handleSelectSession} 
                onNewSession={handleNewSession} 
              />
            </div>
          </div>
          <h2 className="text-[28px] md:text-[36px] font-sans font-medium tracking-tight mb-3">演说讲稿生成</h2>
          <p className="text-foreground/70 text-sm md:text-base font-sans max-w-2xl leading-relaxed">
            定制您的专属演讲结构与内容。无论是商业演讲、团队动员还是产品发布，演说大师都能为您提供灵感与框架。
          </p>
        </div>
        <div className="hidden md:flex items-center gap-3">
          <HistoryPanel 
            type="speech" 
            currentSessionId={sessionId} 
            onSelectSession={handleSelectSession} 
            onNewSession={handleNewSession} 
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Chat */}
        <div className={`h-full transition-all duration-500 ${generatedScript || finalLoading ? 'lg:col-span-12 xl:col-span-5' : 'lg:col-span-12 xl:col-span-8 xl:col-start-3'}`}>
            <Card className="h-[700px] flex flex-col relative overflow-hidden shadow-xl shadow-black/5 border-border/50">
              <CardHeader className="border-b border-border/20 flex flex-row items-center justify-between bg-primary dark:bg-primary/20 backdrop-blur-sm text-white dark:text-primary">
                <CardTitle className="flex items-center gap-3 text-lg font-medium">
                  <div className="w-10 h-10 rounded-full bg-white/20 dark:bg-primary/10 flex items-center justify-center">
                    <Bot className="w-5 h-5 text-white dark:text-primary" />
                  </div>
                  演说大师深度访谈
                </CardTitle>
                <div className="flex gap-2">
                   {/* History or settings can go here */}
                </div>
              </CardHeader>
              <CardContent className="flex-1 overflow-y-auto p-6 space-y-6 bg-primary/5 dark:bg-muted/5">
                {messages.map((msg, i) => (
                  <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    {msg.role === 'model' && (
                      <div className="w-8 h-8 rounded-full bg-primary/20 flex flex-shrink-0 items-center justify-center mt-1">
                        <Bot className="w-4 h-4 text-primary" />
                      </div>
                    )}
                    <div className={`p-5 max-w-[85%] border shadow-sm ${msg.role === 'user' ? 'bg-background border-border text-foreground rounded-2xl rounded-tr-sm' : 'bg-white dark:bg-card border-border/50 text-foreground rounded-2xl rounded-tl-sm font-sans'}`}>
                        {msg.role === 'model' && <small className="text-[17px] tracking-wider text-primary font-bold block mb-3 opacity-90">大师演说教练</small>}
                        <div className="prose prose-base dark:prose-invert max-w-none text-[15px] prose-p:text-foreground/90 prose-headings:text-foreground prose-strong:text-foreground leading-relaxed">
                          <ReactMarkdown>{msg.text}</ReactMarkdown>
                        </div>
                    </div>
                    {msg.role === 'user' && (
                      <div className="w-8 h-8 rounded-full bg-muted flex flex-shrink-0 items-center justify-center mt-1">
                        <UserIcon className="w-4 h-4 text-muted-foreground" />
                      </div>
                    )}
                  </div>
                ))}
                <div ref={chatScrollRef} />
              </CardContent>
              <div className="p-6 border-t border-border/20 bg-background/50 backdrop-blur-md">
                <div className="flex justify-center mb-6">
                   <Button 
                    variant="default" 
                    size="lg" 
                    onClick={handleFinalGenerateFromChat}
                    disabled={loading || messages.length < 3}
                    className="text-base px-10 h-12 rounded-full shadow-lg shadow-primary/30 transition-all hover:scale-105 active:scale-95"
                   >
                     {finalLoading ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin mr-3" />
                          正在酝酿大作...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-5 h-5 mr-3" />
                          整理生成最终讲稿 (消耗 {tokenCost} 积分)
                        </>
                      )}
                   </Button>
                </div>
                
                <form onSubmit={handleChatSend} className="space-y-3">
                  <div className="relative">
                    <textarea
                      value={chatInput}
                      onChange={e => setChatInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          handleChatSend(e as any);
                        }
                      }}
                      placeholder={isRecording ? "正在聆听..." : "描述您的想法，按 Ctrl + Enter 发送..."}
                      className="w-full bg-background border border-border/60 px-5 py-4 text-base focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary rounded-xl min-h-[100px] resize-none pr-24 leading-relaxed shadow-inner"
                    />
                    <div className="absolute bottom-4 right-4 flex items-center gap-3">
                      <Button
                        type="button"
                        variant={isRecording ? "secondary" : "ghost"}
                        size="sm"
                        className={`w-10 h-10 p-0 rounded-full transition-all ${isRecording ? 'text-red-500 bg-red-50 scale-110 shadow-lg' : 'text-muted-foreground hover:bg-muted'}`}
                        onClick={toggleRecording}
                      >
                        <Mic className={`w-5 h-5 ${isRecording ? 'animate-pulse' : ''}`} />
                      </Button>
                      <Button 
                        type="submit" 
                        disabled={loading || !chatInput.trim()} 
                        size="sm" 
                        className="w-10 h-10 p-0 rounded-full shadow-md"
                      >
                        {loading && !finalLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                      </Button>
                    </div>
                  </div>
                  <div className="flex justify-between items-center px-2">
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <MessageSquareText className="w-3.5 h-3.5" />
                      支持多行输入 | Ctrl + Enter 发送
                    </p>
                  </div>
                </form>
              </div>
            </Card>
        </div>

        {/* Right Column: Result Display */}
        {(generatedScript !== null || finalLoading) && (
          <div className="lg:col-span-12 xl:col-span-7 h-full animate-in slide-in-from-right duration-500">
            {finalLoading && (
              <div className="h-full min-h-[500px] border border-border bg-card flex flex-col items-center justify-center p-8 text-center text-primary rounded-xl overflow-hidden relative shadow-2xl">
                <div className="absolute inset-0 bg-primary/5 animate-pulse" />
                <Loader2 className="w-12 h-12 mb-6 animate-spin relative z-10" />
                <p className="text-xl tracking-widest uppercase animate-pulse font-sans relative z-10 text-foreground font-medium">演说大师正在字斟句酌</p>
                <p className="text-sm text-foreground/60 mt-2 relative z-10">正为您构建独一无二的舞台蓝图...</p>
              </div>
            )}

            {generatedScript && !finalLoading && (
              <div className="bg-[#faf9f6] border border-[#e8e4db] p-8 md:p-12 relative animate-in fade-in zoom-in-95 duration-700 h-full rounded-2xl shadow-2xl shadow-black/5 flex flex-col">
                <div className="flex items-center justify-between mb-10 pb-6 border-b border-[#e8e4db]">
                  <div className="flex items-center gap-4">
                     <div className="w-12 h-12 bg-primary/10 flex items-center justify-center rounded-2xl rotate-3">
                        <Sparkles className="w-6 h-6 text-primary" />
                     </div>
                     <div>
                        <h3 className="text-2xl font-sans font-semibold leading-none tracking-tight text-slate-800">大师深度定制讲稿</h3>
                        <p className="text-sm text-slate-400 mt-2 italic font-serif">Speech Master Engine · Premium Edition</p>
                     </div>
                  </div>
                  <button 
                    onClick={handleCopy}
                    className="p-4 text-muted-foreground hover:text-primary hover:bg-white transition-all rounded-2xl border border-border/50 shadow-sm bg-background/50"
                    title="复制全篇讲稿"
                  >
                    <ClipboardCopy className="w-6 h-6" />
                  </button>
                </div>
                
                <div className="prose prose-slate max-w-none text-slate-700 leading-relaxed font-sans pr-6 custom-scrollbar overflow-y-auto max-h-[800px] flex-1 
                  prose-headings:text-slate-900 prose-headings:font-bold prose-headings:tracking-tight
                  prose-strong:text-[#a37d2c] prose-strong:font-extrabold
                  prose-p:leading-relaxed prose-li:text-slate-600">
                  <ReactMarkdown>{generatedScript}</ReactMarkdown>
                </div>
                
                <div className="mt-12 pt-6 border-t border-[#e8e4db] flex justify-between items-center opacity-40 grayscale pointer-events-none select-none">
                  <div className="text-[10px] uppercase tracking-[4px] font-bold">Confidential Manuscript</div>
                  <div className="w-24 h-8 border border-slate-900 overflow-hidden flex items-center justify-center text-[8px] font-serif rotate-2">MASTER SEAL</div>
                </div>

                <div className="mt-10 pt-8 border-t border-border/50 flex flex-col md:flex-row gap-6 items-center justify-between">
                   <p className="text-xs text-muted-foreground uppercase tracking-widest leading-relaxed max-w-md">本内容由演说大师生成。大师建议：请根据实际场景微调您的演说语气与情感起伏。</p>
                   <Button variant="outline" size="sm" className="rounded-full px-6" onClick={() => setGeneratedScript(null)}>重新开始</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
