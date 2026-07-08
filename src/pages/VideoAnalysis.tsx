import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useUserStore } from "@/store/userStore";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { getGlobalAIConfig, getPromptConfig } from "@/lib/ai";
import { analyzeUploadedMedia, completeMediaUpload, fetchMe, initMediaUpload, videoAnalysis } from "@/lib/api";
import { toast } from "sonner";
import { Upload, Mic, Loader2, FileVideo, X } from "lucide-react";
import ReactMarkdown from 'react-markdown';
import { MEMBERSHIP_CONFIG } from "@/constants/membership";
import { HistoryPanel } from "@/components/HistoryPanel";
import { saveChatSession, ChatSession } from "@/lib/history";

async function uploadFileToSignedUrl(
  uploadUrl: string,
  file: File,
  requiredHeaders: Record<string, string>,
  onProgress: (progress: number) => void,
) {
  return new Promise<string | undefined>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    Object.entries(requiredHeaders).forEach(([key, value]) => xhr.setRequestHeader(key, value));
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.getResponseHeader('ETag') || undefined);
        return;
      }
      reject(new Error('上传到云存储失败，请稍后重试'));
    };
    xhr.onerror = () => reject(new Error('上传到云存储失败，请检查网络连接'));
    xhr.send(file);
  });
}

