from pydantic import BaseModel, Field


class MediaUploadInitRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    mime_type: str = Field(min_length=1, max_length=120)
    size_bytes: int = Field(gt=0, le=220 * 1024 * 1024)


class MediaUploadInitResponse(BaseModel):
    upload_id: str
    upload_url: str
    object_key: str
    expires_in: int
    required_headers: dict[str, str]


class MediaUploadCompleteRequest(BaseModel):
    etag: str | None = None


class MediaUploadPublic(BaseModel):
    upload_id: str
    status: str
    object_key: str
    size_bytes: int


class MediaAnalysisRequest(BaseModel):
    upload_id: str
    prompt: str = Field(min_length=1)
