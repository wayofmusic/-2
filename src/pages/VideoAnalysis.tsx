import { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useUserStore } from "@/store/userStore";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { auth, db, handleFirestoreError, OperationType } from "@/lib/firebase";
import { doc, updateDoc, getDoc, increment } from "firebase/firestore";
import { toast } from "sonner";
import { Upload, Mic, Loader2, FileVideo, X } from "lucide-react";
import ReactMarkdown from 'react-markdown';
import { GoogleGenAI } from "@google/genai";
import { MEMBERSHIP_CONFIG } from "@/constants/membership";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export default function VideoAnalysis() {
  const { t } = useTranslation();
  const { user, profile } = useUserStore();
  const tokenCost = profile?.tier === 'vip' ? MEMBERSHIP_CONFIG.ANALYSIS_COST_VIP : MEMBERSHIP_CONFIG.ANALYSIS_COST_REGULAR;
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrag = function(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = function(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = function(e: React.ChangeEvent<HTMLInputElement>) {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const clearFile = (e: React.MouseEvent) => {
    e.stopPropagation();
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  const handleUploadAndAnalyze = async () => {
    if (!file) {
      toast.error("请先选择或上传需要分析的视频/音频文件。");
      return;
    }
    
    // Limit file size to roughly 200MB (For beta preview limit)
    if (file.size > 200 * 1024 * 1024) {
      toast.error("抱歉，当前云端解析配额限制单次文件最大 200MB。");
      return;
    }

    if (!user || !profile) return;
    if (profile.points < tokenCost) {
      toast.error(t('not_enough_points'));
      return;
    }

    setLoading(true);
    setReport(null);

    const toastId = toast.loading("正在将您的媒体文件传输至云端处理器，请勿刷新页面...");

    try {
      // Deduct points FIRST
      await updateDoc(doc(db, 'users', user.uid), {
        points: profile.points - tokenCost,
        credits: increment(tokenCost)
      });

      // Upload to Gemini files API using standard Blob functionality
      const uploadResult = await ai.files.upload({
        file: file,
      });

      toast.loading("大模型正在进行素材拆帧与特征转换...", { id: toastId });

      // Poll until state is ACTIVE
      let fileInfo = await ai.files.get({ name: uploadResult.name });
      while (fileInfo.state === "PROCESSING") {
        // Delay to prevent spamming the API
        await new Promise((resolve) => setTimeout(resolve, 5000));
        fileInfo = await ai.files.get({ name: uploadResult.name });
      }

      if (fileInfo.state === "FAILED") {
        throw new Error("云端视频处理器渲染失败，请检查您的格式是否合规。");
      }

      toast.loading("特征预处理完毕，Gemini 3.1 Pro 正在开启全面深度分析...", { id: toastId });

      // Fetch dynamic prompt from settings
      let dynamicPrompt = `你是一位世界级的高管演说教练与分析师。请仔细观看/聆听我提供的这段素材。基于你的专业知识，给出极具深度、客观且建设性的点评报告。\n\n**要求**：\n1. 用纯中文和标准的 Markdown 格式输出，排版专业优雅。\n2. 给出【内容核心摘要】。\n3. 指出【核心优势】和具体的【提升空间】（若条件允许可以指出对应大致的阶段或表现）。\n4. 对于视频，请重点分析【肢体语言、微表情、台风】；对于音频请重点分析【语音、语调、停顿、情绪感染力】。\n5. 在最后给出一个【百分制评分】。`;
      try {
        const promptDoc = await getDoc(doc(db, 'settings', 'prompts'));
        if (promptDoc.exists() && promptDoc.data().videoAnalysis) {
            dynamicPrompt = promptDoc.data().videoAnalysis;
        }
      } catch (err) {
         console.warn("Could not fetch custom prompt, using default.");
      }

      // Real analysis call
      const response = await ai.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: [
          dynamicPrompt, 
          { fileData: { fileUri: fileInfo.uri, mimeType: fileInfo.mimeType } }
        ],
        config: {
          temperature: 0.4,
        }
      });
      
      const text = response.text || "未生成报告。";
      setReport(text);
      toast.success("深度分析完成！", { id: toastId });
      
    } catch (e: any) {
      console.error(e);
      toast.error(`分析过程中发生错误: ${e.message || '未知错误'}`, { id: toastId });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-12">
       <div>
        <span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">演讲分析</span>
        <h2 className="text-[32px] font-sans font-light mb-2">教练评测</h2>
        <p className="text-foreground/80 font-sans">上传您的演讲视频或音频。演说大师将深度分析您的表现并提供可操作的反馈。</p>
      </div>

      <Card>
        <CardContent 
          className={`pt-0 flex flex-col items-center justify-center min-h-[300px] border border-dashed m-8 transition-colors cursor-pointer relative overflow-hidden ${dragActive ? 'bg-primary/5 border-primary' : 'bg-background border-border'}`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          <input type="file" ref={fileInputRef} className="hidden" accept="video/mp4,video/quicktime,audio/mpeg,audio/wav" onChange={handleChange} />
          
          {file ? (
            <div className="flex flex-col items-center justify-center space-y-4 py-8">
              <div className="w-16 h-16 border border-primary flex items-center justify-center text-primary bg-primary/10 rounded-none relative">
                <FileVideo className="w-8 h-8" />
                <button onClick={clearFile} className="absolute -top-3 -right-3 bg-background border border-border rounded-full p-1 hover:text-destructive z-10 transition-colors">
                  <X className="w-3 h-3" />
                </button>
              </div>
              <div className="text-center pointer-events-none">
                <h3 className="font-sans text-lg text-foreground truncate max-w-[280px]" title={file.name}>{file.name}</h3>
                <p className="text-sm font-mono text-muted-foreground">{(file.size / (1024 * 1024)).toFixed(2)} MB</p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-8 pointer-events-none">
              <div className={`w-16 h-16 border rounded-none flex items-center justify-center mb-6 transition-colors ${dragActive ? 'border-primary bg-primary/10' : 'border-border'}`}>
                 <Upload className={`w-6 h-6 transition-colors ${dragActive ? 'text-primary' : 'text-muted-foreground'}`} />
              </div>
              <h3 className="text-lg font-sans mb-2">拖放文件或点击此处上传</h3>
              <p className="text-xs uppercase tracking-widest text-muted-foreground mb-2">支持 MP4, MOV, WAV, MP3</p>
            </div>
          )}
        </CardContent>
        
        <div className="px-8 pb-8 flex justify-center">
          <Button onClick={(e) => { e.stopPropagation(); handleUploadAndAnalyze(); }} disabled={loading || !file} size="lg" className="min-w-[200px] text-sm">
            {loading ? <Loader2 className="w-4 h-4 mr-3 animate-spin" /> : <Mic className="w-4 h-4 mr-3" />}
            {loading ? "深度分析中..." : `开始进行深度分析 (-${tokenCost} 积分)`}
          </Button>
        </div>
      </Card>

      {report && (
        <div className="hero-analysis flex flex-col h-full relative animate-in fade-in duration-700">
          <span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">最新评测报告 (Gemini 3.1 Pro)</span>
          <div className="bg-card border border-border p-8 mb-6">
            <div className="flex justify-between items-center mb-8 pb-4 border-b border-border">
              <div>
                <h2 className="font-sans text-2xl font-light text-foreground m-0">深度评估报告</h2>
                <small className="text-muted-foreground uppercase tracking-wider text-xs mt-2 block">刚刚 • 演说大师深度解析实时生成</small>
              </div>
            </div>
            
            <div className="prose prose-sm dark:prose-invert max-w-none text-foreground/90 leading-relaxed font-sans mt-4">
              <ReactMarkdown>{report}</ReactMarkdown>
            </div>
          </div>
          
          <div className="bg-primary/5 border border-dashed border-primary p-6 mt-6">
            <span className="text-xs uppercase tracking-[2px] block mb-4">Token 解析分析</span>
            <div className="text-sm font-mono text-primary leading-relaxed">
              处理模式：多模态真机解析 (Multimodal Analysis)<br/>
              模型成本基准：¥ 1.00 (Gemini 3.1 Tier1)<br/>
              用户账户扣除：{tokenCost} 积分<br/>
              运行状态：平台已确认
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
