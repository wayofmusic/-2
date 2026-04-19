import { useState, useRef, useEffect, useCallback } from 'react';
import { toast } from 'sonner';

export function useSpeechRecognition(onResult: (text: string) => void) {
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<any>(null);

  const toggleRecording = useCallback(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error('非常抱歉，您的浏览器目前不支持语音识别功能。建议使用 Chrome 浏览器。');
      return;
    }

    if (isRecording) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      setIsRecording(false);
    } else {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = 'zh-CN';

      recognition.onstart = () => {
        setIsRecording(true);
        toast.info('开始语音识别，请说话...', { id: 'speech-toast' });
      };

      recognition.onresult = (event: any) => {
        const currentOption = event.results[event.results.length - 1];
        if (currentOption.isFinal) {
          const text = currentOption[0].transcript;
          onResult(text);
        }
      };

      recognition.onerror = (event: any) => {
        console.error('Speech recognition error', event.error);
        if (event.error !== 'no-speech') {
          toast.error(`语音输入错误: ${event.error}`, { id: 'speech-toast' });
        }
        setIsRecording(false);
      };

      recognition.onend = () => {
        setIsRecording(false);
        toast.dismiss('speech-toast');
      };

      recognition.start();
      recognitionRef.current = recognition;
    }
  }, [isRecording, onResult]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, []);

  return { isRecording, toggleRecording };
}
