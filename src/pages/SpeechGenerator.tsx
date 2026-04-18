import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useUserStore } from "@/store/userStore";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { auth, db } from "@/lib/firebase";
import { doc, updateDoc, getDoc } from "firebase/firestore";
import { toast } from "sonner";
import { Loader2, PenTool, ClipboardCopy } from "lucide-react";
import ReactMarkdown from 'react-markdown';
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const TOKEN_COST = 10;

export default function SpeechGenerator() {
  const { t } = useTranslation();
  const { user, profile } = useUserStore();
  const [loading, setLoading] = useState(false);
  const [generatedScript, setGeneratedScript] = useState<string | null>(null);

  const [topic, setTopic] = useState("");
  const [audience, setAudience] = useState("");
  const [objective, setObjective] = useState("");
  const [duration, setDuration] = useState("5 分钟");
  const [tone, setTone] = useState("专业鼓舞 (Professional & Inspiring)");
  const [customTone, setCustomTone] = useState("");

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    if (profile.points < TOKEN_COST) {
      toast.error(t('not_enough_points'));
      return;
    }

    setLoading(true);
    setGeneratedScript("");

    try {
      // Deduct points FIRST
      await updateDoc(doc(db, 'users', user.uid), {
        points: profile.points - TOKEN_COST
      });

      toast("AI正在为您专属定制演讲草稿中...");

      // Prepare Prompt
      const finalTone = tone === 'custom' ? customTone : tone;
      
      let promptTemplate = "请扮演一位世界级的高管演说撰稿人。帮我撰写一篇演讲稿。\n\n**主题**: {topic}\n**目标受众**: {audience}\n**演讲目标**: {objective}\n**预估时长**: {duration}\n**整体基调**: {finalTone}\n\n**要求**：\n1. 用纯中文输出，采用专业、优雅的排版（Markdown）。重点词句请使用 **加粗**。\n2. 包含一个抓人眼球的开场白（Hook）。\n3. 正文部分分成清晰的 3-4 个段落，每个段落带有一个核心小标题。\n4. 包含一个强有力的结尾，带有明确的 Call to Action (行动呼吁)。\n5. 在某些关键的长难句或情绪点，请用小括号给出（停顿指示或肢体语言建议）。";
      try {
        const promptDoc = await getDoc(doc(db, 'settings', 'prompts'));
        if (promptDoc.exists() && promptDoc.data().speechGenerator) {
            promptTemplate = promptDoc.data().speechGenerator;
        }
      } catch (err) {
         console.warn("Could not fetch custom speech prompt, using default.");
      }

      const prompt = promptTemplate
        .replace(/{topic}/g, topic)
        .replace(/{audience}/g, audience)
        .replace(/{objective}/g, objective)
        .replace(/{duration}/g, duration)
        .replace(/{finalTone}/g, finalTone);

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

      let contentBuffer = "";
      
      if (isCustom && apiConfig) {
          const response = await fetch(`${apiConfig.customBaseUrl.replace(/\/$/, '')}/chat/completions`, {
              method: 'POST',
              headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${apiConfig.customApiKey}`
              },
              body: JSON.stringify({
                  model: apiConfig.customModel || "gpt-4o",
                  messages: [{ role: 'user', content: prompt }],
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
      } else {
          // Native Gemini Stream Flow
          const stream = await ai.models.generateContentStream({
            model: "gemini-3.1-pro-preview",
            contents: prompt,
            config: {
              temperature: 0.8,
            }
          });
          
          for await (const chunk of stream) {
            if (chunk.text) {
              contentBuffer += chunk.text;
              setGeneratedScript(contentBuffer);
            }
          }
      }
      
    } catch (e) {
      console.error(e);
      toast.error("生成过程中发生错误，积分已扣除。");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (generatedScript) {
      navigator.clipboard.writeText(generatedScript);
      toast.success("讲稿已复制到剪贴板！");
    }
  }

  return (
    <div className="space-y-12">
       <div>
        <span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">智能创作</span>
        <h2 className="text-[32px] font-serif font-light mb-2">场景讲稿生成</h2>
        <p className="text-muted-foreground italic font-serif">定制您的专属演讲结构与内容。无论是商业演讲、团队动员还是产品发布，Gemini 都能为您提供灵感与框架。</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5">
          <Card>
            <CardHeader className="border-b border-border/20">
              <CardTitle className="flex items-center gap-2 text-sm"><PenTool className="w-4 h-4" /> 生成配置表</CardTitle>
            </CardHeader>
            <CardContent className="pt-6 border-b border-border/20">
              <form onSubmit={handleGenerate} className="space-y-6">
                <div>
                  <label className="text-xs uppercase tracking-[1px] text-muted-foreground mb-2 block">核心主题 (Topic)</label>
                  <input
                    required
                    value={topic}
                    onChange={e => setTopic(e.target.value)}
                    type="text"
                    placeholder="例如：2026年AI战略规划落地" 
                    className="flex h-12 w-full border border-border bg-transparent px-4 py-2 text-sm focus-visible:outline-none focus-visible:border-primary"
                  />
                </div>

                <div>
                  <label className="text-xs uppercase tracking-[1px] text-muted-foreground mb-2 block">目标受众 (Audience)</label>
                  <input
                    required
                    value={audience}
                    onChange={e => setAudience(e.target.value)}
                    type="text"
                    placeholder="例如：公司全员、投资人、核心管理层" 
                    className="flex h-12 w-full border border-border bg-transparent px-4 py-2 text-sm focus-visible:outline-none focus-visible:border-primary"
                  />
                </div>

                <div>
                  <label className="text-xs uppercase tracking-[1px] text-muted-foreground mb-2 block">演讲目标 (Objective)</label>
                  <input
                    required
                    value={objective}
                    onChange={e => setObjective(e.target.value)}
                    type="text"
                    placeholder="例如：说服董事会追加明年的AI产品研发预算" 
                    className="flex h-12 w-full border border-border bg-transparent px-4 py-2 text-sm focus-visible:outline-none focus-visible:border-primary"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs uppercase tracking-[1px] text-muted-foreground mb-2 block">预期时长</label>
                    <select
                      value={duration}
                      onChange={e => setDuration(e.target.value)}
                      className="flex h-12 w-full border border-border bg-background px-4 py-2 text-sm focus-visible:outline-none focus-visible:border-primary appearance-none"
                    >
                      <option>1 分钟 (自我介绍)</option>
                      <option>3 分钟 (电梯演讲)</option>
                      <option>5 分钟 (干脆利落)</option>
                      <option>8-10 分钟 (路演)</option>
                      <option>15 分钟 (TED 风格)</option>
                      <option>30 分钟 (大型发布)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs uppercase tracking-[1px] text-muted-foreground mb-2 block">整体基调</label>
                    <select
                      value={tone}
                      onChange={e => setTone(e.target.value)}
                      className="flex h-12 w-full border border-border bg-background px-4 py-2 text-sm focus-visible:outline-none focus-visible:border-primary appearance-none"
                    >
                      <option value="专业鼓舞 (Professional & Inspiring)">专业鼓舞 (Professional & Inspiring)</option>
                      <option value="亲切真诚 (Warm & Sincere)">亲切真诚 (Warm & Sincere)</option>
                      <option value="逻辑严密 (Logical & Analytical)">逻辑严密 (Logical & Analytical)</option>
                      <option value="幽默风趣 (Humorous & Engaging)">幽默风趣 (Humorous & Engaging)</option>
                      <option value="custom">✎ 自定义... (Custom)</option>
                    </select>
                    {tone === 'custom' && (
                      <input
                        required
                        value={customTone}
                        onChange={e => setCustomTone(e.target.value)}
                        type="text"
                        placeholder="例如：冷静克制、带点反思的忧患意识..."
                        className="flex h-12 w-full border border-border bg-transparent px-4 py-2 text-sm focus-visible:outline-none focus-visible:border-primary mt-3 animate-in fade-in slide-in-from-top-1"
                      />
                    )}
                  </div>
                </div>

                <Button type="submit" disabled={loading} size="lg" className="w-full text-sm mt-4">
                  {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <PenTool className="w-4 h-4 mr-2" />}
                  {loading ? "AI 执笔中..." : `开始生成 (-${TOKEN_COST} 积分)`}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-7">
          {!generatedScript && !loading && (
            <div className="h-full min-h-[400px] border border-dashed border-border flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
              <PenTool className="w-12 h-12 mb-4 opacity-20" />
              <p className="font-serif">在左侧填写配置并点击生成，<br/>您的专属高质量演讲底稿将展现于此。</p>
            </div>
          )}

          {loading && (
            <div className="h-full min-h-[400px] border border-border bg-card flex flex-col items-center justify-center p-8 text-center text-primary">
              <Loader2 className="w-8 h-8 mb-4 animate-spin" />
              <p className="text-sm tracking-widest uppercase animate-pulse">Gemini 3.1 正在为您字斟句酌</p>
            </div>
          )}

          {generatedScript && (
            <div className="bg-card border border-border p-8 relative animate-in fade-in duration-700 h-full">
              <button 
                onClick={handleCopy}
                className="absolute top-4 right-4 p-2 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors border border-transparent hover:border-border"
                title="复制讲稿"
              >
                <ClipboardCopy className="w-5 h-5" />
              </button>
              
              <div className="prose prose-sm dark:prose-invert max-w-none text-foreground pr-8">
                <ReactMarkdown>{generatedScript}</ReactMarkdown>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
