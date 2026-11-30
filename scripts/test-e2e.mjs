#!/usr/bin/env node
/**
 * End-to-End Automated Verification Test
 * Tests:
 * 1. Health and Category Counts
 * 2. User Signup and JWT Authentication
 * 3. Resume Upload to Local Storage
 * 4. Cookie-based Session & Resume Analysis API
 * 5. Complete Profile Onboarding via /api/profile
 * 6. User Matches Generation in SQLite
 * 7. Opportunity Sync Engine (/api/sync)
 * 8. AI Insight Generation (/api/opportunities/[id]/insight)
 * 9. All 6 Finalized Category Pages (/dashboard/[category])
 */

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const SUPABASE_URL = "http://127.0.0.1:54321";
const CRON_SECRET = "local-cron-secret-opportunity-hub";

async function detectBaseUrl() {
  for (const port of [3000, 3001, 3002]) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`, { method: "HEAD" });
      if (res.ok || res.status === 200 || res.status === 307 || res.status === 308) return `http://127.0.0.1:${port}`;
    } catch {}
  }
  return null;
}

const CATEGORIES = [
  "internships",
  "research",
  "hackathons",
  "scholarships",
  "courses",
  "competitions",
];

async function runTests() {
  let spawnedBackend = null;
  let spawnedFrontend = null;

  const cleanup = () => {
    if (spawnedBackend) {
      try { spawnedBackend.kill("SIGTERM"); } catch {}
      spawnedBackend = null;
    }
    if (spawnedFrontend) {
      try { spawnedFrontend.kill("SIGTERM"); } catch {}
      spawnedFrontend = null;
    }
  };

  process.on("exit", cleanup);
  process.on("SIGINT", () => { cleanup(); process.exit(130); });
  process.on("SIGTERM", () => { cleanup(); process.exit(143); });
  process.on("uncaughtException", (err) => {
    console.error("Uncaught exception in E2E runner:", err);
    cleanup();
    process.exit(1);
  });

  // 1. Ensure backend local Supabase emulator is running
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/opportunities?limit=1`);
  } catch {
    console.log("⚡ Local Supabase not running, starting emulator on 54321...");
    spawnedBackend = spawn("node", ["scripts/local-supabase.mjs"], {
      cwd: ROOT_DIR,
      stdio: "ignore",
    });
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 200));
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/opportunities?limit=1`);
        break;
      } catch {}
    }
  }

  // 2. Ensure database is seeded with initial opportunities
  try {
    const checkRes = await fetch(`${SUPABASE_URL}/rest/v1/opportunities?limit=1`, {
      headers: { apikey: "local-anon-key-opportunity-hub-development" },
    });
    const checkRows = await checkRes.json();
    if (!Array.isArray(checkRows) || checkRows.length === 0) {
      console.log("🌱 Local database empty, running scripts/seed-opportunities.mjs...");
      await new Promise((resolve, reject) => {
        const seeder = spawn("node", ["scripts/seed-opportunities.mjs"], {
          cwd: ROOT_DIR,
          stdio: "inherit",
        });
        seeder.on("exit", (code) => {
          if (code === 0) resolve();
          else reject(new Error(`Seeder failed with exit code ${code}`));
        });
      });
      console.log("🌱 Local database seeded.");
    }
  } catch (err) {
    console.warn("Could not verify or run seeder:", err.message);
  }

  // 3. Ensure frontend dev server is running
  let BASE_URL = await detectBaseUrl();
  if (!BASE_URL) {
    console.log("⚡ Frontend server not running, starting Next.js dev server on port 3000...");
    spawnedFrontend = spawn("npx", ["next", "dev", "-p", "3000"], {
      cwd: ROOT_DIR,
      stdio: "ignore",
    });
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 500));
      BASE_URL = await detectBaseUrl();
      if (BASE_URL) break;
    }
  }
  if (!BASE_URL) {
    BASE_URL = "http://127.0.0.1:3000";
  }
  console.log(`🌐 Testing against Frontend: ${BASE_URL}`);
  console.log("=================================================");
  console.log("🧪 RUNNING END-TO-END OPPORTUNITY FINDER TESTS");
  console.log("=================================================\n");

  const results = [];
  function assert(name, condition, extra = "") {
    if (condition) {
      console.log(`✅ [PASS] ${name} ${extra ? `(${extra})` : ""}`);
      results.push({ name, pass: true });
    } else {
      console.error(`❌ [FAIL] ${name} ${extra ? `(${extra})` : ""}`);
      results.push({ name, pass: false, error: extra });
    }
  }

  // TEST 1: Check Local Supabase Health & Category Counts
  try {
    for (const cat of CATEGORIES) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/opportunities?category=eq.${cat}`, {
        headers: { apikey: "local-anon-key-opportunity-hub-development" },
      });
      const data = await res.json();
      assert(`Category seeded: ${cat}`, Array.isArray(data) && data.length > 0, `${data.length} items`);
    }
  } catch (err) {
    assert("Check Category Counts", false, err.message);
  }

  // TEST 2: Signup a New Test User
  const testEmail = `testuser_${Date.now()}@example.com`;
  const testPassword = "Password123!";
  let sessionData = null;
  let token = "";
  let userId = "";

  try {
    const signupRes = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: "local-anon-key-opportunity-hub-development",
      },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword,
        options: { data: { full_name: "Alex Mercer", name: "Alex Mercer" } },
      }),
    });
    sessionData = await signupRes.json();
    token = sessionData.access_token;
    userId = sessionData.user?.id;
    assert("User Signup (/auth/v1/signup)", Boolean(token && userId), `User: ${userId}`);
  } catch (err) {
    assert("User Signup", false, err.message);
  }

  // Construct @supabase/ssr compatible cookie
  const sessionObj = {
    access_token: token,
    token_type: "bearer",
    expires_in: sessionData?.expires_in || 604800,
    refresh_token: sessionData?.refresh_token || `ref-${token}`,
    user: sessionData?.user,
    expires_at: Math.floor(Date.now() / 1000) + 604800,
  };
  const cookieVal = "base64-" + Buffer.from(JSON.stringify(sessionObj)).toString("base64url");
  const cookieHeader = `sb-127-auth-token=${cookieVal}; path=/`;

  // TEST 3: Upload a Resume File to Local Storage
  const testResumePath = `${userId}/resume.txt`;
  const resumeText = `
Alex Mercer
Email: alex.mercer@example.com
Headline: Computer Science Undergraduate & Full-Stack Developer
Education: Bachelor of Science in Computer Science, University of Technology
Skills: Python, TypeScript, React, Next.js, Node.js, PyTorch, Docker, Git, SQL, Machine Learning
Interests: Artificial Intelligence, Open Source, Distributed Systems
Goals: Seeking summer software engineering internships and research fellowships.
Experience:
- Software Engineering Intern, OpenTech Labs (2025): Developed high-throughput REST APIs and React frontends.
- Undergraduate Researcher, AI Lab (2024 - 2025): Worked on computer vision and neural networks.
  `;

  try {
    const uploadRes = await fetch(`${SUPABASE_URL}/storage/v1/object/resumes/${testResumePath}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: "local-anon-key-opportunity-hub-development",
        "Content-Type": "text/plain",
        "x-upsert": "true",
      },
      body: resumeText,
    });
    const uploadData = await uploadRes.json();
    assert("Resume Upload to Storage (/storage/v1/object/resumes)", Boolean(uploadData.Key), `Key: ${uploadData.Key}`);

    // Verify download
    const downloadRes = await fetch(`${SUPABASE_URL}/storage/v1/object/resumes/${testResumePath}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: "local-anon-key-opportunity-hub-development",
      },
    });
    const downloadedText = await downloadRes.text();
    assert("Resume Download from Storage", downloadedText.includes("Alex Mercer"), `${downloadedText.length} bytes`);
  } catch (err) {
    assert("Resume Storage Flow", false, err.message);
  }

  // TEST 4: Cookie-based Session & Resume Analysis API
  try {
    const analyzeRes = await fetch(`${BASE_URL}/api/resume/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader,
      },
      body: JSON.stringify({
        path: testResumePath,
        goals: "Summer internship in AI/ML",
        interests: ["artificial intelligence", "web development"],
      }),
    });
    const analyzeData = await analyzeRes.json();
    assert(
      "Resume Analysis API (/api/resume/analyze)",
      Boolean(analyzeData?.analysis?.skills?.length > 0),
      `Detected skills: ${analyzeData?.analysis?.skills?.slice(0, 4)?.join(", ")}`
    );
  } catch (err) {
    assert("Resume Analysis API", false, err.message);
  }

  // TEST 5: Complete Profile Onboarding via /api/profile
  try {
    const profilePayload = {
      full_name: "Alex Mercer",
      user_type: "student",
      headline: "Aspiring Software Engineer & AI Researcher",
      current_level: "Undergraduate Student",
      education: "BS Computer Science",
      location: "San Francisco, CA",
      country: "United States",
      open_to_remote: true,
      skills: ["python", "react", "typescript", "machine learning", "docker", "git"],
      interests: ["artificial intelligence", "web development", "open source"],
      preferred_categories: ["internships", "research", "hackathons", "competitions", "scholarships", "courses"],
      experience: [
        {
          title: "Undergraduate Researcher",
          organization: "AI Systems Lab",
          period: "2024 - Present",
          summary: "Trained neural models and built web interfaces",
        },
      ],
      resume_path: testResumePath,
      resume_summary: "CS Student with strong Python, TypeScript and AI foundations.",
      onboarded: true,
    };

    const profileRes = await fetch(`${BASE_URL}/api/profile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader,
      },
      body: JSON.stringify(profilePayload),
    });
    const profileData = await profileRes.json();
    assert(
      "Profile Save & Match Generation (/api/profile)",
      Boolean(profileData?.ok),
      `User ${userId} onboarded, matches: ${profileData?.matches}`
    );

    // Verify matches were generated in user_matches table
    const matchesRes = await fetch(`${SUPABASE_URL}/rest/v1/user_matches?user_id=eq.${userId}&select=score,reasons,opportunity:opportunities(*)`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: "local-anon-key-opportunity-hub-development",
      },
    });
    const matchesData = await matchesRes.json();
    assert(
      "User Matches Generated in DB",
      Array.isArray(matchesData) && matchesData.length > 0,
      `${matchesData.length} opportunities matched, top score: ${matchesData[0]?.score}`
    );
  } catch (err) {
    assert("Profile & Matching Flow", false, err.message);
  }

  // TEST 6: Opportunity Sync API (/api/sync)
  try {
    const syncRes = await fetch(`${BASE_URL}/api/sync`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${CRON_SECRET}`,
      },
    });
    const syncData = await syncRes.json();
    assert(
      "Opportunity Sync Engine (/api/sync)",
      Boolean(syncData?.ok),
      `Sync completed in ${syncData?.ms}ms, duration: ${syncData?.duration_ms}ms`
    );
  } catch (err) {
    assert("Opportunity Sync Engine", false, err.message);
  }

  // TEST 7: AI Insight Generation API (/api/opportunities/[id]/insight)
  try {
    // Pick an opportunity id
    const oppRes = await fetch(`${SUPABASE_URL}/rest/v1/opportunities?limit=1`, {
      headers: { apikey: "local-anon-key-opportunity-hub-development" },
    });
    const [sampleOpp] = await oppRes.json();

    const insightRes = await fetch(`${BASE_URL}/api/opportunities/${sampleOpp.id}/insight`, {
      method: "POST",
      headers: {
        Cookie: cookieHeader,
      },
    });
    const insightData = await insightRes.json();
    assert(
      "AI Insight Generation (/api/opportunities/[id]/insight)",
      Boolean(insightData?.insight?.fit_summary && insightData?.insight?.tips?.length),
      `Insight: "${insightData?.insight?.fit_summary?.slice(0, 50)}..."`
    );
  } catch (err) {
    assert("AI Insight Generation", false, err.message);
  }

  // TEST 8: All 6 Finalized Dashboard Category URLs with Onboarded User
  try {
    for (const cat of CATEGORIES) {
      const pageRes = await fetch(`${BASE_URL}/dashboard/${cat}`, {
        headers: { Cookie: cookieHeader },
        redirect: "manual",
      });
      assert(`Category Page HTTP 200: /dashboard/${cat}`, pageRes.status === 200, `Status: ${pageRes.status}`);
    }
  } catch (err) {
    assert("Category Pages", false, err.message);
  }

  // TEST 9: Account Deletion (/api/profile)
  try {
    const deleteRes = await fetch(`${BASE_URL}/api/profile`, {
      method: "DELETE",
      headers: { Cookie: cookieHeader },
    });
    const deleteData = await deleteRes.json();
    assert("Account Deletion API (/api/profile)", Boolean(deleteData?.ok || deleteData?.success), `Result: ${JSON.stringify(deleteData)}`);

    // Verify user profile is deleted from DB
    const profileCheck = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
      headers: { apikey: "local-anon-key-opportunity-hub-development" },
    });
    const profileCheckData = await profileCheck.json();
    assert(
      "User Profile Deleted from DB",
      Array.isArray(profileCheckData) && profileCheckData.length === 0,
      `Remaining: ${profileCheckData?.length ?? 0}`,
    );

    // Verify storage files are wiped
    const storageCheck = await fetch(`${SUPABASE_URL}/storage/v1/object/resumes/${testResumePath}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: "local-anon-key-opportunity-hub-development",
      },
    });
    assert("User Storage Cleared", storageCheck.status === 404, `Storage status: ${storageCheck.status}`);
  } catch (err) {
    assert("Account Deletion Flow", false, err.message);
  }

  cleanup();

  console.log("\n=================================================");
  const total = results.length;
  const passed = results.filter((r) => r.pass).length;
  console.log(`🏁 TEST RESULTS: ${passed}/${total} PASSED`);
  console.log("=================================================");

  if (passed === total) {
    console.log("🎉 ALL VERIFICATION CHECKS PASSED PERFECTLY!");
    process.exit(0);
  } else {
    console.error("⚠️ Some tests failed.");
    process.exit(1);
  }
}

runTests();
