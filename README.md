# VYRA — Meet. Collaborate. Execute.

**VYRA** is a full-stack, AI-powered real-time collaboration and meeting intelligence workspace designed with a clean **Swiss Modern** interface. It unifies multi-user video conferencing, screen sharing, synchronized collaborative whiteboarding, private file sharing, consent-gated AI Meeting Intelligence, and direct workflow integration with **TeamFlow AI**.

---

## 1. Project Overview

Software and product teams frequently make critical architectural decisions and assign work during live meetings, only to lose context once the call ends. Notes live in disconnected docs, whiteboard diagrams disappear, and tasks must be manually re-entered into project management tools.

**VYRA** bridges real-time communication and structured project execution in a single web workspace. Teams can host authenticated video rooms, collaborate on a persistent Canvas whiteboard and private file vault, capture consented live transcripts and bookmarked notes, synthesize structured summaries/decisions/action items with AI, review them through a human-in-the-loop gate, and push confirmed tasks directly into **TeamFlow AI**.

---

## 2. Problem Statement

Conventional video-conferencing tools stop at audio, video, and ephemeral chat:

1. **Lost Meeting Context:** Key rationales, bookmarks, and whiteboard sketches are disconnected from post-meeting artifacts.
2. **Manual Task Handoff:** Action items discussed on calls must be copied manually into issue trackers, causing missed owners and deadlines.
3. **Uncontrolled AI Automation:** Blindly auto-creating project tasks from raw AI transcripts introduces noisy, inaccurate tickets.
4. **Insecure Ad-Hoc Sharing:** Public file links and unauthenticated room URLs expose internal team documents and discussions.

---

## 3. What VYRA Solves

- **Structured Meeting Lifecycle:** Pre-meeting device & permission lobby, access policies (`approval_required`, `invite_only`, `link`), waiting room admission, host moderation (`mute`, `remove`, `promote`, `end`), and post-meeting Intelligence Reports.
- **Persistent Collaboration Workspace:** Real-time Socket.io chat, synchronized `1280x720` Canvas whiteboard with database stroke persistence and PNG snapshots, and a private Supabase Storage file vault using short-lived signed URLs.
- **Consent-Gated AI Meeting Intelligence:** Host-controlled and participant-consented transcription combined with meeting notes/bookmarks, processed server-side via Google Gemini or OpenAI (with a deterministic extractive fallback when no AI key is configured).
- **Human-in-the-Loop Workflow Bridge:** AI-extracted decisions and action items remain drafts until a user edits, approves, maps TeamFlow AI project members, and explicitly confirms task creation.

---

## 4. Real-World Usage Workflow

1. **Authenticate (`/login`, `/register`, `/forgot-password`, `/auth/callback`):**
   Sign up or sign in with email/password, reset forgotten passwords via single-use email links, or authenticate via **Continue with Google** (server-side OAuth 2.0 with safe account linking).
2. **Workspace Dashboard (`/dashboard`):**
   Review meeting metrics (`Total Meetings`, `Active & Upcoming`, `Completed Reports`, `Action Items Tracked`), pending invitations, recent reports, and TeamFlow AI connection status.
3. **Create or Join Meeting Lobby (`/meetings`, `/join`):**
   Test camera, microphone input level, and device selection; create an instant or scheduled meeting with an access policy and optional email invitations; or validate a meeting code (`XXX-XXX-XXX`) / URL and enter the waiting room.
4. **Live Meeting Room (`/room/:id`):**
   Collaborate via LiveKit SFU or WebRTC peer fallback, share screens, toggle the synchronized **Whiteboard**, send real-time chat messages, share files (up to 20 MB), toggle consented live captions, and save bookmarked meeting notes.
5. **Meeting Intelligence Report & TeamFlow Execution (`/reports/:id`, `/teamflow`, `/history`):**
   Generate an executive summary, confirm suggested decisions, edit and approve action items, connect your TeamFlow AI account, map assignees, confirm task creation, sync live task statuses, and search archived sessions in **Meeting History**.

---

## 5. Core Features Implemented

