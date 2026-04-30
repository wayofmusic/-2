# Video Direct Upload + Object Storage Analysis Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** Replace the current browser -> SpeechPro server -> model provider double-upload path for video/audio analysis with browser direct upload to object storage, then let the backend send a signed media URL to the model analysis provider.

**Architecture:** Keep SpeechPro auth, billing, and orchestration on the FastAPI backend, but move large media transfer off the API server. The browser requests a short-lived upload session from FastAPI, uploads the file directly to S3-compatible object storage, then asks FastAPI to start analysis using the uploaded object URL. FastAPI validates ownership, builds a short-lived signed download URL, calls the configured video provider, stores metadata/results, then deducts points only after successful analysis.

**Tech Stack:** FastAPI, SQLAlchemy 2, PostgreSQL, S3-compatible object storage (recommended first target: Cloudflare R2 / MinIO / Aliyun OSS S3 API), pre-signed PUT URLs, signed GET URLs, React/Vite frontend.

---

## Why this architecture is the right next step

Current path in production:
- Frontend: `src/pages/VideoAnalysis.tsx`
- API helper: `src/lib/api.ts`
- Backend route: `backend/app/api/routes/ai.py`
- Provider call: `backend/app/services/ai_proxy.py`

Current data flow:
1. Browser uploads media to `/api/ai/video-analysis`
2. FastAPI reads the entire file into memory
3. FastAPI forwards media to the model provider
4. Model returns analysis text
5. Backend deducts points after success

Current bottlenecks:
- File crosses the network twice
- FastAPI becomes a media relay instead of a control plane
- Large uploads increase request timeout risk
- API workers hold large payloads in RAM while proxying
- Nginx upload tuning is still required even though analysis is conceptually asynchronous

Target flow:
1. Browser asks backend for an upload session
2. Backend creates DB record + pre-signed PUT URL
3. Browser uploads file directly to object storage
4. Browser confirms upload to backend
5. Backend creates a short-lived signed GET URL
6. Backend sends signed URL to the video model provider
7. Backend stores the report and only then deducts points
8. Browser polls job status or receives final result

Benefits:
- Removes one full media transfer from SpeechPro server
- Keeps API keys off the browser
- Makes large file handling operationally safer
- Enables async jobs, resumable UI, and provider retries
- Makes future provider swapping easier

---

## Recommended provider/storage decision

### Storage recommendation
Use S3-compatible object storage first.

Recommended order:
1. Cloudflare R2 — easiest public internet setup, S3-compatible, no egress to public internet in many workflows
2. Aliyun OSS with S3 compatibility or native SDK — good China latency if users are mostly in mainland China
3. Tencent COS — also good if infra is China-focused
4. MinIO — good for self-hosted control, but only if you are comfortable operating another stateful service

### Model integration recommendation
Short-term safest model path for this app:
- Keep the current working provider configuration for video analysis
- Change the integration mode from raw-bytes relay to URL-based media analysis where supported

If the chosen model provider cannot consume signed URLs reliably:
- fallback to backend-side fetch from object storage and inline bytes for small files only
- keep large-file path async and provider-specific

---

## Data model additions

### Task 1: Add media upload + analysis job tables

**Objective:** Persist upload ownership, file metadata, lifecycle state, provider job info, and analysis results.

**Files:**
- Modify: `backend/app/models/settings.py` (only if storage config is persisted in DB)
- Create: `backend/app/models/media.py`
- Modify: `backend/app/models/__init__.py`
- Modify: `backend/app/db/session.py`
- Create: `backend/app/schemas/media.py`

**Step 1: Create `backend/app/models/media.py`**

```python
from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin


class MediaUpload(TimestampMixin, Base):
    __tablename__ = "media_uploads"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    storage_provider: Mapped[str] = mapped_column(String(40), default="s3", nullable=False)
    bucket_name: Mapped[str] = mapped_column(String(120), nullable=False)
    object_key: Mapped[str] = mapped_column(String(500), unique=True, nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="pending_upload", nullable=False)
    etag: Mapped[str | None] = mapped_column(String(255), nullable=True)


class MediaAnalysisJob(TimestampMixin, Base):
    __tablename__ = "media_analysis_jobs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    upload_id: Mapped[str] = mapped_column(ForeignKey("media_uploads.id"), index=True, nullable=False)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    provider_name: Mapped[str] = mapped_column(String(60), nullable=False)
    provider_model: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="queued", nullable=False)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    result_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    points_charged: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
```

