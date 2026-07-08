from sqlalchemy import Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class UserMemory(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "user_memories"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    scope: Mapped[str] = mapped_column(String(40), default="global", index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(60), default="other", index=True, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(String(40), default="manual", nullable=False)
    importance: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    confidence: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="active", index=True, nullable=False)

    user = relationship("User", back_populates="memories")
