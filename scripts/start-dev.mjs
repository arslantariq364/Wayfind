#!/usr/bin/env node
/**
 * One-command launcher:
 * 1. Checks and starts the Local Supabase Engine (Port 54321)
 * 2. Seeds initial opportunity data if database is fresh
 * 3. Launches Next.js dev server (Port 3000)
 */

import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

// Ensure .env.local exists
const envLocalPath = path.join(ROOT_DIR, ".env.local");
if (!fs.existsSync(envLocalPath)) {
  const envContent = `# Local Supabase Engine (Zero External Setup Needed)
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=local-anon-key-opportunity-hub-development
SUPABASE_SERVICE_ROLE_KEY=local-service-role-key-opportunity-hub-development

# Google AI Studio (Get your key from https://aistudio.google.com/apikey)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash

# Sync / Cron Security
CRON_SECRET=local-cron-secret-opportunity-hub

NEXT_PUBLIC_SITE_URL=http://localhost:3000
`;
  fs.writeFileSync(envLocalPath, envContent);
  console.log("📝 Created default .env.local with local Supabase configuration.");
}

async function isPortOpen(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/rest/v1/opportunities?limit=1`, () => {
      resolve(true);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function start() {
  console.log("\n==================================================================");
  console.log("🚀 STARTING OPPORTUNITY FINDER LOCAL ENVIRONMENT");
  console.log("==================================================================");

  let localBackendProcess = null;
  const backendAlreadyRunning = await isPortOpen(54321);

  if (!backendAlreadyRunning) {
    console.log("⚡ Starting Local Supabase Backend Engine on port 54321...");
    localBackendProcess = spawn("node", ["scripts/local-supabase.mjs"], {
      cwd: ROOT_DIR,
      stdio: "inherit",
    });

    // Wait for backend to be ready
    let attempts = 0;
    while (attempts < 20) {
      await new Promise((r) => setTimeout(r, 200));
      if (await isPortOpen(54321)) break;
      attempts++;
    }
  } else {
    console.log("⚡ Local Supabase Backend Engine is already running on port 54321.");
  }

  // Check if opportunities need seeding
  try {
    const seedCheck = await new Promise((resolve) => {
      http.get("http://127.0.0.1:54321/rest/v1/opportunities?limit=1", (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            const arr = JSON.parse(data);
            resolve(Array.isArray(arr) && arr.length > 0);
          } catch {
            resolve(false);
          }
        });
      }).on("error", () => resolve(false));
    });

    if (!seedCheck) {
      console.log("🌱 Database has no opportunities yet. Seeding 6 finalized categories...");
      const seedProc = spawn("node", ["scripts/seed-opportunities.mjs"], {
        cwd: ROOT_DIR,
        stdio: "inherit",
      });
      await new Promise((r) => seedProc.on("close", r));
    }
  } catch (err) {
    console.warn("Could not check seed status:", err.message);
  }

  // Forward extra args to next dev (e.g. -p 3000)
  const args = ["dev", ...process.argv.slice(2)];
  console.log(`\n💻 Launching Next.js frontend (next ${args.join(" ")})...\n`);

  const nextProcess = spawn("npx", ["next", ...args], {
    cwd: ROOT_DIR,
    stdio: "inherit",
    shell: true,
  });

  const cleanup = () => {
    if (localBackendProcess) {
      console.log("\nStopping local backend...");
      localBackendProcess.kill();
    }
    if (nextProcess) {
      nextProcess.kill();
    }
    process.exit(0);
  };

  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);
  nextProcess.on("close", (code) => {
    if (localBackendProcess) localBackendProcess.kill();
    process.exit(code || 0);
  });
}

start();
