# CloudWise — Cloud Service-Model & Cost Advisor

## 1. Project Overview
- **Project Name:** CloudWise
- **Name & Roll Number:** Sanchit Singhal (2500320100991)
- **Problem Chosen:** Problem 2 — CloudWise
- **Summary:** Cloud service-model, deployment advisor, and 24-hour elasticity cost simulator for startups.

## 2. System Parameters
All Page 1 parameters and the ABES Cloud rate card are stored in **`lib/config.js`**:
- Target utilisation: `70%` (`TARGET_UTILISATION = 0.70`)
- Minimum instances: `1` (`MIN_INSTANCES = 1`)
- Scale-up delay: `1 hour` (`SCALE_UP_DELAY_HOURS = 1`)
- Month duration: `30 days / 720 hours`
- Rate card: IaaS Small ₹4/hr (100 req/s), Medium ₹8/hr (200 req/s), Large ₹16/hr (400 req/s), Reserved 40% off (720 hrs), PaaS ₹6/hr (150 req/s), SaaS ₹150/user/mo, On-Prem ₹2,40,000/36 mo + ₹3,000/mo (400 req/s), Storage ₹2/GB-mo, Transfer Out ₹5/GB.

## 3. Technical Architecture
![Architecture Diagram](./architecture.png)

| Layer | Platform | Service Model | Why |
| :--- | :--- | :--- | :--- |
| Frontend (UI) | Vercel Global CDN (`public/`) | **PaaS** | Automatic static hosting, HTTPS, and instant global delivery from GitHub. |
| Backend (API) | Vercel Serverless Functions (`server.js`) | **PaaS / FaaS** | Stateless Express API that auto-scales per request and scales to zero when idle. |
| Database | Neon Postgres (Serverless) | **PaaS / DBaaS** | Managed PostgreSQL with JSONB storage for saved scenarios; zero server maintenance. |
| Source Control | GitHub (Public Repo) | **SaaS** | Version control and automatic CI/CD trigger to Vercel on every push. |

## 4. Proof of Zero Cost
- **Vercel Hobby Plan:** Free forever (100 GB bandwidth, 100,000 function calls/month).
- **Neon Free Tier:** Free forever (1 GB storage, 100 compute-hours/month, scales to zero).
- **GitHub Free:** Public repository at ₹0.
- **Confirmation:** No credit or debit card was entered on any platform, and no paid or trial plan was started.

## 5. Scaling to 800 Users
If all 800 ABES students open CloudWise simultaneously:
- **What fails first:** Neon Free Tier's database connection limit (~100 concurrent connections) when many students click "Save" or "Compare" at once, plus cold-start latency on Neon compute waking from scale-to-zero.
- **How elasticity handles it:**
  - Static frontend (`public/`) is served from Vercel's CDN and easily absorbs 800+ concurrent users without touching compute.
  - Stateless `POST /api/estimate` runs on Vercel Serverless Functions, which automatically spawn parallel function instances on demand and scale back to zero afterward.
  - For the database bottleneck, enabling Neon's built-in **PgBouncer connection pooler** (`-pooler` endpoint) multiplexes hundreds of serverless function connections into a small pool of Postgres connections, and read caching reduces repeated `GET /api/scenarios` load.

## 6. Setup and API

### Run Locally
```bash
git clone <YOUR_GITHUB_REPO_URL>
cd cloudwise
npm install
cp .env.example .env   # Fill in DATABASE_URL and ROLL_NO
npm start              # Opens at http://localhost:3000
git clone https://github.com/Sanchit-50/cloud-project.git
cd cloud-project
```

### Environment Variables (`.env.example`)
- `DATABASE_URL` — Neon Postgres connection string
- `ROLL_NO` — University roll number returned by `GET /health`

### API Endpoints
- `GET /health` — Returns `{ "roll_no": "...", "problem": 2, "commit": "..." }`
- `GET /api/config` — Returns system parameters and preset templates
- `POST /api/estimate` — Accepts workload JSON and returns recommendation, cost breakdown, elasticity simulation, mixed plan, and break-even series
- `POST /api/scenarios` — Computes and saves a scenario to Postgres; returns `{ id, shareUrl, result }`
- `GET /api/scenarios` — Lists recent saved scenarios
- `GET /api/scenarios/:id` — Returns a single saved scenario by ID

**Sample `POST /api/estimate` request:**
```json
{
  "users": 250,
  "storageGb": 120,
  "dataOutGb": 200,
  "vmSize": "medium",
  "osControl": false,
  "dataOnCampus": true,
  "traffic": [10,10,10,10,15,25,50,110,240,360,390,370,290,320,350,300,210,130,80,55,40,30,20,15]
}
```

## 7. Important Links

- **Live Demo:** https://cloud-project-ten-smoky.vercel.app/
- **Health Check:** https://cloud-project-ten-smoky.vercel.app/health
- **GitHub Repository:** https://github.com/Sanchit-50/cloud-project
- **Demo Video (2–3 min):** https://drive.google.com/file/d/1VO4i3kxXlScD6GYwVr8_DboeW7TAicjK/view
- 
## 8. Declaration
I declare that this project is my own individual work completed within the 48-hour hackathon window, and I can explain every file and calculation. AI tools (Gemini) were used for boilerplate code drafting and documentation structure, and all formulas and deployments were independently verified and tested by me.