**Step 2: Update startup schema bootstrap in `backend/app/db/session.py`**
- Ensure tables are created on startup like existing models.

**Step 3: Add schemas in `backend/app/schemas/media.py`**

```python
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


class MediaAnalysisStartRequest(BaseModel):
    upload_id: str
    prompt: str


class MediaAnalysisJobResponse(BaseModel):
    job_id: str
    status: str
    result_text: str | None = None
    error_message: str | None = None
```

**Verification:** App starts and both tables exist.

---

## Storage abstraction layer

### Task 2: Add object storage service abstraction

**Objective:** Create one backend service that hides provider-specific upload/signing logic.

**Files:**
- Create: `backend/app/services/object_storage.py`
- Modify: `backend/requirements.txt`
- Modify: `backend/app/core/config.py`
- Modify: `backend/.env.example`

**Step 1: Add required env vars to `backend/app/core/config.py`**

```python
storage_provider: str = "s3"
storage_bucket: str = ""
storage_region: str = "auto"
storage_endpoint_url: str = ""
storage_access_key_id: str = ""
storage_secret_access_key: str = ""
storage_public_base_url: str = ""
storage_signed_url_ttl_seconds: int = 900
```

**Step 2: Add dependency**
- Add `boto3` to `backend/requirements.txt`

**Step 3: Implement object storage service**

```python
from dataclasses import dataclass
import boto3
from botocore.client import Config

from app.core.config import settings


@dataclass
class PresignedUpload:
    upload_url: str
    object_key: str
    required_headers: dict[str, str]
    expires_in: int


class ObjectStorageService:
    def __init__(self) -> None:
        self.client = boto3.client(
            "s3",
            endpoint_url=settings.storage_endpoint_url or None,
            region_name=settings.storage_region,
            aws_access_key_id=settings.storage_access_key_id,
            aws_secret_access_key=settings.storage_secret_access_key,
            config=Config(signature_version="s3v4"),
        )

    def create_presigned_put(self, *, object_key: str, mime_type: str) -> PresignedUpload:
        url = self.client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": settings.storage_bucket,
                "Key": object_key,
                "ContentType": mime_type,
            },
            ExpiresIn=settings.storage_signed_url_ttl_seconds,
        )
        return PresignedUpload(
            upload_url=url,
            object_key=object_key,
            required_headers={"Content-Type": mime_type},
            expires_in=settings.storage_signed_url_ttl_seconds,
        )

    def create_presigned_get(self, *, object_key: str) -> str:
        return self.client.generate_presigned_url(
            "get_object",
            Params={"Bucket": settings.storage_bucket, "Key": object_key},
            ExpiresIn=settings.storage_signed_url_ttl_seconds,
        )

    def head_object(self, *, object_key: str):
        return self.client.head_object(Bucket=settings.storage_bucket, Key=object_key)
```

**Verification:** A local script can create PUT and GET signed URLs.

---

## Backend API changes

### Task 3: Add upload session endpoints

**Objective:** Let the browser ask FastAPI for upload credentials instead of posting the media file to FastAPI.

**Files:**
- Create: `backend/app/api/routes/media.py`
- Modify: `backend/app/api/router.py`

**Endpoints:**
- `POST /api/media/uploads/init`
- `POST /api/media/uploads/{upload_id}/complete`
- `POST /api/media/analysis-jobs`
- `GET /api/media/analysis-jobs/{job_id}`

**Step 1: Create upload init endpoint**

```python
@router.post("/uploads/init", response_model=MediaUploadInitResponse)
def init_upload(payload: MediaUploadInitRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    # validate size/type, create upload row, build object key, return presigned PUT
```

Object key format:
- `media/{user_id}/{yyyy}/{mm}/{uuid}-{sanitized_filename}`

**Step 2: Create upload complete endpoint**
- Verify object exists via `head_object`
- Compare actual size to declared size if available
- Mark upload `uploaded`

