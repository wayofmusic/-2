"""
Xunfei (讯飞) Real-time Speech Recognition Service
WebSocket-based streaming speech-to-text
"""
import base64
import hashlib
import hmac
import json
import logging
import time
from datetime import datetime
from typing import AsyncIterator
from urllib.parse import urlencode
from wsgiref.handlers import format_date_time

import websockets

from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()


class XunfeiSpeechRecognizer:
    """Xunfei real-time speech recognition client"""
    
    WS_URL = "wss://iat-api.xfyun.cn/v2/iat"
    
    def __init__(self, appid: str, api_secret: str, api_key: str):
        self.appid = appid
        self.api_secret = api_secret
        self.api_key = api_key
    
    def _generate_auth_url(self) -> str:
        """Generate authenticated WebSocket URL"""
        # RFC1123 format timestamp
        now = datetime.now()
        date = format_date_time(time.mktime(now.timetuple()))
        
        # Build signature string
        signature_origin = f"host: iat-api.xfyun.cn\ndate: {date}\nGET /v2/iat HTTP/1.1"
        
        # HMAC-SHA256 signature
        signature_sha = hmac.new(
            self.api_secret.encode('utf-8'),
            signature_origin.encode('utf-8'),
            digestmod=hashlib.sha256
        ).digest()
        signature_sha_base64 = base64.b64encode(signature_sha).decode('utf-8')
        
        # Build authorization header
        authorization_origin = (
            f'api_key="{self.api_key}", '
            f'algorithm="hmac-sha256", '
            f'headers="host date request-line", '
            f'signature="{signature_sha_base64}"'
        )
        authorization = base64.b64encode(authorization_origin.encode('utf-8')).decode('utf-8')
        
        # Build final URL with query params
        params = {
            "authorization": authorization,
            "date": date,
            "host": "iat-api.xfyun.cn"
        }
        
        return f"{self.WS_URL}?{urlencode(params)}"
    
    async def recognize_stream(self, audio_chunks: AsyncIterator[bytes]) -> AsyncIterator[str]:
        """
        Stream audio to Xunfei and yield recognition results
        
        Args:
            audio_chunks: Async iterator of audio bytes (PCM 16kHz 16bit mono)
        
        Yields:
            Recognized text segments
        """
        url = self._generate_auth_url()
        
        try:
            async with websockets.connect(url) as ws:
                # Send initial handshake
                handshake = {
                    "common": {"app_id": self.appid},
                    "business": {
                        "language": "zh_cn",
                        "domain": "iat",
                        "accent": "mandarin",
                        "vad_eos": 10000,  # Voice activity detection end-of-speech timeout (ms) - increased to 10s
                        "dwa": "wpgs"  # Enable punctuation
                    },
                    "data": {
                        "status": 0,  # First frame
                        "format": "audio/L16;rate=16000",
                        "encoding": "raw",
                        "audio": ""
                    }
                }
                await ws.send(json.dumps(handshake))
                
                # Start audio streaming task
                async def send_audio():
                    frame_count = 0
                    async for chunk in audio_chunks:
                        frame_count += 1
                        # Send audio frame
                        frame = {
                            "data": {
                                "status": 1,  # Continue
                                "format": "audio/L16;rate=16000",
                                "encoding": "raw",
                                "audio": base64.b64encode(chunk).decode('utf-8')
                            }
                        }
                        await ws.send(json.dumps(frame))
                    
                    # Send end frame
                    end_frame = {
                        "data": {
                            "status": 2,  # End
                            "format": "audio/L16;rate=16000",
                            "encoding": "raw",
                            "audio": ""
                        }
                    }
                    await ws.send(json.dumps(end_frame))
                    logger.info(f"Sent {frame_count} audio frames to Xunfei")
                
                # Start sending audio in background
                import asyncio
                send_task = asyncio.create_task(send_audio())
                
                # Receive and yield results
                last_sent_text = ""  # Track what we've already sent to avoid duplicates
                try:
                    while True:
                        response = await ws.recv()
                        result = json.loads(response)
                        
                        code = result.get("code")
                        if code != 0:
                            error_msg = result.get("message", "Unknown error")
                            logger.error(f"Xunfei recognition error: {code} - {error_msg}")
                            raise Exception(f"Xunfei error: {error_msg}")
                        
                        # Extract recognized text
                        data = result.get("data", {})
                        if data:
                            result_data = data.get("result", {})
                            ws_list = result_data.get("ws", [])
                            
                            # Build complete text from this result
                            # ws array contains word segments, need to concatenate all
                            current_text = ""
                            for ws_item in ws_list:
                                cw_list = ws_item.get("cw", [])
                                for cw in cw_list:
                                    word = cw.get("w", "")
                                    current_text += word
                            
                            # Only yield if we have NEW text
                            if current_text and current_text != last_sent_text:
                                logger.info(f"[TEXT] last='{last_sent_text[:20]}...' current='{current_text[:20]}...'")
                                
                                # Check if this is a final result
                                is_final = result_data.get("pgs") == "rpl"
                                
                                # Only send FINAL results to avoid duplicates from corrections
                                if is_final:
                                    # ALWAYS send cumulative text, let frontend extract delta
                                    logger.info(f"[SEND FINAL CUMULATIVE] '{current_text[:30]}...'")
                                    yield {
                                        "text": current_text,  # Send full cumulative text
                                        "is_final": True
                                    }
                                    last_sent_text = current_text
                                else:
                                    # Interim result - skip
                                    logger.info(f"[SKIP INTERIM] '{current_text[:30]}...'")
                                    # Don't update last_sent_text for interim results
                        
                        # Check if recognition is complete
                        if data.get("status") == 2:
                            logger.info("Xunfei recognition completed")
                            break
                
                finally:
                    # Ensure send task is cancelled
                    if not send_task.done():
                        send_task.cancel()
                        try:
                            await send_task
                        except asyncio.CancelledError:
                            pass
        
        except Exception as e:
            logger.error(f"Xunfei WebSocket error: {e}")
            raise


def get_xfyun_recognizer() -> XunfeiSpeechRecognizer:
    """Get configured Xunfei speech recognizer"""
    if not settings.xfyun_appid or not settings.xfyun_api_secret or not settings.xfyun_api_key:
        raise ValueError("Xunfei credentials not configured. Set XFYUN_APPID, XFYUN_API_SECRET, XFYUN_API_KEY in .env")
    
    return XunfeiSpeechRecognizer(
        appid=settings.xfyun_appid,
        api_secret=settings.xfyun_api_secret,
        api_key=settings.xfyun_api_key
    )