export default function VideoAnalysis() {
  const { t } = useTranslation();
  const { user, profile, setProfile, setUser } = useUserStore();
  const tokenCost = profile?.tier === 'vip' ? MEMBERSHIP_CONFIG.ANALYSIS_COST_VIP : MEMBERSHIP_CONFIG.ANALYSIS_COST_REGULAR;
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [directUploadEnabled, setDirectUploadEnabled] = useState(false);
  const [flowStatus, setFlowStatus] = useState<string>('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [analysisProgress, setAnalysisProgress] = useState(0);

  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const analysisTimerRef = useRef<number | null>(null);

  const stopAnalysisProgress = () => {
    if (analysisTimerRef.current !== null) {
      window.clearInterval(analysisTimerRef.current);
      analysisTimerRef.current = null;
    }
  };

  const startAnalysisProgress = () => {
    stopAnalysisProgress();
    const startedAt = Date.now();
    setAnalysisProgress(62);
    setFlowStatus('专家正在解析音视频内容...');
    analysisTimerRef.current = window.setInterval(() => {
      const elapsedSeconds = Math.floor((Date.now() - startedAt) / 1000);
      setAnalysisProgress((current) => {
        if (current >= 95) return current;
        const next = current + (current < 80 ? 2 : 1);
        return Math.min(95, next);
      });

      if (elapsedSeconds < 20) {
        setFlowStatus('专家正在解析音视频内容...');
      } else if (elapsedSeconds < 45) {
        setFlowStatus('正在提取表达亮点与改进空间...');
      } else if (elapsedSeconds < 90) {
        setFlowStatus('正在整理深度评测报告，请继续等待...');
      } else {
        setFlowStatus('报告仍在生成中，大文件可能需要 1-3 分钟...');
      }
    }, 2000);
  };

  useEffect(() => {
    let mounted = true;
    getGlobalAIConfig()
      .then((config) => {
        if (!mounted) return;
        setDirectUploadEnabled(Boolean(config.video_direct_upload_enabled));
      })
      .catch(() => {
        if (!mounted) return;
        setDirectUploadEnabled(false);
      });
    return () => {
      mounted = false;
      stopAnalysisProgress();
    };
  }, []);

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
    setFlowStatus('');
    setUploadProgress(0);
    setAnalysisProgress(0);
    stopAnalysisProgress();
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  const getButtonLabel = () => {
    if (!loading) return `开始进行深度分析 (-${tokenCost} 积分)`;
    if (flowStatus === 'uploading') return `上传中 ${uploadProgress}%`;
    if (flowStatus) return flowStatus;
    return '深度分析中...';
  };

  const handleSelectSession = (session: ChatSession) => {
    setSessionId(session.id);
    const modelMessage = [...(session.messages || [])].reverse().find((message) => message.role === 'model' || message.role === 'assistant');
    setReport(modelMessage?.text || null);
    setFlowStatus('');
    setUploadProgress(0);
    setAnalysisProgress(0);
    stopAnalysisProgress();
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    const main = document.querySelector('main');
    if (main) main.scrollTop = 0;
  };

  const handleNewSession = () => {
    setSessionId(null);
    setReport(null);
    setFlowStatus('');
    setUploadProgress(0);
    setAnalysisProgress(0);
    stopAnalysisProgress();
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleUploadAndAnalyze = async () => {
    if (!file) {
      toast.error('请先选择或上传需要分析的视频/音频文件。');
      return;
    }
    if (file.size > 200 * 1024 * 1024) {
      toast.error('抱歉，当前云端解析配额限制单次文件最大 200MB。');
      return;
    }
    if (!user || !profile) return;
    if (profile.points < tokenCost) {
      toast.error(t('not_enough_points'));
      return;
    }

    setLoading(true);
    setReport(null);
    setUploadProgress(0);
    setAnalysisProgress(5);
    setFlowStatus(directUploadEnabled ? '准备上传中...' : '正在上传并分析...');
    const toastId = toast.loading(directUploadEnabled ? '正在准备直传加速链路，请勿刷新页面...' : '正在将您的媒体文件传输至云端处理器，请勿刷新页面...');

    try {
      let dynamicPrompt = `你是一位世界级的高管演说教练与分析师。请仔细观看/聆听我提供的这段素材。基于你的专业知识，给出极具深度、客观且建设性的点评报告。

**要求**：
1. 用纯中文和标准的 Markdown 格式输出，排版专业优雅。
2. 给出【内容核心摘要】。
3. 指出【核心优势】和具体的【提升空间】。
4. 对于视频，请重点分析【肢体语言、微表情、台风】；对于音频请重点分析【语音、语调、停顿、情绪感染力】。
5. 在最后给出一个【百分制评分】。`;
      try {
        const promptConfig = await getPromptConfig();
        if (promptConfig.video_analysis_prompt) dynamicPrompt = promptConfig.video_analysis_prompt;
      } catch {
        console.warn('Could not fetch custom prompt, using default.');
      }

      let response: { text: string };
      if (directUploadEnabled) {
        setFlowStatus('正在创建上传通道...');
        setAnalysisProgress(10);
        const uploadInit = await initMediaUpload(file);
        setFlowStatus('uploading');
        setAnalysisProgress(18);
        const etag = await uploadFileToSignedUrl(uploadInit.upload_url, file, uploadInit.required_headers, (progress) => {
          setUploadProgress(progress);
          setAnalysisProgress(Math.min(58, 18 + Math.round(progress * 0.4)));
        });
        setFlowStatus('正在确认上传结果...');
        setAnalysisProgress(60);
        await completeMediaUpload(uploadInit.upload_id, etag);
        startAnalysisProgress();
        response = await analyzeUploadedMedia(uploadInit.upload_id, dynamicPrompt);
      } else {
        startAnalysisProgress();
        response = await videoAnalysis(dynamicPrompt, file);
      }

      stopAnalysisProgress();
      setAnalysisProgress(100);
      const updatedProfile = await fetchMe();
      setProfile(updatedProfile);
      setUser(updatedProfile);
      const finalReport = response.text || '未生成报告。';
      setReport(finalReport);
      if (user) {
        const titleBase = file.name.replace(/\.[^.]+$/, '') || '视频测评';
        const title = titleBase.length > 24 ? `${titleBase.slice(0, 24)}...` : titleBase;
        const id = await saveChatSession(user.uid, 'video-analysis', sessionId, title, [
          { role: 'model', text: finalReport },
        ], {
          sourceFileName: file.name,
          fileSize: file.size,
          mimeType: file.type,
        });
        if (id && id !== sessionId) setSessionId(id);
      }
      setFlowStatus('分析完成');
      toast.success('深度分析完成！', { id: toastId });
    } catch (e: any) {
      console.error(e);
      stopAnalysisProgress();
      setFlowStatus('分析失败');
      toast.error(`分析过程中发生错误: ${e.message || '未知错误'}`, { id: toastId });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-12">
       <div>
        <div className="flex items-start justify-between gap-4 mb-2">
          <div>
            <span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">演讲分析</span>
            <h2 className="text-[32px] font-sans font-semibold text-black dark:text-foreground mb-2">教练评测</h2>
          </div>
          <div className="shrink-0">
            <HistoryPanel
              type="video-analysis"
              currentSessionId={sessionId}
              onSelectSession={handleSelectSession}
              onNewSession={handleNewSession}
            />
          </div>
        </div>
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
                {loading && flowStatus === 'uploading' ? (
                  <p className="text-sm text-primary mt-2">上传进度：{uploadProgress}%</p>
                ) : null}
                {flowStatus && flowStatus !== 'uploading' ? (
                  <p className="text-sm text-primary mt-2">{flowStatus}</p>
                ) : null}
                {loading ? (
                  <div className="mt-4 w-[280px] max-w-[78vw] text-left">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-700 ease-out"
                        style={{ width: `${analysisProgress}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>上传校验</span>
                      <span>专家分析</span>
                      <span>生成报告</span>
                    </div>
                    <p className="mt-2 text-center text-xs text-muted-foreground">
                      当前进度约 {analysisProgress}% · 分析期间请勿刷新或关闭页面
                    </p>
                  </div>
                ) : null}
                {directUploadEnabled ? (
                  <p className="text-xs text-muted-foreground mt-2">已启用直传加速：大文件将先上传到对象存储，再发起分析。</p>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-8 pointer-events-none">
              <div className={`w-16 h-16 border rounded-none flex items-center justify-center mb-6 transition-colors ${dragActive ? 'border-primary bg-primary/10' : 'border-border'}`}>
                 <Upload className={`w-6 h-6 transition-colors ${dragActive ? 'text-primary' : 'text-muted-foreground'}`} />
              </div>
              <h3 className="text-lg font-sans font-semibold text-black dark:text-foreground mb-2">拖放文件或点击此处上传</h3>
              <p className="text-xs uppercase tracking-widest text-muted-foreground mb-2">支持 MP4, MOV, WAV, MP3</p>
              {directUploadEnabled ? <p className="text-xs text-primary">当前已开启直传加速上传</p> : null}
            </div>
          )}
        </CardContent>

        <div className="px-8 pb-8 flex justify-center">
          <Button onClick={(e) => { e.stopPropagation(); handleUploadAndAnalyze(); }} disabled={loading || !file} size="lg" className="min-w-[220px] text-sm">
            {loading ? <Loader2 className="w-4 h-4 mr-3 animate-spin" /> : <Mic className="w-4 h-4 mr-3" />}
            {getButtonLabel()}
          </Button>
        </div>
      </Card>

      {report && (
        <div className="hero-analysis flex flex-col h-full relative animate-in fade-in duration-700">
          <span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">最新评测报告 (多模态分析引擎)</span>
          <div className="bg-white dark:bg-card border border-black/8 dark:border-border shadow-sm p-8 md:p-10 mb-6 rounded-2xl text-black dark:text-foreground">
            <div className="flex justify-between items-center mb-8 pb-4 border-b border-black/8 dark:border-border">
              <div>
                <h2 className="font-sans text-2xl font-semibold text-black dark:text-foreground m-0">深度评估报告</h2>
                <small className="text-black dark:text-muted-foreground uppercase tracking-wider text-xs mt-2 block">刚刚 • 演说大师深度解析实时生成</small>
              </div>
            </div>

            <div className="analysis-report-prose prose prose-sm dark:prose-invert max-w-none mt-4 text-black dark:text-foreground/90">
              <ReactMarkdown>{report}</ReactMarkdown>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
