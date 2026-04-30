# Self-Hosted Backend Implementation Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** Replace Firebase with a self-hosted backend stack using FastAPI + PostgreSQL + JWT so the site can run entirely on the user's own server.

**Architecture:** Keep the current Vite frontend as a static app, add a new `backend/` FastAPI service, and move auth/data access/AI proxy logic behind HTTP APIs. PostgreSQL becomes the source of truth for users, chat history, knowledge base, and admin settings.

**Tech Stack:** FastAPI, SQLAlchemy 2, PostgreSQL, Pydantic v2, JWT, Passlib bcrypt, Uvicorn.

---

### Task 1: Scaffold backend service
**Objective:** Create a runnable FastAPI service with configuration, DB session handling, and a health endpoint.

**Files:**
- Create: `backend/requirements.txt`
- Create: `backend/.env.example`
- Create: `backend/app/main.py`
- Create: `backend/app/core/config.py`
- Create: `backend/app/db/session.py`
- Create: `backend/app/api/router.py`
- Create: `backend/app/api/routes/health.py`

**Verification:** `uvicorn app.main:app --reload` starts and `/api/health` returns 200.

### Task 2: Add database models and schema bootstrap
**Objective:** Define PostgreSQL models for users, chat sessions, messages, prompts, AI config, and knowledge items.

**Files:**
- Create: `backend/app/db/base.py`
- Create: `backend/app/models/user.py`
- Create: `backend/app/models/chat.py`
- Create: `backend/app/models/knowledge.py`
- Create: `backend/app/models/settings.py`
- Create: `backend/app/models/__init__.py`

**Verification:** App startup creates all tables against a configured database.

### Task 3: Add authentication and current-user endpoints
**Objective:** Support register/login/me using JWT and password hashing.

**Files:**
- Create: `backend/app/core/security.py`
- Create: `backend/app/api/deps.py`
- Create: `backend/app/api/routes/auth.py`
- Create: `backend/app/schemas/auth.py`
- Create: `backend/app/schemas/user.py`

**Verification:** Register and login return a token and user payload; `/api/auth/me` works with bearer token.

### Task 4: Add user profile, check-in, and history APIs
**Objective:** Implement the first user-facing APIs needed to replace Firebase reads/writes.

**Files:**
- Create: `backend/app/api/routes/users.py`
- Create: `backend/app/api/routes/history.py`
- Create: `backend/app/schemas/history.py`

**Verification:** Profile update, daily check-in, list/create/update history all work.

### Task 5: Add admin APIs for users, prompts, knowledge base, and AI config
**Objective:** Expose the backend equivalents of the current admin dashboard data.

**Files:**
- Create: `backend/app/api/routes/admin.py`
- Create: `backend/app/schemas/admin.py`

**Verification:** Admin-only endpoints return/update expected records.

### Task 6: Add deployment assets and docs
**Objective:** Make the backend deployable on a local server with PostgreSQL and environment variables.

**Files:**
- Create: `backend/README.md`
- Create: `backend/docker-compose.yml`
- Create: `backend/init.sql`
- Modify: `.gitignore`

**Verification:** Documentation covers required keys and startup commands.
