#!/usr/bin/env node
/**
 * Seeds rich, realistic opportunity data for all 6 finalized categories:
 * 1. Internships
 * 2. Research
 * 3. Hackathons
 * 4. Scholarships
 * 5. Courses
 * 6. Coding Competitions
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT_DIR, "local-data");
const DB_PATH = path.join(DATA_DIR, "opportunity-hub.db");

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);

// Ensure tables exist before inserting
db.exec(`
  CREATE TABLE IF NOT EXISTS opportunities (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    external_id TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    organization TEXT,
    description TEXT,
    url TEXT NOT NULL,
    logo_url TEXT,
    location TEXT,
    is_remote INTEGER NOT NULL DEFAULT 0,
    is_free INTEGER NOT NULL DEFAULT 1,
    reward TEXT,
    tags TEXT NOT NULL DEFAULT '[]',
    starts_at TEXT,
    deadline TEXT,
    posted_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(source, external_id)
  );
`);

const now = new Date();
const inDays = (d) => new Date(Date.now() + d * 86_400_000).toISOString();
const daysAgo = (d) => new Date(Date.now() - d * 86_400_000).toISOString();

const SAMPLE_OPPORTUNITIES = [
  // =========================================================================
  // 1. INTERNSHIPS
  // =========================================================================
  {
    source: "curated",
    external_id: "google-swe-intern",
    category: "internships",
    title: "Software Engineering Intern - Summer 2026",
    organization: "Google",
    description: "Join Google engineering teams to build software systems that impact billions of users. Work on scalable distributed systems, mobile development, machine learning, and infrastructure with Google mentors.",
    url: "https://www.google.com/about/careers/applications/jobs/results/?q=software%20engineer%20intern",
    location: "Mountain View, CA / Remote",
    is_remote: 1,
    is_free: 1,
    reward: "$9,200 / month + Housing",
    tags: JSON.stringify(["python", "c++", "java", "distributed systems", "algorithms", "fullstack"]),
    deadline: inDays(45),
    posted_at: daysAgo(3),
  },
  {
    source: "curated",
    external_id: "microsoft-sde-intern",
    category: "internships",
    title: "Software Development Engineer Intern",
    organization: "Microsoft",
    description: "Build cutting-edge AI and cloud products across Azure, Microsoft 365, and Windows. Apply software development skills to real-world cloud scale challenges.",
    url: "https://careers.microsoft.com/students/us/en",
    location: "Redmond, WA / Remote",
    is_remote: 1,
    is_free: 1,
    reward: "$8,800 / month + Relocation",
    tags: JSON.stringify(["c#", "typescript", "azure", "cloud", "react", "python"]),
    deadline: inDays(35),
    posted_at: daysAgo(5),
  },
  {
    source: "curated",
    external_id: "amazon-sde-intern",
    category: "internships",
    title: "Software Development Engineer (SDE) Intern",
    organization: "Amazon / AWS",
    description: "Collaborate with experienced senior engineers on AWS architecture, ecommerce services, and customer-obsessed features.",
    url: "https://www.amazon.jobs/en/teams/internships-for-students",
    location: "Seattle, WA / Multiple",
    is_remote: 0,
    is_free: 1,
    reward: "$8,500 / month + Housing Stipend",
    tags: JSON.stringify(["java", "aws", "cloud", "backend", "system design"]),
    deadline: inDays(30),
    posted_at: daysAgo(8),
  },
  {
    source: "curated",
    external_id: "meta-swe-intern",
    category: "internships",
    title: "Software Engineering Intern",
    organization: "Meta",
    description: "Build the future of connection and immersion across Instagram, WhatsApp, Reality Labs, and open-source AI infrastructure like PyTorch and Llama.",
    url: "https://www.metacareers.com/students-and-grads/",
    location: "Menlo Park, CA",
    is_remote: 0,
    is_free: 1,
    reward: "$9,500 / month + Housing",
    tags: JSON.stringify(["python", "c++", "react", "pytorch", "distributed systems"]),
    deadline: inDays(25),
    posted_at: daysAgo(4),
  },
  {
    source: "curated",
    external_id: "bloomberg-software-intern",
    category: "internships",
    title: "Software Engineering Internship",
    organization: "Bloomberg L.P.",
    description: "Work on low-latency, real-time financial systems handling hundreds of billions of market data events daily. Heavy focus on C++20 and Python distributed microservices.",
    url: "https://www.bloomberg.com/careers/technology/engineering/early-career/",
    location: "New York, NY",
    is_remote: 0,
    is_free: 1,
    reward: "$9,000 / month",
    tags: JSON.stringify(["c++", "python", "networking", "low latency", "finance"]),
    deadline: inDays(40),
    posted_at: daysAgo(7),
  },
  {
    source: "curated",
    external_id: "spotify-backend-intern",
    category: "internships",
    title: "Backend Engineer Intern",
    organization: "Spotify",
    description: "Help scale audio streaming infrastructure to over 600M listeners worldwide. Work with Java, Google Cloud Platform, and distributed event systems.",
    url: "https://www.lifeatspotify.com/students",
    location: "Stockholm / Remote (EMEA)",
    is_remote: 1,
    is_free: 1,
    reward: "Paid Internship + Benefits",
    tags: JSON.stringify(["java", "gcp", "backend", "docker", "microservices"]),
    deadline: inDays(20),
    posted_at: daysAgo(2),
  },

  // =========================================================================
  // 2. RESEARCH
  // =========================================================================
  {
    source: "curated",
    external_id: "mitacs-globalink",
    category: "research",
    title: "Mitacs Globalink Research Internship",
    organization: "Mitacs Canada",
    description: "12-week summer research internship at top Canadian universities (U of Toronto, McGill, UBC) for senior undergraduates working alongside leading academic professors. Travel, accommodation, and living stipend fully funded.",
    url: "https://www.mitacs.ca/our-programs/globalink-research-internship-students/",
    location: "Canada",
    is_remote: 0,
    is_free: 1,
    reward: "Fully Funded (Flights + Stipend + Housing)",
    tags: JSON.stringify(["research", "ai", "machine learning", "engineering", "data science"]),
    deadline: inDays(60),
    posted_at: daysAgo(10),
  },
  {
    source: "curated",
    external_id: "caltech-surf",
    category: "research",
    title: "Caltech SURF (Summer Undergraduate Research Fellowships)",
    organization: "California Institute of Technology",
    description: "Pairs students with Caltech faculty mentors for 10 weeks of immersive scientific research on NASA JPL missions, quantum computing, and AI architectures.",
    url: "https://sfp.caltech.edu/undergraduate-research/programs/surf",
    location: "Pasadena, USA",
    is_remote: 0,
    is_free: 1,
    reward: "$7,740 Stipend",
    tags: JSON.stringify(["research", "physics", "computing", "ai", "quantum"]),
    deadline: inDays(35),
    posted_at: daysAgo(6),
  },
  {
    source: "curated",
    external_id: "cern-summer-student",
    category: "research",
    title: "CERN Summer Student Programme",
    organization: "CERN",
    description: "Join international scientific teams at the Large Hadron Collider in Geneva. Work on high energy computing, distributed data pipelines, and hardware instrumentation.",
    url: "https://careers.cern/summer",
    location: "Geneva, Switzerland",
    is_remote: 0,
    is_free: 1,
    reward: "90 CHF / day + Travel Allowance",
    tags: JSON.stringify(["c++", "python", "distributed systems", "research", "linux"]),
    deadline: inDays(50),
    posted_at: daysAgo(12),
  },
  {
    source: "curated",
    external_id: "google-summer-of-code",
    category: "research",
    title: "Google Summer of Code (GSoC) 2026",
    organization: "Google Open Source",
    description: "Global, online mentorship program bringing new contributors into open source software development. Work with organizations like Linux Foundation, PyTorch, Apache, and Blender.",
    url: "https://summerofcode.withgoogle.com/",
    location: "Online / Global",
    is_remote: 1,
    is_free: 1,
    reward: "$3,000 - $6,600 Stipend",
    tags: JSON.stringify(["open source", "python", "c++", "javascript", "go", "beginner friendly"]),
    deadline: inDays(28),
    posted_at: daysAgo(1),
  },
  {
    source: "curated",
    external_id: "outreachy-internships",
    category: "research",
    title: "Outreachy Open Source & Open Science Internships",
    organization: "Outreachy",
    description: "Fully remote, 3-month paid internships working on open source software, documentation, and scientific computing with experienced mentors.",
    url: "https://www.outreachy.org/",
    location: "Remote / Worldwide",
    is_remote: 1,
    is_free: 1,
    reward: "$7,000 Total Stipend",
    tags: JSON.stringify(["python", "open source", "remote", "beginner friendly", "data science"]),
    deadline: inDays(18),
    posted_at: daysAgo(3),
  },

  // =========================================================================
  // 3. HACKATHONS
  // =========================================================================
  {
    source: "devpost",
    external_id: "hackmit-2026",
    category: "hackathons",
    title: "HackMIT 2026: Invent the Future",
    organization: "Massachusetts Institute of Technology",
    description: "MIT's flagship undergraduate hackathon bringing 1,000+ top collegiate developers and designers to Cambridge to build breakthrough hardware and software projects in 36 hours.",
    url: "https://hackmit.org",
    location: "Cambridge, MA / Hybrid",
    is_remote: 1,
    is_free: 1,
    reward: "$50,000 in Prizes & Grants",
    tags: JSON.stringify(["hackathon", "ai", "hardware", "fullstack", "web3"]),
    starts_at: inDays(14),
    deadline: inDays(10),
    posted_at: daysAgo(2),
  },
  {
    source: "devpost",
    external_id: "calhacks-12",
    category: "hackathons",
    title: "Cal Hacks 12.0",
    organization: "UC Berkeley",
    description: "The world's largest collegiate hackathon hosted in the San Francisco Bay Area. Build generative AI applications, spatial computing demos, and climate tech prototypes.",
    url: "https://calhacks.io",
    location: "San Francisco, CA",
    is_remote: 0,
    is_free: 1,
    reward: "$120,000 Prize Pool",
    tags: JSON.stringify(["hackathon", "ai", "llms", "mobile", "fullstack"]),
    starts_at: inDays(21),
    deadline: inDays(15),
    posted_at: daysAgo(4),
  },
  {
    source: "devpost",
    external_id: "ethglobal-online",
    category: "hackathons",
    title: "ETHGlobal AI & Web3 World Hackathon",
    organization: "ETHGlobal",
    description: "A global online hackathon connecting developers building decentralized autonomous agents, smart contracts, and AI-powered zero-knowledge applications.",
    url: "https://ethglobal.com",
    location: "Online / Global",
    is_remote: 1,
    is_free: 1,
    reward: "$250,000 Total Prizes",
    tags: JSON.stringify(["hackathon", "solidity", "ai", "typescript", "cryptography"]),
    starts_at: inDays(7),
    deadline: inDays(5),
    posted_at: daysAgo(1),
  },
  {
    source: "devpost",
    external_id: "nasa-space-apps",
    category: "hackathons",
    title: "NASA International Space Apps Challenge",
    organization: "NASA",
    description: "The largest annual global hackathon where teams use NASA's open access earth and space data to solve real-world problems on Earth and in space.",
    url: "https://www.spaceappschallenge.org/",
    location: "Global / Hundreds of Cities & Virtual",
    is_remote: 1,
    is_free: 1,
    reward: "Global Award & Rocket Launch VIP Invite",
    tags: JSON.stringify(["space", "data science", "python", "earth science", "beginner friendly"]),
    starts_at: inDays(45),
    deadline: inDays(30),
    posted_at: daysAgo(6),
  },

  // =========================================================================
  // 4. SCHOLARSHIPS
  // =========================================================================
  {
    source: "curated",
    external_id: "fulbright-foreign-student",
    category: "scholarships",
    title: "Fulbright Foreign Student Program",
    organization: "U.S. Department of State",
    description: "Enables graduate students, young professionals and artists from abroad to study and conduct research in the United States. Covers full tuition, travel airfare, living stipend, and health insurance.",
    url: "https://foreign.fulbrightonline.org/",
    location: "United States",
    is_remote: 0,
    is_free: 1,
    reward: "Fully Funded (Tuition + Stipend + Airfare)",
    tags: JSON.stringify(["scholarship", "masters", "phd", "research", "leadership"]),
    deadline: inDays(60),
    posted_at: daysAgo(14),
  },
  {
    source: "curated",
    external_id: "chevening-uk",
    category: "scholarships",
    title: "Chevening Scholarships 2026/2027",
    organization: "UK Foreign, Commonwealth & Development Office",
    description: "The UK government's global scholarship programme offering full financial support for a one-year Master's degree at any UK university for emerging global leaders.",
    url: "https://www.chevening.org/scholarships/",
    location: "United Kingdom",
    is_remote: 0,
    is_free: 1,
    reward: "Full Tuition + Monthly Allowance + Flights",
    tags: JSON.stringify(["scholarship", "masters", "uk", "leadership", "policy"]),
    deadline: inDays(40),
    posted_at: daysAgo(10),
  },
  {
    source: "curated",
    external_id: "daad-germany",
    category: "scholarships",
    title: "DAAD Development-Related Postgraduate Courses (EPOS)",
    organization: "German Academic Exchange Service (DAAD)",
    description: "Scholarships for international graduates from developing countries for master's and doctoral degrees at state-recognized German universities.",
    url: "https://www.daad.de/en/studying-in-germany/scholarships/",
    location: "Germany",
    is_remote: 0,
    is_free: 1,
    reward: "€934/month + Health Insurance + Travel",
    tags: JSON.stringify(["scholarship", "engineering", "germany", "masters", "research"]),
    deadline: inDays(55),
    posted_at: daysAgo(8),
  },
  {
    source: "curated",
    external_id: "generation-google-scholarship",
    category: "scholarships",
    title: "Generation Google Scholarship (Computer Science)",
    organization: "Google",
    description: "Helps aspiring computer scientists excel in technology and become leaders in the field. Awarded based on academic performance, leadership, and passion for diversity.",
    url: "https://buildyourfuture.withgoogle.com/scholarships",
    location: "North America / APAC / EMEA",
    is_remote: 1,
    is_free: 1,
    reward: "$10,000 Academic Award + Google Retreat",
    tags: JSON.stringify(["scholarship", "computer science", "diversity", "undergraduate"]),
    deadline: inDays(22),
    posted_at: daysAgo(5),
  },
  {
    source: "curated",
    external_id: "erasmus-mundus-masters",
    category: "scholarships",
    title: "Erasmus Mundus Joint Masters Scholarship",
    organization: "European Commission",
    description: "High-level integrated study programmes designed and delivered by an international partnership of higher education institutions across at least three European countries.",
    url: "https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en",
    location: "Multiple European Countries",
    is_remote: 0,
    is_free: 1,
    reward: "€1,400 / month + Full Tuition",
    tags: JSON.stringify(["scholarship", "masters", "europe", "ai", "data science"]),
    deadline: inDays(32),
    posted_at: daysAgo(7),
  },

  // =========================================================================
  // 5. COURSES
  // =========================================================================
  {
    source: "curated",
    external_id: "harvard-cs50x",
    category: "courses",
    title: "CS50x: Introduction to Computer Science",
    organization: "Harvard University",
    description: "An introduction to the intellectual enterprises of computer science and the art of programming. Covers C, Python, SQL, algorithms, data structures, and web development with free verified certificate.",
    url: "https://cs50.harvard.edu/x/",
    location: "Online / Self-Paced",
    is_remote: 1,
    is_free: 1,
    reward: "Free Verified Certificate",
    tags: JSON.stringify(["python", "c", "sql", "algorithms", "beginner friendly"]),
    deadline: null,
    posted_at: daysAgo(20),
  },
  {
    source: "curated",
    external_id: "harvard-cs50ai",
    category: "courses",
    title: "CS50's Introduction to Artificial Intelligence with Python",
    organization: "Harvard University",
    description: "Learn to use machine learning and AI algorithms in Python. Explore search algorithms, classification, neural networks, reinforcement learning, and large language models.",
    url: "https://cs50.harvard.edu/ai/",
    location: "Online / Self-Paced",
    is_remote: 1,
    is_free: 1,
    reward: "Free Verified Certificate",
    tags: JSON.stringify(["ai", "machine learning", "python", "neural networks"]),
    deadline: null,
    posted_at: daysAgo(15),
  },
  {
    source: "curated",
    external_id: "fastai-deep-learning",
    category: "courses",
    title: "Practical Deep Learning for Coders",
    organization: "fast.ai",
    description: "A hands-on, top-down deep learning course teaching modern neural networks using PyTorch. Build real computer vision and NLP models from lesson one.",
    url: "https://course.fast.ai/",
    location: "Online / Self-Paced",
    is_remote: 1,
    is_free: 1,
    reward: "Free Course & Code",
    tags: JSON.stringify(["pytorch", "deep learning", "ai", "computer vision", "nlp"]),
    deadline: null,
    posted_at: daysAgo(25),
  },
  {
    source: "curated",
    external_id: "huggingface-llm-course",
    category: "courses",
    title: "Hugging Face LLM & Transformers Course",
    organization: "Hugging Face",
    description: "Master Transformer models, tokenizers, fine-tuning techniques (LoRA, QLoRA), and building production RAG applications with the Hugging Face open source ecosystem.",
    url: "https://huggingface.co/learn/llm-course",
    location: "Online / Self-Paced",
    is_remote: 1,
    is_free: 1,
    reward: "Free Community Certification",
    tags: JSON.stringify(["llms", "transformers", "python", "nlp", "ai"]),
    deadline: null,
    posted_at: daysAgo(10),
  },
  {
    source: "curated",
    external_id: "freecodecamp-fullstack",
    category: "courses",
    title: "Full Stack JavaScript Developer Curriculum",
    organization: "freeCodeCamp",
    description: "Comprehensive 300-hour hands-on curriculum covering responsive design, JavaScript data structures, React frontend, Node.js and Express backend APIs.",
    url: "https://www.freecodecamp.org/learn",
    location: "Online / Self-Paced",
    is_remote: 1,
    is_free: 1,
    reward: "Free Industry Certification",
    tags: JSON.stringify(["javascript", "react", "node", "fullstack", "beginner friendly"]),
    deadline: null,
    posted_at: daysAgo(30),
  },

  // =========================================================================
  // 6. CODING COMPETITIONS
  // =========================================================================
  {
    source: "curated",
    external_id: "icpc-world-finals",
    category: "competitions",
    title: "ICPC International Collegiate Programming Contest",
    organization: "ICPC Foundation",
    description: "The premier global algorithmic programming competition for university students. Teams of three race against the clock to solve complex algorithmic and mathematical puzzles.",
    url: "https://icpc.global/",
    location: "Worldwide Universities & Regional Rounds",
    is_remote: 0,
    is_free: 1,
    reward: "World Championship Medals & Global Recognition",
    tags: JSON.stringify(["algorithms", "c++", "data structures", "competitive programming", "math"]),
    starts_at: inDays(30),
    deadline: inDays(15),
    posted_at: daysAgo(4),
  },
  {
    source: "codeforces",
    external_id: "codeforces-round-div2",
    category: "competitions",
    title: "Codeforces Round 1002 (Div. 1 + Div. 2)",
    organization: "Codeforces",
    description: "2-hour rated competitive programming contest with 6-8 challenging algorithmic problems rated for Div 1 and Div 2 participants. Live rating changes and detailed editorial.",
    url: "https://codeforces.com/contests",
    location: "Online / Global",
    is_remote: 1,
    is_free: 1,
    reward: "Global Elo Rating & Badges",
    tags: JSON.stringify(["competitive programming", "algorithms", "c++", "python", "math"]),
    starts_at: inDays(3),
    deadline: inDays(3),
    posted_at: daysAgo(1),
  },
  {
    source: "curated",
    external_id: "leetcode-weekly-contest",
    category: "competitions",
    title: "LeetCode Weekly Contest 440",
    organization: "LeetCode",
    description: "Weekly 90-minute algorithmic contest featuring 4 problems ranging from Easy to Hard. Great preparation for technical coding interviews.",
    url: "https://leetcode.com/contest/",
    location: "Online / Global",
    is_remote: 1,
    is_free: 1,
    reward: "LeetCoins & Global Leaderboard Ranking",
    tags: JSON.stringify(["algorithms", "data structures", "python", "java", "interview prep"]),
    starts_at: inDays(2),
    deadline: inDays(2),
    posted_at: daysAgo(1),
  },
  {
    source: "curated",
    external_id: "kaggle-grand-prix",
    category: "competitions",
    title: "Kaggle Multimodal AI Optimization Challenge",
    organization: "Kaggle",
    description: "Build state-of-the-art predictive and generative machine learning models on a real-world multi-terabyte dataset. Top teams win cash prizes and Kaggle Grandmaster points.",
    url: "https://www.kaggle.com/competitions",
    location: "Online / Global",
    is_remote: 1,
    is_free: 1,
    reward: "$100,000 Cash Prize Pool",
    tags: JSON.stringify(["machine learning", "python", "data science", "deep learning", "kaggle"]),
    starts_at: inDays(1),
    deadline: inDays(45),
    posted_at: daysAgo(3),
  },
  {
    source: "curated",
    external_id: "picoctf-2026",
    category: "competitions",
    title: "picoCTF Cybersecurity Competition",
    organization: "Carnegie Mellon University",
    description: "Free online cybersecurity competition for middle, high school, and collegiate students. Solve reverse engineering, binary exploitation, web security, and cryptography challenges.",
    url: "https://picoctf.org/",
    location: "Online / Global",
    is_remote: 1,
    is_free: 1,
    reward: "$12,000 in Prizes & Certificates",
    tags: JSON.stringify(["cybersecurity", "reverse engineering", "cryptography", "linux", "beginner friendly"]),
    starts_at: inDays(12),
    deadline: inDays(26),
    posted_at: daysAgo(5),
  },
];

export function seedOpportunities() {
  console.log("🌱 Seeding opportunity database with 6 finalized categories...");
  
  const insertStmt = db.prepare(`
    INSERT INTO opportunities (
      id, source, external_id, category, title, organization, description,
      url, location, is_remote, is_free, reward, tags, starts_at, deadline, posted_at, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now')
    )
    ON CONFLICT(source, external_id) DO UPDATE SET
      category = excluded.category,
      title = excluded.title,
      organization = excluded.organization,
      description = excluded.description,
      url = excluded.url,
      location = excluded.location,
      is_remote = excluded.is_remote,
      is_free = excluded.is_free,
      reward = excluded.reward,
      tags = excluded.tags,
      starts_at = excluded.starts_at,
      deadline = excluded.deadline,
      posted_at = excluded.posted_at,
      updated_at = datetime('now')
  `);

  let count = 0;
  for (const opp of SAMPLE_OPPORTUNITIES) {
    const id = crypto.randomUUID();
    insertStmt.run(
      id,
      opp.source,
      opp.external_id,
      opp.category,
      opp.title,
      opp.organization,
      opp.description,
      opp.url,
      opp.location,
      opp.is_remote,
      opp.is_free,
      opp.reward,
      opp.tags,
      opp.starts_at || null,
      opp.deadline || null,
      opp.posted_at || null
    );
    count++;
  }

  console.log(`✅ Successfully seeded ${count} curated opportunities across all 6 categories.`);

  // Print summary by category
  const stats = db.prepare("SELECT category, COUNT(*) as count FROM opportunities GROUP BY category").all();
  console.log("\n📊 Current Database Opportunity Breakdown:");
  for (const s of stats) {
    console.log(`   • ${s.category.padEnd(15)}: ${s.count} opportunities`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seedOpportunities();
}
