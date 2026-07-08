"""
Speech recognition WebSocket endpoint
Bridges frontend audio stream to Xunfei recognition service
"""
import asyncio
import json
import logging
from typing import AsyncIterator

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from app.services.xfyun_speech import get_xfyun_recognizer

router = APIRouter()
logger = logging.getLogger(__name__)


async def audio_chunk_generator(websocket: WebSocket) -> AsyncIterator[bytes]:
    """
    Receive audio chunks from frontend WebSocket
    
    Yields:
        Raw audio bytes (PCM 16kHz 16bit mono)
    """
    logger.info("[AUDIO_GEN] Starting audio chunk generator")
    chunk_count = 0
    try:
        while True:
            # Receive data from frontend (can be binary audio or text control message)
            try:
                # Try to receive as text first (for control messages)
                data = await websocket.receive()
                
                if 'text' in data:
                    # Control message
                    try:
                        msg = json.loads(data['text'])
                        if msg.get('type') == 'stop':
                            logger.info(f"[AUDIO_GEN] Received stop signal after {chunk_count} chunks")
                            break
                    except json.JSONDecodeError:
                        logger.warning(f"[AUDIO_GEN] Invalid JSON control message: {data['text']}")
                        
                elif 'bytes' in data:
                    # Audio data
                    audio_bytes = data['bytes']
                    if not audio_bytes:
                        logger.info(f"[AUDIO_GEN] Received empty audio chunk, stopping")
                        break
                    chunk_count += 1
                    if chunk_count % 10 == 0:
                        logger.warning(f"[AUDIO_GEN] Received {chunk_count} audio chunks, size: {len(audio_bytes)} bytes")
                    yield audio_bytes
                else:
                    logger.warning(f"[AUDIO_GEN] Unknown message type: {data}")
                    
            except Exception as e:
                logger.error(f"[AUDIO_GEN] Error receiving data: {e}")
                break
                
    except WebSocketDisconnect:
        logger.info(f"[AUDIO_GEN] Frontend WebSocket disconnected after {chunk_count} chunks")
    except Exception as e:
        logger.error(f"[AUDIO_GEN] Error in audio_chunk_generator: {e}")
    
    logger.info(f"[AUDIO_GEN] Generator finished, total chunks: {chunk_count}")


@router.websocket("/ws/speech-recognition")
async def speech_recognition_websocket(
    websocket: WebSocket,
    # Note: WebSocket auth is tricky, we'll implement a token-based approach
):
    """
    WebSocket endpoint for real-time speech recognition
    
    Protocol:
    1. Frontend connects and sends auth token as first text message
    2. Frontend streams audio as binary messages (PCM 16kHz 16bit mono)
    3. Backend streams recognized text back as JSON messages
    4. Frontend sends empty message or closes connection to end
    
    Message format (backend -> frontend):
    {
        "type": "result",
        "text": "recognized text segment"
    }
    {
        "type": "error",
        "message": "error description"
    }
    {
        "type": "complete"
    }
    """
    await websocket.accept()
    logger.warning("[WS] WebSocket accepted, waiting for auth...")
    
    try:
        # First message should be auth token
        logger.warning("[WS] Waiting to receive auth message...")
        auth_message = await websocket.receive_text()
        logger.warning(f"[WS] Received auth message: {auth_message[:50]}...")
        auth_data = json.loads(auth_message)
        token = auth_data.get("token")
        
        if not token:
            logger.warning("[WS] No token provided in auth message")
            await websocket.send_json({"type": "error", "message": "Missing auth token"})
            await websocket.close()
            return
        
        # TODO: Validate token and get user
        # For now, we'll implement a simple version
        # In production, use get_current_user_ws or similar
        
        logger.warning(f"[WS] Speech recognition WebSocket authenticated with token: {token[:10]}...")
        
        # Get Xunfei recognizer
        try:
            logger.warning("[WS] Getting Xunfei recognizer...")
            recognizer = get_xfyun_recognizer()
            logger.warning("[WS] Xunfei recognizer obtained successfully")
        except ValueError as e:
            logger.error(f"[WS] Failed to get recognizer: {e}")
            await websocket.send_json({"type": "error", "message": str(e)})
            await websocket.close()
            return
        
        # Start recognition
        logger.warning("[WS] Starting audio stream generator...")
        audio_stream = audio_chunk_generator(websocket)
        
        logger.warning("[WS] Starting recognition stream...")
        try:
            async for result in recognizer.recognize_stream(audio_stream):
                # result is now a dict with 'text', 'is_final', and optional 'replace' keys
                if isinstance(result, dict):
                    message = {
                        "type": "interim" if not result.get("is_final") else "final",
                        "text": result.get("text", "")
                    }
                    # Pass through replace flag if present
                    if result.get("replace"):
                        message["replace"] = True
                    await websocket.send_json(message)
                else:
                    # Fallback for old string format
                    await websocket.send_json({
                        "type": "result",
                        "text": result
                    })
            
            # Recognition complete
            await websocket.send_json({"type": "complete"})
            logger.info("Speech recognition completed successfully")
        
        except Exception as e:
            logger.error(f"Recognition error: {e}")
            await websocket.send_json({
                "type": "error",
                "message": f"Recognition failed: {str(e)}"
            })
    
    except WebSocketDisconnect:
        logger.info("WebSocket disconnected by client")
    except json.JSONDecodeError:
        logger.error("Invalid JSON in auth message")
        await websocket.send_json({"type": "error", "message": "Invalid auth format"})
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        try:
            await websocket.send_json({"type": "error", "message": str(e)})
        except:
            pass
    finally:
        try:
            await websocket.close()
        except:
            pass
