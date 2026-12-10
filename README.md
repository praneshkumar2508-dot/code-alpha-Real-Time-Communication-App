# VYRA — Meet. Collaborate. Execute.

**VYRA** is a full-stack, AI-powered real-time collaboration and meeting intelligence workspace designed with a clean **Swiss Modern** interface. It unifies multi-user video conferencing, screen sharing, synchronized collaborative whiteboarding, private file sharing, consent-gated AI Meeting Intelligence, and direct workflow integration with **TeamFlow AI**.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Problem Statement](#2-problem-statement)
3. [What VYRA Solves](#3-what-vyra-solves)
4. [Real-World Usage Workflow](#4-real-world-usage-workflow)
5. [Core Features Implemented](#5-core-features-implemented)
6. [AI-Powered Features Implemented](#6-ai-powered-features-implemented)
7. [Language Bridge (Live Translation & Subtitles)](#7-language-bridge-live-translation--subtitles)
8. [Campus Connect AI Practical Walkthrough & Projects](#8-campus-connect-ai-practical-walkthrough--projects)
9. [External Workflow Integration (TeamFlow AI)](#9-external-workflow-integration-teamflow-ai)
10. [What Makes VYRA Different](#10-what-makes-vyra-different)
11. [Target Users & Real-World Use Cases](#11-target-users--real-world-use-cases)
12. [Verified Technology Stack](#12-verified-technology-stack)
13. [Application Architecture](#13-application-architecture)
14. [Project Folder Structure & Direct File Links](#14-project-folder-structure--direct-file-links)
15. [Prerequisites](#15-prerequisites)
16. [Windows PowerShell Installation Instructions](#16-windows-powershell-installation-instructions)
17. [Frontend & Backend Startup Commands](#17-frontend--backend-startup-commands)
18. [Database Setup & Migration Instructions](#18-database-setup--migration-instructions)
19. [Environment-Variable Configuration](#19-environment-variable-configuration)
20. [Authentication & Security Architecture](#20-authentication--security-architecture)
21. [AI Provider & External API Configuration](#21-ai-provider--external-api-configuration)
22. [Troubleshooting Common Setup Issues](#22-troubleshooting-common-setup-issues)
23. [Planned Future Improvements](#23-planned-future-improvements)
24. [Project & Internship Information](#24-project--internship-information)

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

- **Structured Meeting Lifecycle:** Pre-meeting device & permission lobby ([CreateJoinPage.js](./frontend/src/pages/CreateJoinPage.js)), access policies (`approval_required`, `invite_only`, `link`), waiting room admission, host moderation (`mute`, `remove`, `promote`, `end`), and post-meeting Intelligence Reports ([ReportPage.js](./frontend/src/pages/ReportPage.js)).
- **Persistent Collaboration Workspace:** Real-time Socket.io chat ([RoomChatAndFiles.js](./frontend/src/components/RoomChatAndFiles.js)), synchronized `1280x720` Canvas whiteboard with database stroke persistence and PNG snapshots ([Whiteboard.js](./frontend/src/components/Whiteboard.js), [whiteboard.routes.js](./backend/src/routes/whiteboard.routes.js)), and a private Supabase Storage file vault ([files.routes.js](./backend/src/routes/files.routes.js)) using short-lived signed URLs.
- **Consent-Gated AI Meeting Intelligence:** Host-controlled and participant-consented transcription combined with meeting notes/bookmarks ([RoomIntelligence.js](./frontend/src/components/RoomIntelligence.js)), processed server-side via Google Gemini or OpenAI ([ai.service.js](./backend/src/services/ai.service.js), with a deterministic extractive fallback when no AI key is configured).
- **Human-in-the-Loop Workflow Bridge:** AI-extracted decisions and action items remain drafts until a user edits, approves, maps TeamFlow AI project members, and explicitly confirms task creation ([teamflow.routes.js](./backend/src/routes/teamflow.routes.js)).

---

## 4. Real-World Usage Workflow

1. **Authenticate (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/auth/callback`):**
   Sign up or sign in with email/password ([LoginPage.js](./frontend/src/pages/LoginPage.js), [RegisterPage.js](./frontend/src/pages/RegisterPage.js)), reset forgotten passwords via single-use email links ([ForgotPasswordPage.js](./frontend/src/pages/ForgotPasswordPage.js), [ResetPasswordPage.js](./frontend/src/pages/ResetPasswordPage.js)), or authenticate via **Continue with Google** ([OAuthCallbackPage.js](./frontend/src/pages/OAuthCallbackPage.js)).
2. **Workspace Dashboard (`/dashboard`):**
   Review meeting metrics (`Total Meetings`, `Active & Upcoming`, `Completed Reports`, `Action Items Tracked`), pending invitations, recent reports, and TeamFlow AI connection status ([DashboardPage.js](./frontend/src/pages/DashboardPage.js), [dashboard.routes.js](./backend/src/routes/dashboard.routes.js)).
3. **Create or Join Meeting Lobby (`/meetings`, `/join`):**
   Test camera, microphone input level, and device selection; create an instant or scheduled meeting with an access policy and optional email invitations; or validate a meeting code (`XXX-XXX-XXX`) / URL and enter the waiting room ([CreateJoinPage.js](./frontend/src/pages/CreateJoinPage.js), [meetings.routes.js](./backend/src/routes/meetings.routes.js)).
4. **Live Meeting Room (`/room/:id`):**
   Collaborate via LiveKit SFU or WebRTC peer fallback ([mediaTransport.js](./frontend/src/core/mediaTransport.js)), share screens, toggle the synchronized **Whiteboard**, send real-time chat messages, share files (up to 20 MB), toggle consented live captions, and save bookmarked meeting notes ([MeetingRoomPage.js](./frontend/src/pages/MeetingRoomPage.js)).
5. **Meeting Intelligence Report & TeamFlow Execution (`/reports/:id`, `/teamflow`, `/history`):**
   Generate an executive summary, confirm suggested decisions, edit and approve action items ([ReportPage.js](./frontend/src/pages/ReportPage.js)), connect your TeamFlow AI account ([TeamFlowPage.js](./frontend/src/pages/TeamFlowPage.js)), map assignees, confirm task creation, sync live task statuses, and search archived sessions in **Meeting History** ([HistoryPage.js](./frontend/src/pages/HistoryPage.js)).

---

## 5. Core Features Implemented

- **Authentication & Account Security ([auth.routes.js](./backend/src/routes/auth.routes.js)):**
  - Supabase Auth email/password registration, login, token refresh, confirmation email resend, and sign-out.
  - Real **Forgot Password / Reset Password** workflow using cryptographically random, SHA-256-hashed, time-limited, single-use tokens stored in PostgreSQL ([003_auth_security.sql](./supabase/migrations/003_auth_security.sql)) and delivered via Resend or SMTP ([email.service.js](./backend/src/services/email.service.js)).
  - Real **Continue with Google** OAuth 2.0 Authorization Code flow ([oauth.service.js](./backend/src/services/oauth.service.js)) with HMAC-signed `state`, `HttpOnly` CSRF nonce cookie, verified-email check, safe account linking, and single-use hash-fragment exchange codes.
- **Meeting & Room Controls ([meetings.routes.js](./backend/src/routes/meetings.routes.js), [meeting.service.js](./backend/src/services/meeting.service.js)):**
  - Instant and scheduled meetings with unique `XXX-XXX-XXX` meeting codes.
  - Access policies (`approval_required`, `invite_only`, `link`), waiting room queue with real-time Socket.io admission/denial notifications, and host controls (`mute`, `remove`, `promote`, `end`).
- **Real-Time Media & Screen Sharing ([livekit.service.js](./backend/src/services/livekit.service.js), [sockets/index.js](./backend/src/sockets/index.js)):**
  - LiveKit SFU (`livekit-client` + `livekit-server-sdk`) when configured, with Socket.io WebRTC mesh signaling fallback and STUN/TURN configuration.
  - Active speaker detection and screen-share stage view.
- **Collaborative Whiteboard ([Whiteboard.js](./frontend/src/components/Whiteboard.js), [whiteboard.routes.js](./backend/src/routes/whiteboard.routes.js)):**
  - Responsive `1280x720` Canvas API workspace supporting mouse and touch input (`PointerEvents`), freehand pen, line, rectangle, circle, modal text annotation, eraser, preset color swatches + custom picker, adjustable brush size (`2px–32px`), undo, confirmation-gated clear, PNG export, real-time Socket.io stroke sync, and persistence to PostgreSQL + private Supabase Storage snapshots.
- **Real-Time Chat & Private File Vault ([chat.routes.js](./backend/src/routes/chat.routes.js), [files.routes.js](./backend/src/routes/files.routes.js)):**
  - Persistent room chat over REST + Socket.io.
  - 20 MB MIME-allowlisted file uploads stored in private Supabase Storage (`vyra-meeting-assets`) with filename sanitization and 120-second signed download URLs.
- **Live Language Translation & Subtitles ([LiveSubtitles.js](./frontend/src/components/LiveSubtitles.js), [translation.service.js](./backend/src/services/translation.service.js)):**
  - Accessible directly from the meeting room controls bar (`Subtitles`), supporting English (`en`), Tamil (`ta`), and Hindi (`hi`) with an extensible language registry ([languages.js](./frontend/src/core/languages.js)).
  - Uses browser Web Speech API (`SpeechRecognition`) on explicit user action (raw audio is never stored), translates utterances server-side via Google Cloud Translation API v2, custom translation endpoint, Gemini, or OpenAI, displays Original + Translated subtitles + Speaker name + adjustable text size (`sm` / `md` / `lg`), and surfaces explicit `503 TRANSLATION_NOT_CONFIGURED` feedback when keys are missing.
- **Projects, Task Tracking & Campus Connect AI Practical Walkthrough ([ProjectsPage.js](./frontend/src/pages/ProjectsPage.js), [WalkthroughPage.js](./frontend/src/pages/WalkthroughPage.js), [projects.routes.js](./backend/src/routes/projects.routes.js), [walkthrough.routes.js](./backend/src/routes/walkthrough.routes.js)):**
  - First-time **Campus Connect AI** guided workflow (Start, Exit/Dismiss, and duplicate-free Restart) backed by real PostgreSQL records (`vyra_projects`, `vyra_project_members`, `vyra_project_tasks`, `walkthrough_progress`) isolated via `is_walkthrough = true`.
  - Covers project & sample team setup, planning meeting with 4 agenda topics + notes + whiteboard, editable persistent decisions, individual member task assignment, structured summary generation, task progress tracking (`TODO` / `IN_PROGRESS` / `COMPLETED`), follow-up review meeting, and completion actions.
- **Meeting History & Profile Settings ([history.routes.js](./backend/src/routes/history.routes.js), [profile.routes.js](./backend/src/routes/profile.routes.js), [ProfilePage.js](./frontend/src/pages/ProfilePage.js)):**
  - Full-text client/server search and status filtering across archived meetings, summaries, decisions, files, whiteboard snapshots, and synced TeamFlow tasks.
  - Editable profile details and default mic/camera/transcription consent preferences.
- **Swiss Modern Cinematic Opening Sequence ([OpeningExperience.js](./frontend/src/components/OpeningExperience.js), [vyra-opening-hero.webp](./frontend/public/vyra-opening-hero.webp)):**
  - Non-blocking `~3.4s` studio orbital opening animation displayed once per fresh browser session (`sessionStorage`), with a keyboard-accessible **Skip intro** button, `Escape` shortcut, reduced-motion support, and smooth transition into the ready dashboard.

---

## 6. AI-Powered Features Implemented

- **Consent-Gated Live Transcription ([RoomIntelligence.js](./frontend/src/components/RoomIntelligence.js)):** Hosts enable transcription per room, and each participant explicitly grants or withdraws speech transcription consent before browser Web Speech API (`SpeechRecognition`) segments are persisted and broadcast.
- **Structured Meeting Intelligence ([intelligence.routes.js](./backend/src/routes/intelligence.routes.js), [ai.service.js](./backend/src/services/ai.service.js)):**
  - `POST /api/meetings/:id/intelligence/generate` sends grounded transcript segments, meeting notes/bookmarks, and recent chat highlights to **Google Gemini** (`gemini-2.5-flash` default) or **OpenAI** (`gpt-4o-mini` default) using strict JSON output prompts.
  - Automatically falls back to `buildExtractiveFallback()` when AI keys are absent or a provider call fails, extracting key points, candidate decisions, and candidate action items strictly from recorded meeting evidence.

---

## 7. Language Bridge (Live Translation & Subtitles)

VYRA enables real-time multilingual collaboration inside live meeting rooms without storing raw audio:

- **Meeting Room Controls & Speech Capture ([LiveSubtitles.js](./frontend/src/components/LiveSubtitles.js), [MeetingRoomPage.js](./frontend/src/pages/MeetingRoomPage.js)):**
  - Toggle **Subtitles** directly in the meeting room toolbar, choose spoken and display languages (**English**, **Tamil**, **Hindi** via [languages.js](./frontend/src/core/languages.js)), adjust subtitle text size (`Small` / `Medium` / `Large`), and optionally persist translated segments when host transcription is active.
  - Uses Chrome/Edge Web Speech API (`SpeechRecognition`) strictly on explicit user interaction, coordinates cleanly with [RoomIntelligence.js](./frontend/src/components/RoomIntelligence.js) to prevent microphone conflicts, and displays both **Original speech** and **Translated subtitle** with speaker attribution ([pages.css](./frontend/src/styles/pages.css)).
- **Backend Translation & Broadcast ([translation.service.js](./backend/src/services/translation.service.js), [intelligence.routes.js](./backend/src/routes/intelligence.routes.js)):**
  - `POST /api/meetings/:id/translate` and `POST /api/meetings/:id/subtitles` translate utterances server-side using `GOOGLE_TRANSLATE_API_KEY` (Google Cloud Translation v2), `TRANSLATION_API_URL`, `GEMINI_API_KEY`, or `OPENAI_API_KEY` ([env.js](./backend/src/config/env.js)) and broadcast `subtitle:utterance` over Socket.io ([sockets/index.js](./backend/src/sockets/index.js)).
  - Missing credentials return explicit `503 TRANSLATION_NOT_CONFIGURED` responses rather than simulated subtitles.

---

## 8. Campus Connect AI Practical Walkthrough & Projects

VYRA includes an interactive first-time **Campus Connect AI** practical project simulation alongside persistent **Projects & Tasks** management:

- **First-Time Entry & Isolation ([DashboardPage.js](./frontend/src/pages/DashboardPage.js), [Layout.js](./frontend/src/components/Layout.js), [main.js](./frontend/src/main.js)):**
  - Surfaces a dismissible **Campus Connect AI** intro banner on `/dashboard` (`walkthrough_progress` status `not_started`) and persistent navigation links to **Projects & Tasks** (`/projects`) and **Campus Connect AI** (`/walkthrough`).
  - Isolates sample walkthrough projects (`is_walkthrough = true`, unique `(owner_id, walkthrough_key)` index) from production meetings ([dashboard.routes.js](./backend/src/routes/dashboard.routes.js)) and stores sample team roles cleanly in `vyra_project_members` without creating fake `auth.users` ([004_language_and_walkthrough.sql](./supabase/migrations/004_language_and_walkthrough.sql)).
- **8-Step End-to-End Practical Workflow ([WalkthroughPage.js](./frontend/src/pages/WalkthroughPage.js), [walkthrough.routes.js](./backend/src/routes/walkthrough.routes.js)):**
  1. **Setup Project & Sample Team** (`POST /api/walkthrough/setup-project`)
  2. **Conduct Planning Meeting** (`POST /api/walkthrough/planning-meeting`) covering 4 agenda topics (*Student Registration*, *Campus Event Management*, *Student Communication*, *AI-Based Recommendations*) with persistent notes, embedded [Whiteboard.js](./frontend/src/components/Whiteboard.js), and live room link
  3. **Record Editable Decisions** (`POST /api/meetings/:id/decisions`, `PATCH /api/meetings/:id/decisions/:decisionId`)
  4. **Assign Individual Team Tasks** (`POST /api/projects/:id/tasks` in [projects.routes.js](./backend/src/routes/projects.routes.js))
  5. **End Meeting & Generate Grounded Summary** (`POST /api/walkthrough/planning-summary`, viewable in [ReportPage.js](./frontend/src/pages/ReportPage.js))
  6. **Track & Update Task Progress** (`TODO` / `IN_PROGRESS` / `COMPLETED` in both `/walkthrough` and [ProjectsPage.js](./frontend/src/pages/ProjectsPage.js))
  7. **Follow-Up Progress Review Meeting** (`POST /api/walkthrough/followup-meeting`)
  8. **Completion & Restart** without duplicate records (`POST /api/walkthrough/start` with `restart: true`)

---

## 9. External Workflow Integration (TeamFlow AI)

VYRA integrates directly with **TeamFlow AI**'s FastAPI `/api/v1` endpoints (`auth/login/json`, `projects`, `projects/:id/members`, `tasks`) via [teamflow.service.js](./backend/src/services/teamflow.service.js) and [teamflow.routes.js](./backend/src/routes/teamflow.routes.js):

- Users authorize their TeamFlow AI account on [TeamFlowPage.js](./frontend/src/pages/TeamFlowPage.js) (`/teamflow`); the returned TeamFlow JWT is encrypted at rest using **AES-256-GCM** (`ENCRYPTION_KEY` in [crypto.js](./backend/src/utils/crypto.js)) inside `public.teamflow_connections` (user passwords are never stored).
- SSRF validation (`normalizeBaseUrl()`) blocks cloud metadata hosts (`169.254.169.254`, `metadata.google.internal`) and restricts base URLs to `http:` / `https:`.
- Tasks are created **only** after explicit human confirmation (`confirm: true` checkbox), with duplicate-push prevention via `public.external_task_references` and live status synchronization (`GET /api/teamflow/meetings/:meetingId/tasks/sync`).
- *(Note: VYRA does not run autonomous background agents; AI outputs always pass through human review before external task creation.)*

---

## 10. What Makes VYRA Different

- **Grounded, Consent-First Intelligence:** Captures explicit participant consent and grounds summaries/decisions/tasks solely in recorded evidence, avoiding silent background recording or unreviewed task creation.
- **Real Persistence Across Artifacts:** Chats, files, whiteboard strokes/snapshots, notes, summaries, and external TeamFlow task links remain bound together in one searchable meeting report.
- **Swiss Modern Design System:** Built with a clean white and soft-grey palette ([tokens.css](./frontend/src/styles/tokens.css)), cobalt blue (`#1d4ed8`) accents, accessible contrast (`:focus-visible`, WCAG-aligned form borders, semantic badges), and zero heavy gradients or cluttered chrome.

---

## 11. Target Users & Real-World Use Cases

- **Software Engineering Teams:** Run sprint architecture syncs, sketch system diagrams on the whiteboard, confirm decisions, and push approved tasks directly into TeamFlow AI projects.
- **Product & Project Managers:** Conduct stakeholder reviews with controlled waiting rooms and export structured executive summaries and action items.
- **Remote & Hybrid Study/Capstone Teams:** Collaborate with video, screen sharing, shared notes, and file storage without losing post-call deliverables.

---

## 12. Verified Technology Stack

| Layer | Technologies Verified in Repository | Source Manifest |
| :--- | :--- | :--- |
| **Frontend** | Vanilla ES6+ Modules, Semantic HTML5, Layered CSS (`@layer`), Vite `^6.1.0`, `@supabase/supabase-js` `^2.48.1`, `dompurify` `^3.2.4`, `livekit-client` `^2.9.2`, `socket.io-client` `^4.8.1` | [frontend/package.json](./frontend/package.json) |
| **Backend** | Node.js `>=20.0.0`, Express `^4.21.2`, Socket.io `^4.8.1`, Zod `^3.24.1`, Helmet `^8.0.0`, `cors`, `express-rate-limit` `^7.5.0`, Multer `^2.0.0`, Nodemailer `^8.0.5`, `livekit-server-sdk` `^2.9.1`, `@supabase/supabase-js` `^2.48.1` | [backend/package.json](./backend/package.json) |
| **Database, Auth & Storage** | Supabase PostgreSQL with Row Level Security (RLS), Supabase Auth JWT verification, Private Supabase Storage (`vyra-meeting-assets`) | [001_vyra_schema.sql](./supabase/migrations/001_vyra_schema.sql) |
| **Real-Time Media** | LiveKit SFU (optional) + WebRTC (`DTLS-SRTP`) with Socket.io signaling fallback | [livekit.service.js](./backend/src/services/livekit.service.js) |
| **AI & Email** | Google Gemini API / OpenAI API (+ extractive fallback), Resend HTTPS API / SMTP via Nodemailer | [ai.service.js](./backend/src/services/ai.service.js), [email.service.js](./backend/src/services/email.service.js) |
| **Testing** | Node.js built-in test runner (`node --test`) + Supertest `^7.0.0` | [backend/tests/](./backend/tests) |

---

## 13. Application Architecture

- **Decoupled SPA + API/WebSocket Server:**
  - The Vite SPA ([frontend/src/main.js](./frontend/src/main.js)) handles client-side routing ([router.js](./frontend/src/core/router.js)), Supabase session bootstrapping ([supabase.js](./frontend/src/core/supabase.js)), device previews, WebRTC/LiveKit media ([mediaTransport.js](./frontend/src/core/mediaTransport.js)), and Canvas drawing.
  - The Express + Socket.io server ([app.js](./backend/src/app.js), [server.js](./backend/src/server.js)) verifies Supabase Bearer JWTs on every protected route and socket handshake ([auth.js](./backend/src/middleware/auth.js)), validates payloads with Zod ([validate.js](./backend/src/middleware/validate.js)), enforces room membership ([meeting.service.js](./backend/src/services/meeting.service.js)), and runs all sensitive operations server-side.
- **Deployment Topology:** Static frontend on **Vercel** ([vercel.json](./frontend/vercel.json)) communicating over HTTPS/WSS with the Node.js backend on **Render** ([render.yaml](./render.yaml)), backed by **Supabase** and optional **LiveKit Cloud**.

---

## 14. Project Folder Structure & Direct File Links

### Directory Tree

```text
code-alpha-Real-Time-Communication-App/
├── backend/
│   ├── src/
│   │   ├── config/          # env.js, supabase.js
│   │   ├── middleware/      # auth.js, validate.js, rateLimit.js, errorHandler.js
│   │   ├── routes/          # auth, chat, dashboard, files, health, history, intelligence, meetings, profile, projects, teamflow, walkthrough, whiteboard
│   │   ├── services/        # ai.service.js, email.service.js, livekit.service.js, meeting.service.js, oauth.service.js, teamflow.service.js, translation.service.js
│   │   ├── sockets/         # index.js
│   │   ├── utils/           # crypto.js
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/               # phase1.test.js .. phase6.test.js, auth_whiteboard.test.js, language_walkthrough.test.js
│   ├── .env.example
│   ├── package.json
│   └── package-lock.json
├── frontend/
│   ├── public/              # vyra-opening-hero.webp, vyra-opening-hero.jpg
│   ├── src/
│   │   ├── components/      # Icons.js, Layout.js, LiveSubtitles.js, Modal.js, OpeningExperience.js, RoomChatAndFiles.js, RoomIntelligence.js, Whiteboard.js
│   │   ├── core/            # api.js, languages.js, mediaTransport.js, router.js, sanitize.js, socket.js, store.js, supabase.js, toast.js
│   │   ├── pages/           # Landing, Login, Register, ForgotPassword, ResetPassword, OAuthCallback, Dashboard, CreateJoin, MeetingRoom, Projects, Walkthrough, Report, History, TeamFlow, Profile
│   │   ├── styles/          # tokens.css, base.css, layout.css, components.css, pages.css
│   │   └── main.js
│   ├── tests/               # opening.test.js
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── vercel.json
│   └── vite.config.js
├── supabase/
│   ├── migrations/          # 001_vyra_schema.sql, 002_grants.sql, 003_auth_security.sql, 004_language_and_walkthrough.sql
│   └── README.md
├── docs/                    # DEPLOYMENT.md, SECURITY.md
├── .gitignore
├── README.md
└── render.yaml
```

### Quick File Locator

| Area | Direct File Links |
| :--- | :--- |
| **Backend Entry & Config** | [server.js](./backend/src/server.js) · [app.js](./backend/src/app.js) · [env.js](./backend/src/config/env.js) · [supabase.js](./backend/src/config/supabase.js) · [crypto.js](./backend/src/utils/crypto.js) |
| **Backend Middleware** | [auth.js](./backend/src/middleware/auth.js) · [validate.js](./backend/src/middleware/validate.js) · [rateLimit.js](./backend/src/middleware/rateLimit.js) · [errorHandler.js](./backend/src/middleware/errorHandler.js) |
| **Backend Routes** | [auth.routes.js](./backend/src/routes/auth.routes.js) · [meetings.routes.js](./backend/src/routes/meetings.routes.js) · [whiteboard.routes.js](./backend/src/routes/whiteboard.routes.js) · [chat.routes.js](./backend/src/routes/chat.routes.js) · [files.routes.js](./backend/src/routes/files.routes.js) · [intelligence.routes.js](./backend/src/routes/intelligence.routes.js) · [projects.routes.js](./backend/src/routes/projects.routes.js) · [walkthrough.routes.js](./backend/src/routes/walkthrough.routes.js) · [teamflow.routes.js](./backend/src/routes/teamflow.routes.js) · [dashboard.routes.js](./backend/src/routes/dashboard.routes.js) · [history.routes.js](./backend/src/routes/history.routes.js) · [profile.routes.js](./backend/src/routes/profile.routes.js) · [health.routes.js](./backend/src/routes/health.routes.js) |
| **Backend Services & Sockets** | [oauth.service.js](./backend/src/services/oauth.service.js) · [email.service.js](./backend/src/services/email.service.js) · [ai.service.js](./backend/src/services/ai.service.js) · [translation.service.js](./backend/src/services/translation.service.js) · [livekit.service.js](./backend/src/services/livekit.service.js) · [meeting.service.js](./backend/src/services/meeting.service.js) · [teamflow.service.js](./backend/src/services/teamflow.service.js) · [sockets/index.js](./backend/src/sockets/index.js) |
| **Backend Tests** | [phase1.test.js](./backend/tests/phase1.test.js) · [phase2.test.js](./backend/tests/phase2.test.js) · [phase3.test.js](./backend/tests/phase3.test.js) · [phase4.test.js](./backend/tests/phase4.test.js) · [phase5.test.js](./backend/tests/phase5.test.js) · [phase6.test.js](./backend/tests/phase6.test.js) · [auth_whiteboard.test.js](./backend/tests/auth_whiteboard.test.js) · [language_walkthrough.test.js](./backend/tests/language_walkthrough.test.js) |
| **Frontend Core** | [index.html](./frontend/index.html) · [main.js](./frontend/src/main.js) · [router.js](./frontend/src/core/router.js) · [api.js](./frontend/src/core/api.js) · [languages.js](./frontend/src/core/languages.js) · [supabase.js](./frontend/src/core/supabase.js) · [socket.js](./frontend/src/core/socket.js) · [store.js](./frontend/src/core/store.js) · [mediaTransport.js](./frontend/src/core/mediaTransport.js) · [sanitize.js](./frontend/src/core/sanitize.js) · [toast.js](./frontend/src/core/toast.js) |
| **Frontend Pages** | [LandingPage.js](./frontend/src/pages/LandingPage.js) · [LoginPage.js](./frontend/src/pages/LoginPage.js) · [RegisterPage.js](./frontend/src/pages/RegisterPage.js) · [ForgotPasswordPage.js](./frontend/src/pages/ForgotPasswordPage.js) · [ResetPasswordPage.js](./frontend/src/pages/ResetPasswordPage.js) · [OAuthCallbackPage.js](./frontend/src/pages/OAuthCallbackPage.js) · [DashboardPage.js](./frontend/src/pages/DashboardPage.js) · [CreateJoinPage.js](./frontend/src/pages/CreateJoinPage.js) · [MeetingRoomPage.js](./frontend/src/pages/MeetingRoomPage.js) · [ProjectsPage.js](./frontend/src/pages/ProjectsPage.js) · [WalkthroughPage.js](./frontend/src/pages/WalkthroughPage.js) · [ReportPage.js](./frontend/src/pages/ReportPage.js) · [HistoryPage.js](./frontend/src/pages/HistoryPage.js) · [TeamFlowPage.js](./frontend/src/pages/TeamFlowPage.js) · [ProfilePage.js](./frontend/src/pages/ProfilePage.js) |
| **Frontend Components & CSS** | [Layout.js](./frontend/src/components/Layout.js) · [OpeningExperience.js](./frontend/src/components/OpeningExperience.js) · [Whiteboard.js](./frontend/src/components/Whiteboard.js) · [LiveSubtitles.js](./frontend/src/components/LiveSubtitles.js) · [RoomChatAndFiles.js](./frontend/src/components/RoomChatAndFiles.js) · [RoomIntelligence.js](./frontend/src/components/RoomIntelligence.js) · [Modal.js](./frontend/src/components/Modal.js) · [Icons.js](./frontend/src/components/Icons.js) · [tokens.css](./frontend/src/styles/tokens.css) · [base.css](./frontend/src/styles/base.css) · [layout.css](./frontend/src/styles/layout.css) · [components.css](./frontend/src/styles/components.css) · [pages.css](./frontend/src/styles/pages.css) |
| **Frontend Assets & Tests** | [vyra-opening-hero.webp](./frontend/public/vyra-opening-hero.webp) · [vyra-opening-hero.jpg](./frontend/public/vyra-opening-hero.jpg) · [opening.test.js](./frontend/tests/opening.test.js) |
| **Database, Docs & Deploy** | [001_vyra_schema.sql](./supabase/migrations/001_vyra_schema.sql) · [002_grants.sql](./supabase/migrations/002_grants.sql) · [003_auth_security.sql](./supabase/migrations/003_auth_security.sql) · [004_language_and_walkthrough.sql](./supabase/migrations/004_language_and_walkthrough.sql) · [supabase/README.md](./supabase/README.md) · [DEPLOYMENT.md](./docs/DEPLOYMENT.md) · [SECURITY.md](./docs/SECURITY.md) · [render.yaml](./render.yaml) · [vercel.json](./frontend/vercel.json) · [vite.config.js](./frontend/vite.config.js) · [.gitignore](./.gitignore) |

---

## 15. Prerequisites

- **Node.js:** `>= 20.0.0` and `npm`
- **Supabase Project:** Free or paid project at [supabase.com](https://supabase.com)
- **Optional Services (for full feature coverage):**
  - **Google Cloud Console OAuth 2.0 Web Client** (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) for **Continue with Google**
  - **Resend API** (`RESEND_API_KEY`) or **SMTP credentials** (e.g., Gmail App Password) for **Forgot Password** email delivery
  - **LiveKit Cloud** (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) for SFU media routing
  - **Gemini** (`GEMINI_API_KEY`) or **OpenAI** (`OPENAI_API_KEY`) for LLM-generated Meeting Intelligence
  - **TeamFlow AI** backend (`http://127.0.0.1:8000` locally or deployed URL) for task export

---

## 16. Windows PowerShell Installation Instructions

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

## 17. Frontend & Backend Startup Commands

Open two PowerShell terminals from the repository root:

**Terminal 1 — Backend (`http://localhost:4000`):**
```powershell
cd backend
npm.cmd run dev
```
- Health check: `http://localhost:4000/api/health` ([health.routes.js](./backend/src/routes/health.routes.js))

**Terminal 2 — Frontend (`http://localhost:5173`):**
```powershell
cd frontend
npm.cmd run dev
```
- Open in browser: `http://localhost:5173` *(Vite proxies `/api` and `/socket.io` to `http://localhost:4000` via [vite.config.js](./frontend/vite.config.js)).*

---

## 18. Database Setup & Migration Instructions

Open your **Supabase Dashboard → SQL Editor** and execute the three migration files in order (see [supabase/README.md](./supabase/README.md)):

1. [001_vyra_schema.sql](./supabase/migrations/001_vyra_schema.sql) — creates all core tables (`profiles`, `meetings`, `meeting_participants`, `meeting_invitations`, `chat_messages`, `shared_files`, `whiteboard_sessions`, `transcript_segments`, `meeting_notes`, `meeting_summaries`, `meeting_decisions`, `action_items`, `teamflow_connections`, `external_task_references`), RLS policies, `is_meeting_member()`, `handle_new_user()`, and the private `vyra-meeting-assets` Storage bucket.
2. [002_grants.sql](./supabase/migrations/002_grants.sql) — ensures `service_role` / `authenticated` schema privileges and revokes direct client `SELECT` on `teamflow_connections.encrypted_access_token`.
3. [003_auth_security.sql](./supabase/migrations/003_auth_security.sql) — creates `public.password_reset_tokens` (service-role only) and updates `handle_new_user()` for Google OAuth metadata (`name`, `avatar_url`, `picture`).
4. [004_language_and_walkthrough.sql](./supabase/migrations/004_language_and_walkthrough.sql) — adds `vyra_projects`, `vyra_project_members`, `vyra_project_tasks`, `walkthrough_progress`, unique walkthrough isolation index, `transcript_segments` language columns, `meeting_decisions` ownership/date columns, and RLS/grants.

---

## 19. Environment-Variable Configuration

### Backend (`backend/.env` — never commit `.env`)
See [backend/.env.example](./backend/.env.example) for all keys and placeholder formats:

- **Server & Origins:** `NODE_ENV`, `PORT`, `CORS_ORIGIN`, `FRONTEND_URL`, `BACKEND_URL`
- **Supabase:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`
- **Cryptography:** `ENCRYPTION_KEY` (32-byte hex/base64 secret for AES-256-GCM TeamFlow token encryption & OAuth HMAC state)
- **Google OAuth:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
- **Email Delivery:** `EMAIL_PROVIDER` (`resend` or `smtp`), `EMAIL_FROM`, `RESEND_API_KEY` or (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`), `PASSWORD_RESET_TOKEN_TTL_MINUTES`
- **Media (Optional):** `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL`
- **AI, Translation & TeamFlow (Optional):** `AI_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `GOOGLE_TRANSLATE_API_KEY`, `TRANSLATION_API_URL`, `TRANSLATION_API_KEY`, `TEAMFLOW_DEFAULT_BASE_URL`

### Frontend (`frontend/.env`)
See [frontend/.env.example](./frontend/.env.example):
- `VITE_API_BASE_URL` (e.g., `http://localhost:4000` locally or `https://<your-vyra-backend>.onrender.com` on Vercel)
- Optional `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (also served safely by `GET /api/config`)

---

## 20. Authentication & Security Architecture

- **Server-Side JWT Verification:** Protected routes and Socket.io connections verify Supabase Bearer JWTs via `supabaseAdmin.auth.getUser(token)` ([auth.js](./backend/src/middleware/auth.js)).
- **PostgreSQL Row Level Security:** Tables restrict client access via `auth.uid()` and `public.is_meeting_member()` ([001_vyra_schema.sql](./supabase/migrations/001_vyra_schema.sql)).
- **Password Reset Hardening:** Tokens are 32-byte random values stored strictly as SHA-256 hashes, scoped by expiry, atomically claimed as single-use, rate-limited (`forgotPasswordLimiter` in [rateLimit.js](./backend/src/middleware/rateLimit.js)), non-enumerating, and refuse `localhost` links when `NODE_ENV=production`.
- **Google OAuth Hardening:** Enforces `email_verified === true`, HMAC-SHA256 `state`, `HttpOnly; SameSite=Lax` nonce cookies, single-use replay tracking, open-redirect sanitization, and single-use fragment exchange codes ([oauth.service.js](./backend/src/services/oauth.service.js)).
- **Additional Controls:** Helmet headers, Zod input validation, DOMPurify/HTML escaping ([sanitize.js](./frontend/src/core/sanitize.js)), 20 MB MIME-restricted uploads in private storage, AES-256-GCM encryption for TeamFlow tokens, and `DTLS-SRTP` WebRTC media encryption. See [docs/SECURITY.md](./docs/SECURITY.md) for full details and transport scope.

---

## 21. AI Provider & External API Configuration

- **AI Intelligence:** Set `AI_PROVIDER=gemini` with `GEMINI_API_KEY` (or `AI_PROVIDER=openai` with `OPENAI_API_KEY`). Without keys, VYRA uses `buildExtractiveFallback()` ([ai.service.js](./backend/src/services/ai.service.js)).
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

## 22. Troubleshooting Common Setup Issues

- **`EMAIL_NOT_CONFIGURED` (503) on Forgot Password:** Set `RESEND_API_KEY` + `EMAIL_FROM` or `SMTP_HOST` + `SMTP_USER` + `SMTP_PASS` + `EMAIL_FROM` in `backend/.env` and restart the backend ([email.service.js](./backend/src/services/email.service.js)).
- **`MIGRATION_REQUIRED` (503) on Forgot Password:** Run [003_auth_security.sql](./supabase/migrations/003_auth_security.sql) in the Supabase SQL Editor.
- **Google OAuth `Access blocked` in Testing mode:** Add your test Gmail address under **Google Cloud Console → Google Auth Platform → Audience → Test users**, and verify `http://localhost:4000/api/auth/google/callback` matches **Authorized redirect URIs** ([docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)).
- **TeamFlow AI `Unable to reach TeamFlow AI at http://127.0.0.1:8000`:** Start the TeamFlow AI FastAPI backend on port `8000` (or enter its deployed URL).
- **`permission denied for table ...` in Supabase:** Run [002_grants.sql](./supabase/migrations/002_grants.sql) in the Supabase SQL Editor.

---

## 23. Planned Future Improvements

- *(Planned)* Persistent standalone personal whiteboards outside meeting rooms.
- *(Planned)* Automated meeting recording storage and server-side Whisper transcription pipeline beyond browser Web Speech API.
- *(Planned)* Frontend automated end-to-end Playwright test suite integrated into CI.

---

## 24. Project & Internship Information

Developed as part of the **CodeAlpha Full Stack Development Internship** (`code-alpha-Real-Time-Communication-App`).