**Step 3: Create analysis job endpoint**
- Validate upload belongs to current user and is `uploaded`
- Validate point balance
- Create `media_analysis_jobs` row with `queued`
- For the first version, execute synchronously inside request and update row before returning
- For the second version, move to background worker

**Step 4: Add polling endpoint**
- Return status + result text + error message

**Verification:** Upload session, completion, and job lifecycle work end-to-end with fake storage.

---

## Provider integration changes

### Task 4: Teach `ai_proxy.py` to analyze via signed URL

**Objective:** Stop requiring a FastAPI `UploadFile` object for the main path.

**Files:**
- Modify: `backend/app/services/ai_proxy.py`

**Step 1: Keep existing function for backward compatibility**
- Keep `analyze_media(prompt, upload)` for short-term fallback

**Step 2: Add new primary function**

```python
def analyze_media_url(prompt: str, media_url: str, mime_type: str, filename: str | None = None) -> str:
    provider = _current_video_provider_choice()
    if provider['kind'] == 'custom':
        client = get_client(provider['api_key'], provider['base_url'])
        response = client.models.generate_content(
            model=provider['model'],
            contents=[prompt, genai_types.Part.from_uri(file_uri=media_url, mime_type=mime_type)],
        )
        text = getattr(response, 'text', None)
        if not text:
            raise HTTPException(status_code=502, detail='Video provider returned empty response')
        return text
    ...
```

**Important note:**
- Only use URL mode if the provider can fetch the signed URL directly.
- If the provider cannot fetch private signed URLs reliably, fallback logic should download the object server-side and call the existing inline-bytes path for small files only.

**Step 3: Add provider capability flag**
- Add a config flag such as `video_supports_url_input: bool = True`
- This avoids guessing across providers

**Verification:** Tiny WAV / MP4 tests work using signed GET URLs.

---

## Frontend upload flow redesign

### Task 5: Replace direct API multipart upload with direct object storage upload

**Objective:** Make the browser upload directly to storage, then ask backend to analyze by upload ID.

**Files:**
- Modify: `src/lib/api.ts`
- Modify: `src/pages/VideoAnalysis.tsx`

**Step 1: Add client API helpers**

```ts
export async function initMediaUpload(file: File) {
  return apiPost<{
    upload_id: string;
    upload_url: string;
    object_key: string;
    expires_in: number;
    required_headers: Record<string, string>;
  }>("/api/media/uploads/init", {
    filename: file.name,
    mime_type: file.type || "application/octet-stream",
    size_bytes: file.size,
  });
}

export async function completeMediaUpload(uploadId: string, etag?: string) {
  return apiPost(`/api/media/uploads/${uploadId}/complete`, { etag });
}

export async function startMediaAnalysis(uploadId: string, prompt: string) {
  return apiPost<{ job_id: string; status: string }>("/api/media/analysis-jobs", {
    upload_id: uploadId,
    prompt,
  });
}

export async function fetchMediaAnalysisJob(jobId: string) {
  return apiGet<{ job_id: string; status: string; result_text?: string; error_message?: string }>(`/api/media/analysis-jobs/${jobId}`);
}
```

**Step 2: Add raw PUT upload helper**

```ts
async function uploadFileToSignedUrl(uploadUrl: string, file: File, requiredHeaders: Record<string, string>) {
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: requiredHeaders,
    body: file,
  });
  if (!response.ok) throw new Error("上传到对象存储失败");
  return response.headers.get("ETag") || undefined;
}
```

**Step 3: Update page flow in `src/pages/VideoAnalysis.tsx`**
- Request upload session
- Upload file directly to storage with progress UI
- Call complete endpoint
- Start analysis job
- Poll job until `completed` or `failed`
- Refresh profile after success

**Verification:** Browser network tab shows large media upload going to storage URL, not `/api/ai/video-analysis`.

---

## UX improvements required for this rollout

### Task 6: Make the new async flow understandable to users

**Objective:** Prevent users from feeling the app is frozen while large uploads and long analysis run.

**Files:**
- Modify: `src/pages/VideoAnalysis.tsx`