- **Authentication & Account Security:**
  - Supabase Auth email/password registration, login, token refresh, confirmation email resend, and sign-out.
  - Real **Forgot Password / Reset Password** workflow using cryptographically random, SHA-256-hashed, time-limited, single-use tokens stored in PostgreSQL and delivered via Resend or SMTP (`nodemailer`).
  - Real **Continue with Google** OAuth 2.0 Authorization Code flow with HMAC-signed `state`, `HttpOnly` CSRF nonce cookie, verified-email check, safe account linking, and single-use hash-fragment exchange codes.
- **Meeting & Room Controls:**
  - Instant and scheduled meetings with unique `XXX-XXX-XXX` meeting codes.
  - Access policies (`approval_required`, `invite_only`, `link`), waiting room queue with real-time Socket.io admission/denial notifications, and host controls (`mute`, `remove`, `promote`, `end`).
- **Real-Time Media & Screen Sharing:**
  - LiveKit SFU (`livekit-client` + `livekit-server-sdk`) when configured, with Socket.io WebRTC mesh signaling fallback and STUN/TURN configuration.
  - Active speaker detection and screen-share stage view.
- **Collaborative Whiteboard:**
  - Responsive `1280x720` Canvas API workspace supporting mouse and touch input (`PointerEvents`), freehand pen, line, rectangle, circle, modal text annotation, eraser, preset color swatches + custom picker, adjustable brush size (`2px–32px`), undo, confirmation-gated clear, PNG export, real-time Socket.io stroke sync, and persistence to PostgreSQL + private Supabase Storage snapshots.
- **Real-Time Chat & Private File Vault:**
  - Persistent room chat over REST + Socket.io.
  - 20 MB MIME-allowlisted file uploads stored in private Supabase Storage (`vyra-meeting-assets`) with filename sanitization and 120-second signed download URLs.
- **Meeting History & Profile Settings:**
  - Full-text client/server search and status filtering across archived meetings, summaries, decisions, files, whiteboard snapshots, and synced TeamFlow tasks.
  - Editable profile details and default mic/camera/transcription consent preferences.

---

## 6. AI-Powered Features Implemented

- **Consent-Gated Live Transcription:** Hosts enable transcription per room, and each participant explicitly grants or withdraws speech transcription consent before browser Web Speech API (`SpeechRecognition`) segments are persisted and broadcast.
- **Structured Meeting Intelligence (`POST /api/meetings/:id/intelligence/generate`):**
  - Sends grounded transcript segments, meeting notes/bookmarks, and recent chat highlights to **Google Gemini** (`gemini-2.5-flash` default) or **OpenAI** (`gpt-4o-mini` default) using strict JSON output prompts.
  - Automatically falls back to `buildExtractiveFallback()` when AI keys are absent or a provider call fails, extracting key points, candidate decisions, and candidate action items strictly from recorded meeting evidence.

---

## 7. External Workflow Integration (TeamFlow AI)

VYRA integrates directly with **TeamFlow AI**'s FastAPI `/api/v1` endpoints (`auth/login/json`, `projects`, `projects/:id/members`, `tasks`):

- Users authorize their TeamFlow AI account on `/teamflow`; the returned TeamFlow JWT is encrypted at rest using **AES-256-GCM** (`ENCRYPTION_KEY`) in `public.teamflow_connections` (user passwords are never stored).
- SSRF validation blocks cloud metadata hosts (`169.254.169.254`, `metadata.google.internal`) and restricts base URLs to `http:` / `https:`.
- Tasks are created **only** after explicit human confirmation (`confirm: true` checkbox), with duplicate-push prevention via `public.external_task_references` and live status synchronization (`GET /api/teamflow/meetings/:meetingId/tasks/sync`).
- *(Note: VYRA does not run autonomous background agents; AI outputs always pass through human review before external task creation.)*

---

## 8. What Makes VYRA Different

- **Grounded, Consent-First Intelligence:** Captures explicit participant consent and grounds summaries/decisions/tasks solely in recorded evidence, avoiding silent background recording or unreviewed task creation.
- **Real Persistence Across Artifacts:** Chats, files, whiteboard strokes/snapshots, notes, summaries, and external TeamFlow task links remain bound together in one searchable meeting report.
- **Swiss Modern Design System:** Built with a clean white and soft-grey palette, cobalt blue (`#1d4ed8`) accents, accessible contrast (`:focus-visible`, WCAG-aligned form borders, semantic badges), and zero heavy gradients or cluttered chrome.

