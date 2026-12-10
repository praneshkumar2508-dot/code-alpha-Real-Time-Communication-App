# VYRA Deployment Guide

VYRA separates its static frontend (Vercel), real-time Node.js + Socket.io backend (Render), database/auth/storage (Supabase), and SFU media infrastructure (LiveKit Cloud).

## 1. Supabase (Database, Auth, Storage)
1. Create a Supabase project.
2. Open the **SQL Editor** and execute the migrations in order:
   - `supabase/migrations/001_vyra_schema.sql`
   - `supabase/migrations/002_grants.sql`
   - `supabase/migrations/003_auth_security.sql`
   - `supabase/migrations/004_language_and_walkthrough.sql`
3. Confirm the `vyra-meeting-assets` private bucket exists under **Storage**.
4. Copy `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

## 2. Google OAuth 2.0 (Google Cloud Console)
1. Open [Google Cloud Console -> APIs & Services -> Credentials](https://console.cloud.google.com/apis/credentials).
2. Configure the **OAuth consent screen** (External, app name `VYRA`, scopes `openid`, `email`, `profile`).
3. Create an **OAuth 2.0 Client ID** (Application type: **Web application**).
4. Add **Authorized JavaScript origins**:
   - Production: `https://<your-vyra-frontend>.vercel.app`
   - Local Dev: `http://localhost:5173`
5. Add **Authorized redirect URIs** (must point to the backend callback endpoint):
   - Production: `https://<your-vyra-backend>.onrender.com/api/auth/google/callback`
   - Local Dev: `http://localhost:4000/api/auth/google/callback`
6. Copy the **Client ID** (`GOOGLE_CLIENT_ID`) and **Client Secret** (`GOOGLE_CLIENT_SECRET`) into Render environment variables (and local `backend/.env`).

## 3. Password Reset Email Provider
VYRA sends single-use password reset links from the backend via **Resend** (HTTPS API, recommended on Render) or **SMTP**:
- **Option A — Resend (Recommended)**:
  1. Create an account at [resend.com](https://resend.com) and verify your sending domain (DNS SPF/DKIM records).
  2. Set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY=<your-resend-key>`, and `EMAIL_FROM=VYRA <noreply@yourdomain.com>`.
- **Option B — SMTP (Gmail App Password / Brevo / SendGrid / SES)**:
  1. Verify your sender email/domain with your SMTP provider.
  2. Set `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT` (`587` STARTTLS or `465` TLS with `SMTP_SECURE=true`), `SMTP_USER`, `SMTP_PASS`, and `EMAIL_FROM`.

## 4. LiveKit SFU (Scalable Multi-User WebRTC)
1. Create a project on [LiveKit Cloud](https://cloud.livekit.io/) (or self-host `livekit-server` with HTTPS/WSS + TURN).
2. Copy `LIVEKIT_URL` (`wss://...livekit.cloud`), `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`.
3. Note: A static frontend deployment on Vercel alone cannot host multi-user WebRTC signaling or media routing; the Render backend + LiveKit SFU handle signaling, room tokens, and media forwarding.

## 5. Backend Deployment on Render
1. Connect this repository to Render using `render.yaml` (or create a Web Service with Root Directory `backend`, Build Command `npm install`, Start Command `npm start`, Health Check `/api/health`).
2. Set all environment variables:
   - `NODE_ENV=production`
   - `CORS_ORIGIN=https://<your-vyra-frontend>.vercel.app`
   - `FRONTEND_URL=https://<your-vyra-frontend>.vercel.app`
   - `BACKEND_URL=https://<your-vyra-backend>.onrender.com`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `ENCRYPTION_KEY` (32-byte hex secret)
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
   - `EMAIL_PROVIDER`, `EMAIL_FROM`, and `RESEND_API_KEY` (or `SMTP_*`)
   - `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`
   - `AI_PROVIDER=gemini` (or `openai`) + `GEMINI_API_KEY` (or `OPENAI_API_KEY`)
   - Live Language Bridge Translation (configure at least one): `GOOGLE_TRANSLATE_API_KEY`, `TRANSLATION_API_URL` (+ optional `TRANSLATION_API_KEY`), `GEMINI_API_KEY`, or `OPENAI_API_KEY`
   - `TEAMFLOW_DEFAULT_BASE_URL=https://<your-teamflow-backend>.onrender.com`
3. Render automatically terminates HTTPS and supports WebSocket upgrades (`wss://`) for Socket.io.

## 6. Frontend Deployment on Vercel
1. Create a Vercel project with **Root Directory** set to `frontend`.
2. Framework Preset: **Vite** (`npm run build`, output directory `dist`).
3. `frontend/vercel.json` configures SPA rewrites (`/(.*) -> /index.html`).
4. Set Vercel Environment Variable:
   - `VITE_API_BASE_URL=https://<your-vyra-backend>.onrender.com`
5. Deploy and verify `/api/health`, Google OAuth login, password reset email delivery, and live meeting whiteboards.
