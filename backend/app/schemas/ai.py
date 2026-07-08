from pydantic import BaseModel, Field


class ChatMessageInput(BaseModel):
    role: str = Field(pattern='^(user|assistant|system|model)$')
    content: str = Field(min_length=1)


class SpeechChatRequest(BaseModel):
    system_instruction: str
    messages: list[ChatMessageInput]
    user_message: str = Field(min_length=1)


class SpeechFinalizeRequest(BaseModel):
    prompt: str = Field(min_length=1)


class PsychologyChatRequest(BaseModel):
    system_instruction: str
    messages: list[ChatMessageInput]
    user_message: str = Field(min_length=1)


class AITextResponse(BaseModel):
    text: str


class SpeechReadinessCheckRequest(BaseModel):
    messages: list[ChatMessageInput] = Field(min_length=1)


class SpeechReadinessResponse(BaseModel):
    is_ready: bool
    missing_aspects: list[str]
    suggestion: str