---

## 9. Target Users & Real-World Use Cases

- **Software Engineering Teams:** Run sprint architecture syncs, sketch system diagrams on the whiteboard, confirm decisions, and push approved tasks directly into TeamFlow AI projects.
- **Product & Project Managers:** Conduct stakeholder reviews with controlled waiting rooms and export structured executive summaries and action items.
- **Remote & Hybrid Study/Capstone Teams:** Collaborate with video, screen sharing, shared notes, and file storage without losing post-call deliverables.

---

## 10. Verified Technology Stack

| Layer | Technologies Verified in Repository |
| :--- | :--- |
| **Frontend** | Vanilla ES6+ Modules, Semantic HTML5, Layered CSS (`@layer`), Vite `^6.1.0`, `@supabase/supabase-js` `^2.48.1`, `dompurify` `^3.2.4`, `livekit-client` `^2.9.2`, `socket.io-client` `^4.8.1` |
| **Backend** | Node.js `>=20.0.0`, Express `^4.21.2`, Socket.io `^4.8.1`, Zod `^3.24.1`, Helmet `^8.0.0`, `cors`, `express-rate-limit` `^7.5.0`, Multer `^2.0.0`, Nodemailer `^8.0.5`, `livekit-server-sdk` `^2.9.1`, `@supabase/supabase-js` `^2.48.1` |
| **Database, Auth & Storage** | Supabase PostgreSQL with Row Level Security (RLS), Supabase Auth JWT verification, Private Supabase Storage (`vyra-meeting-assets`) |
| **Real-Time Media** | LiveKit SFU (optional) + WebRTC (`DTLS-SRTP`) with Socket.io signaling fallback |
| **AI & Email** | Google Gemini API / OpenAI API (+ extractive fallback), Resend HTTPS API / SMTP via Nodemailer |
| **Testing** | Node.js built-in test runner (`node --test`) + Supertest `^7.0.0` |

---

## 11. Application Architecture

- **Decoupled SPA + API/WebSocket Server:**
  - The Vite SPA (`frontend/`) handles client-side routing (`createRouter`), Supabase session bootstrapping, device previews, WebRTC/LiveKit media, and Canvas drawing.
  - The Express + Socket.io server (`backend/`) verifies Supabase Bearer JWTs on every protected route and socket handshake (`verifySupabaseToken`), validates payloads with Zod, enforces room membership (`assertMeetingMember`), and runs all sensitive operations (OAuth secret exchange, password reset token hashing, email delivery, AI calls, TeamFlow token encryption, and signed storage URL generation).
- **Deployment Topology:** Static frontend on **Vercel** (`frontend/vercel.json`) communicating over HTTPS/WSS with the Node.js backend on **Render** (`render.yaml`), backed by **Supabase** and optional **LiveKit Cloud**.

---

## 12. Actual Project Folder Structure

```text
code-alpha-Real-Time-Communication-App/
├── backend/
│   ├── src/
│   │   ├── config/          # env.js, supabase.js
│   │   ├── middleware/      # auth.js, validate.js, rateLimit.js, errorHandler.js
│   │   ├── routes/          # auth, chat, dashboard, files, health, history, intelligence, meetings, profile, teamflow, whiteboard
│   │   ├── services/        # ai.service.js, email.service.js, livekit.service.js, meeting.service.js, oauth.service.js, teamflow.service.js
│   │   ├── sockets/         # index.js (authenticated Socket.io signaling, waiting room, chat, whiteboard)
│   │   ├── utils/           # crypto.js (AES-256-GCM, SHA-256, HMAC, meeting codes)
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/               # phase1.test.js .. phase6.test.js, auth_whiteboard.test.js
│   ├── .env.example
│   ├── package.json
│   └── package-lock.json
├── frontend/
│   ├── src/
│   │   ├── components/      # Icons.js, Layout.js, Modal.js, RoomChatAndFiles.js, RoomIntelligence.js, Whiteboard.js
│   │   ├── core/            # api.js, mediaTransport.js, router.js, sanitize.js, socket.js, store.js, supabase.js, toast.js
│   │   ├── pages/           # LandingPage, LoginPage, RegisterPage, ForgotPasswordPage, ResetPasswordPage, OAuthCallbackPage, DashboardPage, CreateJoinPage, MeetingRoomPage, ReportPage, HistoryPage, TeamFlowPage, ProfilePage
│   │   ├── styles/          # tokens.css, base.css, layout.css, components.css, pages.css
│   │   └── main.js
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── vercel.json
│   └── vite.config.js
├── supabase/
│   ├── migrations/
│   │   ├── 001_vyra_schema.sql
│   │   ├── 002_grants.sql
│   │   └── 003_auth_security.sql
│   └── README.md
├── docs/
│   ├── DEPLOYMENT.md
│   └── SECURITY.md
├── .gitignore
├── README.md
└── render.yaml
```