**Required UI states:**
- `准备上传`
- `上传到云存储中 0-100%`
- `已上传，正在提交分析任务`
- `模型分析中，请稍候`
- `分析完成`
- `分析失败`

**Required details shown to user:**
- Current file size
- Current stage
- If failure occurs, whether it failed during upload or model analysis

**Verification:** A 50MB upload shows progress instead of a single indefinite spinner.

---

## Security rules

### Task 7: Lock down upload ownership and object access

**Objective:** Ensure users cannot analyze or fetch each other’s uploads.

**Files:**
- Modify: `backend/app/api/routes/media.py`
- Modify: `backend/app/services/object_storage.py`

**Rules:**
- Every upload row must be tied to `user_id`
- Analysis jobs can only reference uploads owned by the current user
- Signed GET URLs should be short-lived (15 min default)
- Uploaded objects should never be permanently public
- Object key namespace must include `user_id`
- Failed/incomplete uploads should be garbage-collected on a schedule

**Verification:** A user cannot start analysis on another user’s `upload_id`.

---

## Cleanup + operations

### Task 8: Add lifecycle cleanup and observability

**Objective:** Prevent abandoned uploads and make debugging easier.

**Files:**
- Create: `backend/app/services/media_cleanup.py`
- Optionally create: `scripts/cleanup_stale_media.py`
- Modify: deployment docs

**Add logging for:**
- upload init
- upload complete
- provider job start
- provider job success/failure
- points charged

**Cleanup policy:**
- `pending_upload` older than 24h: delete DB row
- `uploaded` but never analyzed older than 7d: delete object + DB row
- `completed` older than N days: configurable retention

**Verification:** Cleanup script can dry-run and print candidate deletions.

---

## Rollout plan

### Phase 1: Safest deploy
- Build object storage path in parallel
- Keep existing `/api/ai/video-analysis` route working as fallback
- Put new path behind env flag: `VIDEO_DIRECT_UPLOAD_ENABLED=true`

### Phase 2: Internal validation
- Test small WAV
- Test 20MB MP4
- Test 100MB MP4
- Confirm points only deducted on successful completion
- Confirm provider can consume signed URL path reliably

### Phase 3: Default switch
- Route all new uploads through direct-upload path
- Keep old API endpoint only for controlled fallback

### Phase 4: Cleanup
- Remove large multipart media upload from FastAPI route once stable

---

## Acceptance criteria

The feature is complete when all are true:
- Browser no longer uploads large media directly to `/api/ai/video-analysis`
- Large upload goes directly to object storage with progress UI
- Backend only coordinates metadata, ownership, billing, and provider calls
- Analysis still works with the current video provider configuration
- Points are charged only after successful analysis
- Failed uploads do not consume points
- Signed media URLs expire automatically
- Job polling returns clear status and error messages

---

## Recommended implementation order for this repo

1. Add media tables
2. Add storage config + object storage service
3. Add upload/init/complete/job endpoints
4. Add frontend direct-upload client helpers
5. Add async UI states + polling
6. Add provider URL analysis path
7. Run end-to-end test with current `custom` video provider
8. Add cleanup script + docs

---

## Commands to verify during implementation

Backend syntax:
```bash
cd /opt/speechpro/backend
./.venv/bin/python -m py_compile app/models/media.py app/schemas/media.py app/services/object_storage.py app/api/routes/media.py app/services/ai_proxy.py
```

Frontend build:
```bash
cd /opt/speechpro
npm run build
```

Nginx/API after rollout:
```bash
curl -I https://speech.xuebage.top
sudo journalctl -u speechpro-api.service -n 120 --no-pager
sudo tail -n 120 /var/log/nginx/speechpro.error.log
```

Direct-upload validation:
- Browser network should show a large `PUT` to storage, not a large `POST` to `/api/ai/video-analysis`
- Backend logs should show only init/complete/job events, not giant upload bodies

---

## My recommendation for your case

If we implement this for SpeechPro, I recommend this exact first production target:
- Storage: Cloudflare R2 if you want easiest internet-facing setup; Aliyun OSS if your users are mostly in mainland China
- Model path: keep current working video provider first
- Backend pattern: signed PUT upload + signed GET analysis URL + async polling

That gives you the biggest speed win with the least provider churn.
