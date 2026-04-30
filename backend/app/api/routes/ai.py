from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.ai import AITextResponse, PsychologyChatRequest, SpeechChatRequest, SpeechFinalizeRequest
from app.services.ai_proxy import analyze_media, generate_chat_reply, generate_chat_reply_stream, generate_text, generate_text_stream

router = APIRouter()


@router.post('/speech/chat', response_model=AITextResponse)
def speech_chat(payload: SpeechChatRequest, _: User = Depends(get_current_user)) -> AITextResponse:
    text = generate_chat_reply(payload.system_instruction, [m.model_dump() for m in payload.messages], payload.user_message)
    return AITextResponse(text=text)


@router.post('/speech/finalize', response_model=AITextResponse)
def speech_finalize(payload: SpeechFinalizeRequest, _: User = Depends(get_current_user)) -> AITextResponse:
    text = generate_text(payload.prompt)
    return AITextResponse(text=text)


@router.post('/speech/chat/stream')
def speech_chat_stream(payload: SpeechChatRequest, _: User = Depends(get_current_user)) -> StreamingResponse:
    return StreamingResponse(
        generate_chat_reply_stream(payload.system_instruction, [m.model_dump() for m in payload.messages], payload.user_message),
        media_type='text/plain; charset=utf-8',
        headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
    )


@router.post('/speech/finalize/stream')
def speech_finalize_stream(payload: SpeechFinalizeRequest, _: User = Depends(get_current_user)) -> StreamingResponse:
    return StreamingResponse(
        generate_text_stream(payload.prompt),
        media_type='text/plain; charset=utf-8',
        headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
    )


@router.post('/psychology/chat', response_model=AITextResponse)
def psychology_chat(payload: PsychologyChatRequest, _: User = Depends(get_current_user)) -> AITextResponse:
    text = generate_chat_reply(payload.system_instruction, [m.model_dump() for m in payload.messages], payload.user_message)
    return AITextResponse(text=text)


@router.post('/psychology/chat/stream')
def psychology_chat_stream(payload: PsychologyChatRequest, _: User = Depends(get_current_user)) -> StreamingResponse:
    return StreamingResponse(
        generate_chat_reply_stream(payload.system_instruction, [m.model_dump() for m in payload.messages], payload.user_message),
        media_type='text/plain; charset=utf-8',
        headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
    )


@router.post('/video-analysis', response_model=AITextResponse)
async def video_analysis(
    prompt: str = Form(...),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AITextResponse:
    token_cost = 100 if current_user.tier == 'vip' else 200
    if current_user.points < token_cost:
        raise HTTPException(status_code=400, detail='Not enough points')

    text = await analyze_media(prompt, file)

    current_user.points -= token_cost
    current_user.credits += token_cost
    db.add(current_user)
    db.commit()

    return AITextResponse(text=text)
