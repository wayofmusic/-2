from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.chat import ChatMessage, ChatSession
from app.models.user import User
from app.schemas.history import ChatSessionCreate, ChatSessionPublic, ChatSessionUpdate

router = APIRouter()
VALID_TYPES = {"speech", "speech-quick", "psychology", "video-analysis"}


def _validate_type(history_type: str) -> None:
    if history_type not in VALID_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported history type: {history_type}")


@router.get("/{history_type}", response_model=list[ChatSessionPublic])
def list_history(
    history_type: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ChatSessionPublic]:
    _validate_type(history_type)
    sessions = db.scalars(
        select(ChatSession)
        .where(ChatSession.user_id == current_user.id, ChatSession.type == history_type)
        .options(selectinload(ChatSession.messages))
        .order_by(ChatSession.updated_at.desc())
    ).all()
    return [ChatSessionPublic.model_validate(session) for session in sessions]


@router.post("/{history_type}", response_model=ChatSessionPublic)
def create_history(
    history_type: str,
    payload: ChatSessionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatSessionPublic:
    _validate_type(history_type)
    session = ChatSession(user_id=current_user.id, type=history_type, title=payload.title, extra_data=payload.extra_data)
    db.add(session)
    db.flush()
    for index, message in enumerate(payload.messages):
        db.add(ChatMessage(session_id=session.id, role=message.role, content=message.content, sort_order=index))
    db.commit()
    db.refresh(session)
    session = db.scalar(select(ChatSession).where(ChatSession.id == session.id).options(selectinload(ChatSession.messages)))
    return ChatSessionPublic.model_validate(session)


@router.patch("/{history_type}/{session_id}", response_model=ChatSessionPublic)
def update_history(
    history_type: str,
    session_id: str,
    payload: ChatSessionUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatSessionPublic:
    _validate_type(history_type)
    session = db.scalar(select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == current_user.id))
    if not session:
        raise HTTPException(status_code=404, detail="History session not found")

    session.title = payload.title
    session.extra_data = payload.extra_data
    existing_messages = db.scalars(select(ChatMessage).where(ChatMessage.session_id == session.id)).all()
    for message in existing_messages:
        db.delete(message)
    db.flush()
    for index, message in enumerate(payload.messages):
        db.add(ChatMessage(session_id=session.id, role=message.role, content=message.content, sort_order=index))
    db.add(session)
    db.commit()
    session = db.scalar(select(ChatSession).where(ChatSession.id == session.id).options(selectinload(ChatSession.messages)))
    return ChatSessionPublic.model_validate(session)


@router.delete("/{history_type}/{session_id}")
def delete_history(
    history_type: str,
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    _validate_type(history_type)
    session = db.scalar(select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == current_user.id))
    if not session:
        raise HTTPException(status_code=404, detail="History session not found")

    db.delete(session)
    db.commit()
    return {"ok": True}
