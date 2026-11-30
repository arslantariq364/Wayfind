# Opportunity Finder — Localhost Setup Guide

This project is configured to run **100% locally** on `localhost` without needing any cloud Supabase account, Docker setup, or external database credentials.

---

## 🚀 Quick Start (One Command)

Simply run:
```bash
npm run dev
```

This single command automatically:
1. Spawns the **Local Supabase Backend Engine** on `http://127.0.0.1:54321`.
2. Seeds initial opportunity data if the local SQLite database is fresh (6 finalized categories).
3. Launches the **Next.js Frontend** (Turbopack) on `http://localhost:3000` (or `3001` if 3000 is occupied).

Open your browser to:
**[http://localhost:3001](http://localhost:3001)** (or `http://localhost:3000`)

---

## 📋 The 6 Finalized Opportunity Categories

The application is configured to display and rank opportunities across all six finalized categories:
1. **Internships** (`/dashboard/internships`) — Software engineering, product, and tech internships.
2. **Research** (`/dashboard/research`) — Summer research programs, fellowships, lab positions, and REUs.
3. **Hackathons** (`/dashboard/hackathons`) — In-person and virtual hackathons (Devpost, MLH, etc.).
4. **Scholarships** (`/dashboard/scholarships`) — Global tech scholarships, grants, and education aid.
5. **Courses** (`/dashboard/courses`) — Free and curated certifications and technical courses (CS50, Coursera, fast.ai).
6. **Coding Competitions** (`/dashboard/competitions`) — Algorithmic and coding contests (Codeforces, LeetCode, CodeChef, ICPC).

---

## 🔑 Credentials & Environment Configuration (`.env.local`)

Your `.env.local` is already configured with local keys:

```ini
# Local Supabase Engine (Zero External Setup Needed)
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=local-anon-key-opportunity-hub-development
SUPABASE_SERVICE_ROLE_KEY=local-service-role-key-opportunity-hub-development

# Google AI Studio Gemini API Key
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash

# Sync / Cron Security
CRON_SECRET=local-cron-secret-opportunity-hub

NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

### What credentials do you need to provide?
- **Everything works out-of-the-box without any external credentials!**
  - Database, Auth, and Storage run locally.
  - Resume parsing and AI insight generation have built-in local heuristic fallbacks.
- **Optional**: To enable live Google Gemini AI models:
  1. Get a free API key from **[Google AI Studio](https://aistudio.google.com/apikey)**.
  2. Paste it into `.env.local` as `GEMINI_API_KEY=AIzaSy...`.
  3. Restart `npm run dev`.

---

## 🛠️ Local Architecture

```
opportunity-hub/
├── local-data/
│   ├── opportunity-hub.db       # Native SQLite database (Auth, Profiles, Opportunities, Matches)
│   └── storage/
│       └── resumes/             # Local file storage for uploaded resumes
├── scripts/
│   ├── local-supabase.mjs       # Zero-dependency Supabase Auth, PostgREST & Storage server
│   ├── seed-opportunities.mjs   # Database seeder for the 6 finalized categories
│   ├── start-dev.mjs            # One-command runner (npm run dev)
│   └── test-e2e.mjs             # 20-step automated verification suite
└── src/                         # Next.js 16 application source code
```

---

## 🧪 Testing

Run the automated end-to-end verification suite anytime:
```bash
npm run test:e2e
```
This tests:
- Database health & opportunity counts across all 6 categories.
- User signup and JWT issuance.
- Resume upload and download from local storage.
- Resume parsing and profile analysis.
- Profile onboarding and match score calculation.
- Live opportunity synchronization (`/api/sync`).
- AI fit insight generation (`/api/opportunities/[id]/insight`).
- Category dashboard page rendering.

---

## 🔄 Fetching Live Opportunity Feeds

To trigger a live pull from external APIs (Remotive, Devpost, Codeforces, Coursera, CodeChef) and re-rank matches for all users:

```bash
curl -H "Authorization: Bearer local-cron-secret-opportunity-hub" http://localhost:3001/api/sync
```
