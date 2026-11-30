<div align="center">

<img src="public/icons/icon-192.png" width="88" alt="Wayfind logo" />

# Wayfind

### Find it once. Never miss it again.

One feed for internships, jobs, research programs, hackathons, scholarships, courses, coding contests and events, ranked against **your** resume.

**[Live demo](https://opportunity-hub-taupe.vercel.app)** · [How it works](#how-it-works) · [Run it locally](#getting-started) · [Team](#team)

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth-3ECF8E?logo=supabase&logoColor=white)
![Gemini](https://img.shields.io/badge/Google-Gemini-4285F4?logo=google&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-agent-1C3C3C)
![Tailwind](https://img.shields.io/badge/Tailwind-v4-38BDF8?logo=tailwindcss&logoColor=white)
![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-black?logo=vercel)

<br/>

<img src="docs/readme/screenshots/landing.webp" alt="Wayfind landing page" width="100%" />

</div>

---

## The problem

Students hear about opportunities too late. Opportunities are spread across dozens of sites: job boards, Devpost, MLH, Unstop, Codeforces, university pages, HEC, scholarship portals and WhatsApp groups. Checking all of them every day is impossible, so deadlines pass unnoticed. Even when you find a listing, it's hard to tell whether you're eligible or a good fit.

## Our solution

**Wayfind** collects opportunities from trusted sources into one place and scores each one against your profile. It then tells you what to apply for and why.

1. **Upload your resume.** Gemini reads it and fills in your skills, education, experience and goals in seconds.
2. **Get a ranked feed.** Every listing gets a **0–100 match score** with plain-language reasons.
3. **Never miss a deadline.** You get alerts for new strong matches and can add any listing to your calendar with one click.

<p align="center"><img src="docs/readme/diagrams/user-flow.svg" alt="How a student uses Wayfind: upload resume, get your feed, ask the AI, never miss it" width="100%" /></p>

---

## Features

<p align="center"><img src="docs/readme/diagrams/features.svg" alt="Wayfind features: resume-based matching, AI fit insight, Wayfind Assistant, resume autofill, 8 categories, smart notifications, add to calendar, share, saved list, trust signals, installable app, light and dark mode" width="100%" /></p>

<details>
<summary>Show features as a text table</summary>

| Feature | What it does |
|---|---|
| **Resume-based matching** | A 5-layer matching engine scores every listing for you, starting with an eligibility check |
| **AI fit insight** | Gemini explains *why* a listing fits you, what's missing and how to improve your chances |
| **Wayfind Assistant** | A chat agent built with LangGraph that can search live listings, read details, show your top matches and save listings for you |
| **Resume autofill** | Upload a PDF, DOC or DOCX and your profile is filled in automatically. The file is processed in memory and never stored |
| **8 categories** | Internships · Jobs · Research · Hackathons · Scholarships · Courses · Competitions · Events |
| **Email + in-app alerts** | New 70+ matches in the app, grouped by day, plus one daily email digest (with one-click unsubscribe) |
| **Add to calendar** | One click adds the event or deadline to Google Calendar, or downloads an `.ics` file for Apple Calendar and Outlook, with a reminder the day before |
| **Share** | Uses your phone's share sheet, with WhatsApp or copy link as fallbacks |
| **Deadline reminders** | Save a listing and get an email 3 days before it closes; track the ones you've applied to |
| **Trust signals** | Duplicates are removed, cost (free or paid) and deadline status are labelled, and Pakistan eligibility is shown |
| **Installable app** | Installs on Android and iOS home screens as a PWA, with shortcuts |
| **Missing skills finder** | AI lists the skills your goal needs next (including basics if you're switching fields), and course picks target those gaps |
| **Precise job scoring** | Reads the real tools from each listing's title and description; jobs matching 3+ of your skills rank above one-tag listings |
| **Clean course picks** | Filters out vendor product tutorials and stacks you don't use, so courses close your actual gaps |
| **Light and dark mode** | Fully responsive, from phones to wide screens |

</details>

---

## Screenshots

### Your personal feed
Every card shows its match score, eligibility, the skills you match and the key dates.

<img src="docs/readme/screenshots/dashboard.webp" alt="For you dashboard with match scores" width="100%" />

<table>
  <tr>
    <td width="50%"><img src="docs/readme/screenshots/hackathons.webp" alt="Hackathons category page with filters" /><p align="center"><b>Category pages</b><br/>Search, sort by match, deadline or newest, and filter</p></td>
    <td width="50%"><img src="docs/readme/screenshots/notifications.webp" alt="Notifications page" /><p align="center"><b>Notifications</b><br/>New 70+ matches, grouped by day, with an overview</p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/readme/screenshots/assistant.webp" alt="Wayfind Assistant chat panel" /><p align="center"><b>Wayfind Assistant</b><br/>Ask about matches, skill gaps and next steps</p></td>
    <td width="50%"><img src="docs/readme/screenshots/calendar.webp" alt="Add to calendar menu on a card" /><p align="center"><b>Add to calendar</b><br/>Google Calendar or .ics, with a reminder the day before</p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/readme/screenshots/profile.webp" alt="Profile page with resume upload" /><p align="center"><b>Profile</b><br/>Upload a resume or edit skills, goals and categories</p></td>
    <td width="50%"><img src="docs/readme/screenshots/dark.webp" alt="Dashboard in dark mode" /><p align="center"><b>Dark mode</b><br/>Every page works in light and dark</p></td>
  </tr>
</table>

### Missing skills finder
AI looks at your skills and goal, lists what to learn next, and the course recommendations follow those gaps.

<p align="center"><img src="docs/readme/screenshots/gaps.webp" alt="AI missing skills card on the profile page listing recommended skills to learn" width="780" /></p>

### Email alerts
A daily digest of new 70+ matches, and a reminder 3 days before a saved listing closes. Every email has a one-click unsubscribe.

<table>
  <tr>
    <td width="62%" align="center" valign="top"><img src="docs/readme/screenshots/email-digest.webp" alt="Daily digest email listing new matches with scores and deadlines" /><p align="center"><b>Daily digest</b><br/>Best matches first, with score, reason and deadline</p></td>
    <td width="38%" align="center" valign="top"><img src="docs/readme/screenshots/email-reminder.webp" alt="Deadline reminder email on a phone" width="300" /><p align="center"><b>Deadline reminder</b><br/>Saved listings closing within 3 days</p></td>
  </tr>
</table>

### On your phone
Installable as an app from Chrome or Safari.

<table>
  <tr>
    <td width="33%" align="center"><img src="docs/readme/screenshots/m-landing.webp" alt="Landing page on a phone" width="260" /><br/><b>Landing</b></td>
    <td width="33%" align="center"><img src="docs/readme/screenshots/m-dashboard.webp" alt="Dashboard on a phone" width="260" /><br/><b>Feed</b></td>
    <td width="33%" align="center"><img src="docs/readme/screenshots/m-notifications.webp" alt="Notifications on a phone" width="260" /><br/><b>Alerts</b></td>
  </tr>
</table>

---

## How it works

<p align="center"><img src="docs/readme/diagrams/architecture.svg" alt="Wayfind system architecture: sources, sync job, clean and trust, Supabase, matching engine, and outputs for the user" width="100%" /></p>

### 1. Collecting opportunities

A scheduled sync runs several times a day: fast sources every 6 hours and slower sources twice a day. It pulls from **20+ sources** in parallel:

<p align="center"><img src="docs/readme/diagrams/table-sources.svg" alt="Where opportunities come from: categories, sources and methods" width="100%" /></p>

<details>
<summary>Show sources as a text table</summary>

| Category | Sources | Method |
|---|---|---|
| Jobs, Internships, Research roles | Remotive, Arbeitnow, Himalayas, Jobicy, RemoteOK, We Work Remotely, Working Nomads | Official public APIs and feeds |
| Hackathons | Devpost, MLH, Unstop | Public listing data, filtered for Pakistan or worldwide eligibility |
| Events | Google Developer Groups (7 Pakistani cities + GDG on Campus), CNCF | Chapter sitemaps and public pages |
| Coding contests | Codeforces, AtCoder, LeetCode, CodeChef (via CLIST), Kaggle | Official APIs |
| Courses | Microsoft Learn | Official Catalog API (free learning paths) |
| Scholarships, research, programs | HEC, Chevening, Commonwealth, PIAIC, NAVTTC, ICPC Asia Topi, SOFTEC and more | Hand-checked official pages (around 100 entries) |

</details>

Every listing is cleaned before it's saved:
- URLs are standardized so the same listing from two sources appears once.
- Each listing is labelled free or paid, and gets a deadline state: dated, rolling, or check the source.
- Listings get a "Open to Pakistan" flag.

### 2. Matching engine

Each user and listing pair goes through a layered engine (`src/lib/engine`):

<p align="center"><img src="docs/readme/diagrams/matching-engine.svg" alt="Matching engine: normalize, eligibility gate, skills, domain and goals, experience, geography, producing a 0 to 100 score with reasons" width="100%" /></p>

<p align="center"><img src="docs/readme/diagrams/table-layers.svg" alt="Matching layers in detail" width="100%" /></p>

<details>
<summary>Show layers as a text table</summary>

| Layer | Name | What it checks |
|---|---|---|
| 0 | Normalization | Cleans skills (for example, "ReactJS" becomes "React") and maps them onto a skills graph |
| 1 | **Eligibility gate** | Hard rules such as education level, location and dates. The result is *eligible*, *conditional* or *ineligible* |
| 2 | Skills and depth | How well your concrete skills match the listing's required tools. For courses it switches to "gap-closing" mode and rewards skills you *don't* have yet |
| 3 | Domain and goals | Whether the role or field matches your interests and career goals |
| 4 | Experience and level | Seniority, years of experience and education fit |
| 5 | Geography and access | Remote or on-site, your city and country, and cost |

</details>

**How the skills layer stays accurate:**
- **Concrete skills, not buzzwords.** Required tools are read from each listing's title and description (for example "Electron.js", "Docker"). When a specific tool is present, the vague parent label ("DevOps", "AI") is dropped.
- **More matches mean more confidence.** A job that matches 3 or more of your skills always ranks above a listing that matched a single broad tag. A single broad tag is capped at a medium score.
- **Title check.** If a job title names a framework you don't know, the score drops sharply.
- **Contests are fair.** Language lists like "C++, Java, Python" count as alternatives, so knowing one is enough.
- **Clean course picks.** Courses for proprietary admin tools (low-code platforms, deep Azure-only services) and for stacks you neither use nor want are filtered out or pushed down. Beginner courses you've already outgrown are skipped.

Each category weights the layers differently. Skills count most for jobs, contests and courses; a scholarship cares more about education and experience; and online contests and courses ignore location entirely:

<p align="center"><img src="docs/readme/diagrams/category-weights.svg" alt="Layer weights per category" width="100%" /></p>

<details>
<summary>Show the weights as a table</summary>

| Category | Skills | Domain | Experience | Geography |
|---|:-:|:-:|:-:|:-:|
| Jobs | 60 | 12 | 20 | 8 |
| Internships | 55 | 15 | 22 | 8 |
| Research | 45 | 25 | 22 | 8 |
| Hackathons | 55 | 30 | 5 | 10 |
| Scholarships | 20 | 30 | 40 | 10 |
| Competitions | 65 | 25 | 10 | 0 |
| Courses | 70 | 15 | 15 | 0 |
| Events | 20 | 45 | 5 | 30 |

</details>

### 3. AI layer

- **Resume parser.** Gemini turns resume text into a structured profile using a strict JSON schema. Results are cached by a hash of the resume text, so uploading the same resume again is instant.
- **Missing skills finder.** From your skills, interests and goal, Gemini lists the skills you need next, including basics if your goal is in a new field. Course recommendations then target those gaps. If Gemini is unavailable, a built-in goal-based list is used instead. The result is cached by a hash of your profile, so it only runs again when your skills or goal change.
- **Fit insight.** On any listing you can ask "How well do I fit?" The answer is cached per user, listing and profile version, and is regenerated only when your profile changes. Free users get 5 new insights a day.
- **Wayfind Assistant.** A LangGraph agent (`src/lib/agent/graph.ts`). Gemini decides on each turn whether it can answer directly or needs to call a database tool. It can loop through tools up to 4 times before answering:

<p align="center"><img src="docs/readme/diagrams/langgraph-agent.svg" alt="LangGraph flow: START, load_context, assistant_agent, a check for tool calls with fewer than 4 steps, tool_node looping back to the agent, then END and a streamed answer" width="100%" /></p>

The agent's 7 tools are all limited to the signed-in user's own data:
- `search_opportunities`
- `get_opportunity_details`
- `get_top_matches`
- `get_user_profile`
- `get_saved_opportunities`
- `save_opportunity`
- `get_recent_notifications`

### 4. Email alerts

After every scheduled sync, `/api/email` sends:
- **A daily digest** of new matches scoring 70 or higher, at most one per user per day, best matches first.
- **Deadline reminders** for saved listings (not yet applied) that close within 3 days, once per listing.

Emails go through any SMTP provider (Gmail with an App Password today). Each one carries a signed one-click unsubscribe link, and users can switch emails off in their profile.

---

## Tech stack

<p align="center"><img src="docs/readme/diagrams/table-stack.svg" alt="Tech stack" width="100%" /></p>

<details>
<summary>Show tech stack as a text table</summary>

| Layer | Technology |
|---|---|
| Framework | **Next.js 16** (App Router, React Server Components, Route Handlers) |
| Language | TypeScript |
| Database and auth | **Supabase**: Postgres with Row Level Security, Auth (email, Google, GitHub), Storage |
| AI | **Google Gemini**, with key rotation and model fallbacks; **LangChain + LangGraph** for the agent |
| Styling | Tailwind CSS v4, Motion (animations), Phosphor icons |
| Validation | Zod |
| Hosting | **Vercel** (Sydney region, next to the database), Vercel Analytics and Speed Insights |
| CI/CD | GitHub Actions: deploy, database migrations and scheduled sync |

</details>

---

## Security and privacy

- **Row Level Security** on every table, so users can only read and write their own profile, matches, saved listings and notifications.
- **Resumes are not stored.** Files are read in memory, turned into text and thrown away.
- **SSRF protection.** The logo fetcher checks every redirect so it can never reach a private network address.
- **Protected cron.** The sync and email endpoints need a secret bearer token.
- **Safe emails.** Every email has a signed one-click unsubscribe link (HMAC, so nobody can unsubscribe someone else), and users can turn emails off in their profile.
- **Responsible crawling.** Our crawler (`WayfindBot`):
  - reads `robots.txt` and honours `Crawl-delay`;
  - waits at least 2 seconds between requests to a site;
  - stops at any bot protection instead of trying to get around it;
  - never touches sites whose terms forbid scraping, such as LinkedIn and LeetCode's website.

  It has a [public info page](https://opportunity-hub-taupe.vercel.app/bot).

---

## Project structure

```
opportunity-hub/
├── src/
│   ├── app/
│   │   ├── page.tsx                 # Landing page
│   │   ├── (auth)/                  # Login and sign-up (email, Google, GitHub)
│   │   ├── onboarding/              # Resume upload or manual profile setup
│   │   ├── dashboard/               # For you, categories, saved, notifications, profile
│   │   └── api/
│   │       ├── resume/analyze/      # Resume to Gemini to structured profile
│   │       ├── profile/             # Save profile, recompute matches
│   │       ├── opportunities/[id]/  # AI fit insight
│   │       ├── chat/                # Wayfind Assistant (LangGraph, streaming)
│   │       └── sync/                # Fetch all sources, upsert, rematch users
│   ├── lib/
│   │   ├── engine/                  # 5-layer matching engine + skills graph
│   │   ├── agent/                   # LangGraph agent + tools
│   │   ├── sources/                 # One fetcher per platform + polite crawler
│   │   ├── gemini.ts                # Prompts + JSON schemas
│   │   ├── sync.ts                  # Ingestion + per-user match refresh
│   │   └── calendar.ts              # Google Calendar links + .ics files
│   └── components/                  # UI (landing, dashboard, shared)
├── supabase/migrations/             # SQL schema, RLS policies, storage buckets
├── tests/                           # Unit tests (node:test)
└── .github/workflows/               # Deploy, migrations, scheduled sync
```

---

## Getting started

### Requirements
- Node.js 20 or newer
- A [Supabase](https://supabase.com) project (free plan is fine)
- A [Gemini API key](https://aistudio.google.com/apikey) (free)

### Setup

```bash
# 1. Clone and install
git clone https://github.com/ArifAli8866/opportunity-hub.git
cd opportunity-hub
npm install

# 2. Add your keys
cp .env.example .env.local
#    Fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
#    SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY and CRON_SECRET

# 3. Create the database
#    Run the files in supabase/migrations/ in order (Supabase > SQL editor),
#    or: npx supabase db push

# 4. Start the app
npm run dev
```

Open **http://localhost:3000**, then load opportunities once:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" "http://localhost:3000/api/sync?tier=all"
```

> To run without a Supabase account, see [LOCAL_SETUP.md](LOCAL_SETUP.md). It describes a local mock database.

### Environment variables

<p align="center"><img src="docs/readme/diagrams/table-env.svg" alt="Environment variables" width="100%" /></p>

<details>
<summary>Show variables as copyable text</summary>

| Variable | Required | Purpose |
|---|:-:|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only key for sync and matching |
| `GEMINI_API_KEY` | Yes | Resume parsing, insights and the assistant |
| `CRON_SECRET` | Yes | Protects `/api/sync` |
| `GEMINI_API_KEYS` | | Extra keys to rotate between, comma separated |
| `CLIST_USERNAME`, `CLIST_API_KEY` | | LeetCode, CodeChef and AtCoder contests |
| `KAGGLE_API_TOKEN` | | Kaggle competitions |
| `SMTP_USER`, `SMTP_PASS` | | Email alerts: Gmail address + App Password (emails are skipped until set) |
| `SMTP_HOST`, `SMTP_PORT`, `EMAIL_FROM` | | Other SMTP providers and sender name (default: Gmail) |
| `NEXT_PUBLIC_SITE_URL` | | Your site URL, used for SEO and links |
| `NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY` | | Landing page contact form |

</details>

### Scripts

<p align="center"><img src="docs/readme/diagrams/table-scripts.svg" alt="Scripts" width="100%" /></p>

<details>
<summary>Show commands as copyable text</summary>

| Command | Description |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm test` | Unit tests |
| `npm run test:e2e` | End-to-end tests |
| `npm run lint` | ESLint |

</details>

---

## Deployment

Deployment is fully automated with GitHub Actions:

- **Push to `main`** deploys to production on Vercel.
- **Open a pull request** creates a preview deployment, with the link posted as a comment.
- **Change `supabase/migrations/`** applies the migrations to the production database.
- **Scheduled sync** refreshes opportunities and rematches every user several times a day, then sends email alerts: at most one digest per user per day, and one reminder per saved listing.

---

## Roadmap

- [ ] Application tracker (applied, interview, offer)
- [ ] Android app on Google Play (via PWABuilder / TWA)
- [ ] Pro plan with unlimited AI insights
- [ ] More Pakistani sources: university career pages and government programs

---

## Team

<table>
  <tr>
    <td align="center"><img src="public/team/arif-ali.webp" width="90" style="border-radius:50%" alt="Arif Ali"/><br/><b>Arif Ali</b><br/><a href="https://github.com/ArifAli8866">@ArifAli8866</a></td>
    <td align="center"><img src="public/team/arslan-tariq.webp" width="90" style="border-radius:50%" alt="Arslan Tariq"/><br/><b>Arslan Tariq</b><br/><a href="https://github.com/arslantariq364">@arslantariq364</a></td>
    <td align="center"><img src="public/team/umair-nawaz.webp" width="90" style="border-radius:50%" alt="Umair Nawaz"/><br/><b>Umair Nawaz</b><br/><a href="https://github.com/Umair-Nawaz0">@Umair-Nawaz0</a></td>
  </tr>
</table>

---

<div align="center">

Built for students who are tired of finding out about opportunities **after** the deadline.

**[Try Wayfind](https://opportunity-hub-taupe.vercel.app)**

</div>