---

## 13. Prerequisites

- **Node.js:** `>= 20.0.0` and `npm`
- **Supabase Project:** Free or paid project at [supabase.com](https://supabase.com)
- **Optional Services (for full feature coverage):**
  - **Google Cloud Console OAuth 2.0 Web Client** (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) for **Continue with Google**
  - **Resend API** (`RESEND_API_KEY`) or **SMTP credentials** (e.g., Gmail App Password) for **Forgot Password** email delivery
  - **LiveKit Cloud** (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) for SFU media routing
  - **Gemini** (`GEMINI_API_KEY`) or **OpenAI** (`OPENAI_API_KEY`) for LLM-generated Meeting Intelligence
  - **TeamFlow AI** backend (`http://127.0.0.1:8000` locally or deployed URL) for task export

---

## 14. Windows PowerShell Installation Instructions

```powershell
# 1. Clone and enter the repository
cd code-alpha-Real-Time-Communication-App

# 2. Install backend dependencies
cd backend
npm.cmd install
Copy-Item .env.example .env

# 3. Install frontend dependencies
cd ..\frontend
npm.cmd install
Copy-Item .env.example .env
```

---

## 15. Frontend & Backend Startup Commands

Open two PowerShell terminals from the repository root:

**Terminal 1 — Backend (`http://localhost:4000`):**
```powershell
cd backend
npm.cmd run dev
```
- Health check: `http://localhost:4000/api/health`

**Terminal 2 — Frontend (`http://localhost:5173`):**
```powershell
cd frontend
npm.cmd run dev
```
- Open in browser: `http://localhost:5173` *(Vite proxies `/api` and `/socket.io` to `http://localhost:4000` via [vite.config.js](./frontend/vite.config.js)).*

---

## 16. Database Setup & Migration Instructions

Open your **Supabase Dashboard → SQL Editor** and execute the three migration files in order:

1. [001_vyra_schema.sql](./supabase/migrations/001_vyra_schema.sql) — creates all core tables (`profiles`, `meetings`, `meeting_participants`, `meeting_invitations`, `chat_messages`, `shared_files`, `whiteboard_sessions`, `transcript_segments`, `meeting_notes`, `meeting_summaries`, `meeting_decisions`, `action_items`, `teamflow_connections`, `external_task_references`), RLS policies, `is_meeting_member()`, `handle_new_user()`, and the private `vyra-meeting-assets` Storage bucket.
2. [002_grants.sql](./supabase/migrations/002_grants.sql) — ensures `service_role` / `authenticated` schema privileges and revokes direct client `SELECT` on `teamflow_connections.encrypted_access_token`.
3. [003_auth_security.sql](./supabase/migrations/003_auth_security.sql) — creates `public.password_reset_tokens` (service-role only) and updates `handle_new_user()` for Google OAuth metadata (`name`, `avatar_url`, `picture`).

---

## 17. Environment-Variable Configuration

### Backend (`backend/.env` — never commit `.env`)
See [backend/.env.example](./backend/.env.example) for all keys and placeholder formats:

- **Server & Origins:** `NODE_ENV`, `PORT`, `CORS_ORIGIN`, `FRONTEND_URL`, `BACKEND_URL`
- **Supabase:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`
- **Cryptography:** `ENCRYPTION_KEY` (32-byte hex/base64 secret for AES-256-GCM TeamFlow token encryption & OAuth HMAC state)
- **Google OAuth:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
- **Email Delivery:** `EMAIL_PROVIDER` (`resend` or `smtp`), `EMAIL_FROM`, `RESEND_API_KEY` or (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`), `PASSWORD_RESET_TOKEN_TTL_MINUTES`
- **Media (Optional):** `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL`
- **AI & TeamFlow (Optional):** `AI_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `TEAMFLOW_DEFAULT_BASE_URL`

### Frontend (`frontend/.env`)
See [frontend/.env.example](./frontend/.env.example):
- `VITE_API_BASE_URL` (e.g., `http://localhost:4000` locally or `https://<your-vyra-backend>.onrender.com` on Vercel)
- Optional `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (also served safely by `GET /api/config`)

---

## 18. Authentication & Security Architecture

- **Server-Side JWT Verification:** Protected routes and Socket.io connections verify Supabase Bearer JWTs via `supabaseAdmin.auth.getUser(token)`.
- **PostgreSQL Row Level Security:** Tables restrict client access via `auth.uid()` and `public.is_meeting_member()`.
- **Password Reset Hardening:** Tokens are 32-byte random values stored strictly as SHA-256 hashes, scoped by expiry, atomically claimed as single-use, rate-limited (`forgotPasswordLimiter`), non-enumerating, and refuse `localhost` links when `NODE_ENV=production`.
- **Google OAuth Hardening:** Enforces `email_verified === true`, HMAC-SHA256 `state`, `HttpOnly; SameSite=Lax` nonce cookies, single-use replay tracking, open-redirect sanitization, and single-use fragment exchange codes.
- **Additional Controls:** Helmet headers, Zod input validation, DOMPurify/HTML escaping, 20 MB MIME-restricted uploads in private storage, AES-256-GCM encryption for TeamFlow tokens, and `DTLS-SRTP` WebRTC media encryption. See [docs/SECURITY.md](./docs/SECURITY.md) for full details and transport scope.

---

## 19. AI Provider & External API Configuration

- **AI Intelligence:** Set `AI_PROVIDER=gemini` with `GEMINI_API_KEY` (or `AI_PROVIDER=openai` with `OPENAI_API_KEY`). Without keys, VYRA uses `buildExtractiveFallback()`.
- **Google Cloud Console & Email Setup:** Follow step-by-step instructions in [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).
- **Testing & Build Verification Commands:**
  ```powershell
  # Backend unit and Supertest API suite
  cd backend
  npm.cmd test

  # Frontend production bundle check
  cd ..\frontend
  npm.cmd run build
  ```

---

## 20. Troubleshooting Common Setup Issues

- **`EMAIL_NOT_CONFIGURED` (503) on Forgot Password:** Set `RESEND_API_KEY` + `EMAIL_FROM` or `SMTP_HOST` + `SMTP_USER` + `SMTP_PASS` + `EMAIL_FROM` in `backend/.env` and restart the backend.
- **`MIGRATION_REQUIRED` (503) on Forgot Password:** Run [003_auth_security.sql](./supabase/migrations/003_auth_security.sql) in the Supabase SQL Editor.
- **Google OAuth `Access blocked` in Testing mode:** Add your test Gmail address under **Google Cloud Console → Google Auth Platform → Audience → Test users**, and verify `http://localhost:4000/api/auth/google/callback` matches **Authorized redirect URIs**.
- **TeamFlow AI `Unable to reach TeamFlow AI at http://127.0.0.1:8000`:** Start the TeamFlow AI FastAPI backend on port `8000` (or enter its deployed URL).
- **`permission denied for table ...` in Supabase:** Run [002_grants.sql](./supabase/migrations/002_grants.sql) in the Supabase SQL Editor.

---

## 21. Planned Future Improvements

- *(Planned)* Persistent standalone personal whiteboards outside meeting rooms.
- *(Planned)* Automated meeting recording storage and server-side Whisper transcription pipeline beyond browser Web Speech API.
- *(Planned)* Frontend automated end-to-end Playwright test suite integrated into CI.

---

## 22. Project & Internship Information

Developed as part of the **CodeAlpha Full Stack Development Internship** (`code-alpha-Real-Time-Communication-App`).
