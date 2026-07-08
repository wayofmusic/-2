import { useState, useRef, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { getStoredToken } from '@/lib/api';

/**
 * WebSocket-based speech recognition using Xunfei backend
 * Replaces browser Web Speech API with server-side recognition
 * 
 * Handles interim (temporary) and final (confirmed) results:
 * - Backend sends cumulative text (full text so far)
 * - Frontend extracts delta (only new characters)
 * - When text is corrected, we detect and handle replacement
 */
export function useSpeechRecognition(onResult: (text: string, replace?: boolean) => void) {
  const [isRecording, setIsRecording] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const lastCumulativeTextRef = useRef<string>('');  // Track the last cumulative text from backend
  const lastDisplayedTextRef = useRef<string>('');   // Track what we've actually sent to input box

  const stopRecording = useCallback(() => {
    // Stop media recorder
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }

    // Stop media stream
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }

    // Send stop signal to backend before closing WebSocket
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'stop' }));
      } catch (e) {
        console.error('Failed to send stop signal:', e);
      }
      // Give it a moment to send, then close
      setTimeout(() => {
        if (wsRef.current) {
          wsRef.current.close();
        }
      }, 100);
    }

    // Reset text refs
    lastCumulativeTextRef.current = '';
    lastDisplayedTextRef.current = '';
    
    setIsRecording(false);
  }, []);

  const startRecording = useCallback(async () => {
    try {
      // Get microphone access
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true
        } 
      });
      mediaStreamRef.current = stream;

      // Get auth token
      const token = getStoredToken();
      if (!token) {
        toast.error('请先登录');
        stream.getTracks().forEach(track => track.stop());
        return;
      }

      // Connect to WebSocket
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/api/ws/speech-recognition`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log('Speech recognition WebSocket connected');
        // Send auth token
        ws.send(JSON.stringify({ token }));
        setIsRecording(true);
        toast.info('开始语音识别，请说话...', { id: 'speech-toast' });
        
        // Create audio processor AFTER WebSocket is open
        const audioContext = new AudioContext({ sampleRate: 16000 });
        const source = audioContext.createMediaStreamSource(stream);
        const processor = audioContext.createScriptProcessor(4096, 1, 1);

        source.connect(processor);
        processor.connect(audioContext.destination);

        let audioChunkCount = 0;
        processor.onaudioprocess = (e) => {
          if (ws.readyState === WebSocket.OPEN) {
            // Get PCM data
            const inputData = e.inputBuffer.getChannelData(0);
            
            // Convert Float32Array to Int16Array (PCM 16-bit)
            const pcmData = new Int16Array(inputData.length);
            for (let i = 0; i < inputData.length; i++) {
              const s = Math.max(-1, Math.min(1, inputData[i]));
              pcmData[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
            }

            // Send binary audio data
            audioChunkCount++;
            if (audioChunkCount % 10 === 0) {
              console.log(`[AUDIO] Sent ${audioChunkCount} audio chunks`);
            }
            ws.send(pcmData.buffer);
          } else {
            console.warn(`[AUDIO] WebSocket not open, state: ${ws.readyState}`);
          }
        };

        // Store processor for cleanup
        (ws as any)._processor = processor;
        (ws as any)._audioContext = audioContext;
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          console.log('[WS MESSAGE] Received from backend:', message.type, message.text?.substring(0, 30));
          
          if (message.type === 'interim' || message.type === 'final' || message.type === 'result') {
            // Backend sends CUMULATIVE text
            const cumulativeText = message.text || '';
            const lastDisplayed = lastDisplayedTextRef.current;
            
            // Strategy: find the longest common prefix, then send the remainder
            // This handles both incremental updates and corrections
            
            if (cumulativeText.length > lastDisplayed.length) {
              // Check if cumulative starts with what we've displayed (simple incremental case)
              if (cumulativeText.startsWith(lastDisplayed)) {
                // Simple case: just send the new part
                const deltaText = cumulativeText.slice(lastDisplayed.length);
                if (deltaText) {
                  console.log('[DELTA] Sending new text:', deltaText);
                  onResult(deltaText, false);
                  lastDisplayedTextRef.current = cumulativeText;
                }
              } else {
                // Text was corrected - find the longest common prefix
                let commonPrefixLength = 0;
                const minLength = Math.min(lastDisplayed.length, cumulativeText.length);
                for (let i = 0; i < minLength; i++) {
                  if (lastDisplayed[i] === cumulativeText[i]) {
                    commonPrefixLength = i + 1;
                  } else {
                    break;
                  }
                }
                
                // Send only the part after the common prefix
                const newPart = cumulativeText.slice(commonPrefixLength);
                if (newPart) {
                  console.log(`[CORRECTION] Common prefix: ${commonPrefixLength} chars, sending: ${newPart}`);
                  onResult(newPart, false);
                  lastDisplayedTextRef.current = cumulativeText;
                } else {
                  console.warn('[CORRECTION] No new text after common prefix');
                }
              }
            } else if (cumulativeText.length < lastDisplayed.length) {
              // Text got shorter - Xunfei replaced with shorter text
              console.warn('[SHORTER] Cumulative text is shorter than displayed, ignoring');
            }
            
            // Update the last cumulative text for reference
            lastCumulativeTextRef.current = cumulativeText;
            
          } else if (message.type === 'complete') {
            console.log('Speech recognition completed');
            toast.dismiss('speech-toast');
            stopRecording();
          } else if (message.type === 'error') {
            console.error('Speech recognition error:', message.message);
            toast.error(`语音识别错误: ${message.message}`, { id: 'speech-toast' });
            stopRecording();
          }
        } catch (e) {
          console.error('Failed to parse WebSocket message:', e);
        }
      };

      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        toast.error('语音识别连接失败', { id: 'speech-toast' });
        stopRecording();
      };

      ws.onclose = () => {
        console.log('WebSocket closed');
        stopRecording();
      };

    } catch (error: any) {
      console.error('Failed to start recording:', error);
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        toast.error('麦克风权限被拒绝，请在浏览器设置中允许麦克风访问');
      } else {
        toast.error('无法启动录音: ' + error.message);
      }
      stopRecording();
    }
  }, [onResult, stopRecording]);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopRecording();
    };
  }, [stopRecording]);

  return { isRecording, toggleRecording };
}
