import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { GoogleGenAI } from "@google/genai";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Send, Bot, User as UserIcon } from "lucide-react";
import ReactMarkdown from 'react-markdown';
import { getDoc, doc } from "firebase/firestore";
import { db } from "@/lib/firebase";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

interface Message {
  role: "user" | "model" | "assistant" | "system";
  text: string;
}

export default function Psychology() {
  const { t } = useTranslation();
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', text: "您好！我是您的 AI 心理教练。对公开演讲感到紧张或恐惧是完全正常的。您对即将到来的演讲感觉如何？" }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  
  const [systemInstruction, setSystemInstruction] = useState("您是一位极具同理心、专业的心理咨询教练，专注于帮助用户克服舞台恐惧（人群恐惧症）并建立公众演讲的自信。在对话中要运用如认知行为疗法（CBT）和积极强化等 NLP 心理学方法。保持回答简洁、实用且充满同理心。请始终使用纯中文与用户互动，对重点词可以 **加粗** 处理。");
  const [chatRef, setChatRef] = useState<any>(null);

  // Setup Prompt and Config
  useEffect(() => {
    async function initSettings() {
      try {
        const promptDoc = await getDoc(doc(db, 'settings', 'prompts'));
        if (promptDoc.exists() && promptDoc.data().psychology) {
           const sysInst = promptDoc.data().psychology;
           setSystemInstruction(sysInst);
           setChatRef(ai.chats.create({
              model: "gemini-3.1-pro-preview",
              config: { systemInstruction: sysInst }
           }));
        } else {
           setChatRef(ai.chats.create({
              model: "gemini-3.1-pro-preview",
              config: { systemInstruction }
           }));
        }
      } catch (err) {
        setChatRef(ai.chats.create({
            model: "gemini-3.1-pro-preview",
            config: { systemInstruction }
        }));
      }
    }
    initSettings();
  }, []);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading || !chatRef) return;

    const userMsg = input.trim();
    setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setInput("");
    setLoading(true);

    try {
      // Check if custom API is configured
      let isCustom = false;
      let apiConfig: any = null;
      try {
          const apiDoc = await getDoc(doc(db, 'settings', 'apiConfig'));
          if (apiDoc.exists() && apiDoc.data().apiType === 'custom') {
              isCustom = true;
              apiConfig = apiDoc.data();
          }
      } catch (e) { }

      let fullResponseString = "";
      
      if (isCustom && apiConfig) {
          // Add a temporary empty message for streaming
          setMessages(prev => [...prev, { role: 'model', text: "" }]);
          
          // OpenAI Compatible Flow
          const openAiMessages = [
              { role: 'system', content: systemInstruction },
              ...messages.map(m => ({
                  role: m.role === 'model' ? 'assistant' : 'user',
                  content: m.text
              })),
              { role: 'user', content: userMsg }
          ];

          const response = await fetch(`${apiConfig.customBaseUrl.replace(/\/$/, '')}/chat/completions`, {
              method: 'POST',
              headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${apiConfig.customApiKey}`
              },
              body: JSON.stringify({
                  model: apiConfig.customModel || "gpt-4o",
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
                  buffer = lines.pop() || ""; // Keep the last partial line in the buffer
                  for (const line of lines) {
                      if (line.trim().startsWith('data: ') && line.trim() !== 'data: [DONE]') {
                          try {
                              const parsed = JSON.parse(line.trim().substring(6));
                              const content = parsed.choices?.[0]?.delta?.content || "";
                              if (content) {
                                  fullResponseString += content;
                                  setMessages(prev => {
                                      const newMsgs = [...prev];
                                      newMsgs[newMsgs.length - 1].text = fullResponseString;
                                      return newMsgs;
                                  });
                              }
                          } catch (e) {
                              // Ignore parse errors on partial stream lines
                          }
                      }
                  }
              }
          }
      } else {
          // Native Gemini Stream Flow
          setMessages(prev => [...prev, { role: 'model', text: "" }]);
          const stream = await chatRef.sendMessageStream({ message: userMsg });
          
          for await (const chunk of stream) {
              if (chunk.text) {
                  fullResponseString += chunk.text;
                  setMessages(prev => {
                      const newMsgs = [...prev];
                      newMsgs[newMsgs.length - 1].text = fullResponseString;
                      return newMsgs;
                  });
              }
          }
      }
    } catch (err) {
      console.error(err);
      setMessages(prev => {
         const newMsgs = [...prev];
         if (newMsgs[newMsgs.length - 1].text === "") {
             newMsgs[newMsgs.length - 1].text = "连接发生了一点小问题，请检查您的网络或 API 配置后稍后再试。";
         } else {
             newMsgs.push({ role: 'model', text: "连接发生了一点小问题，请检查您的网络或 API 配置后稍后再试。" });
         }
         return newMsgs;
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)]">
      <div>
        <span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">自信实验室</span>
        <h2 className="text-[32px] font-serif font-light mb-4">心理疏导</h2>
      </div>
      
      <div className="flex-1 flex flex-col overflow-hidden bg-card border border-border">
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {messages.map((msg, i) => (
            <div key={i} className={`flex gap-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              
              <div className={`px-6 py-5 max-w-[80%] ${msg.role === 'user' ? 'bg-primary/10 border border-primary text-foreground' : 'bg-muted border-l-4 border-primary text-foreground'}`}>
                {msg.role === 'model' && (
                  <small className="text-primary uppercase text-xs tracking-[2px] block mb-3">心理咨询模式：开启</small>
                )}
                <div className={`prose prose-sm dark:prose-invert italic font-serif ${msg.role === 'model' ? 'text-lg' : 'text-base'}`}>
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
            <Input 
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="输入您的情绪或困惑..."
              disabled={loading || !chatRef}
              className="flex-1 text-base"
            />
            <Button type="submit" disabled={loading || !input.trim() || !chatRef} className="w-12 h-12 flex items-center justify-center p-0">
              <Send className="w-4 h-4 ml-1" />
            </Button>
          </form>
        </div>
      </div>
    </div>
  )
}
