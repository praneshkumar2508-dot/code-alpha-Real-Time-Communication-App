# VYRA Security Architecture & Limitations

## 1. Authentication & Authorization
- **Supabase Authentication**: User accounts are managed by Supabase Auth. The frontend persists user sessions securely and attaches short-lived Bearer JWTs to REST (`Authorization: Bearer <jwt>`) and Socket.io (`auth.token`) requests.
- **Google OAuth 2.0**: Server-side Authorization Code flow (`/api/auth/google` -> `/api/auth/google/callback`) uses `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` strictly on the backend, validates HMAC-signed single-use `state` tokens + `HttpOnly; SameSite=Lax` CSRF nonces, verifies `email_verified === true` before account linking, and exchanges a short-lived single-use hash-fragment code (`POST /api/auth/google/exchange`) for a Supabase session.
- **Password Reset Security**: Reset tokens are 32-byte cryptographically random values stored as SHA-256 hashes in `public.password_reset_tokens` (time-limited, atomically single-use, strictly non-localhost links in production, uniform anti-enumeration responses, and dedicated rate limiting).
- **Backend Verification**: Every protected Express route and Socket.io connection verifies the JWT server-side via `supabaseAdmin.auth.getUser(token)` before resolving the user's profile and permissions.
- **Meeting Access Controls**: Meetings support three access policies (`approval_required`, `invite_only`, and `link`). Host admission decisions, waiting rooms, and host controls (`mute`, `remove`, `end`) verify `meeting.host_id === req.user.id` on the server.
- **PostgreSQL Row Level Security (RLS)**: All database tables in [001_vyra_schema.sql](../supabase/migrations/001_vyra_schema.sql) enable RLS and restrict access to authenticated meeting members (`public.is_meeting_member()`), hosts, or record owners.

## 2. Secrets & Credential Isolation
- `SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_KEY`, `LIVEKIT_API_SECRET`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_TRANSLATE_API_KEY`, and `TRANSLATION_API_KEY` reside strictly in `backend/.env` and are **never** returned by `/api/config` or bundled into `frontend/`.
- **Live Language Subtitles Privacy**: Microphone speech recognition is only activated when explicitly requested by the participant, audio processing status is visibly badged, raw audio is never recorded or stored, and transcript persistence requires explicit user opt-in plus host meeting transcription consent.
- **TeamFlow AI Integration**: User passwords entered to authorize TeamFlow AI are forwarded over the backend to TeamFlow's `/api/v1/auth/login/json` endpoint to obtain a TeamFlow JWT and are **never stored**. The returned TeamFlow JWT is encrypted at rest in `teamflow_connections.encrypted_access_token` using **AES-256-GCM** (`ENCRYPTION_KEY`) before database storage.
- **SSRF Guard**: TeamFlow base URLs are validated to require `http:`/`https:` and reject cloud instance metadata endpoints (`169.254.169.254`, `metadata.google.internal`).

## 3. Input Validation, XSS, Rate Limiting & File Security
- **Validation**: Request bodies are validated server-side with `zod` schemas before reaching database or external API calls.
- **XSS Mitigation**: Dynamic UI text is escaped with `escapeHtml()` and rich content is sanitized with `DOMPurify`.
- **Rate Limiting**: `express-rate-limit` enforces separate rate limits on general API calls, authentication routes (`authLimiter`), AI report generation (`aiLimiter`), and file uploads (`uploadLimiter`).
- **Private File Storage**: Uploaded files are validated against a strict MIME allowlist and 20 MB size limit, sanitized against path traversal, and stored in a **private** Supabase Storage bucket (`vyra-meeting-assets`). Downloads issue short-lived (120s) signed URLs only after verifying meeting membership.

## 4. Real-Time Media & Transport Security (Honest Scope)
- **Transport Encryption**: In production, REST traffic uses HTTPS and Socket.io signaling uses WSS (TLS).
- **WebRTC Media Encryption**: Audio, video, and screen-share media streams are encrypted in transit via **WebRTC DTLS-SRTP**.
- **Scope & Limitations (Not True End-to-End Encryption)**: When using a Selective Forwarding Unit (LiveKit SFU) without client-side WebRTC Insertable Streams E2EE, media is encrypted in transit between each client and the SFU, and the SFU routes media frames on the server. Likewise, server-side AI Meeting Intelligence and PostgreSQL storage process plaintext transcripts/notes/summaries when enabled by users. VYRA therefore documents **DTLS-SRTP transport encryption + TLS + AES-256-GCM token encryption**, not E2EE.
