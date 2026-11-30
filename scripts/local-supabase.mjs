#!/usr/bin/env node
/**
 * Local Supabase-compatible Backend Engine
 * Provides Auth, Database (PostgREST), and Storage APIs locally on port 54321
 * Backed by native SQLite in Node.js 22+.
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT_DIR, "local-data");
const STORAGE_BASE_DIR = path.join(DATA_DIR, "storage");
const STORAGE_DIR = path.join(STORAGE_BASE_DIR, "resumes");
const DB_PATH = path.join(DATA_DIR, "opportunity-hub.db");

// Ensure directories exist
fs.mkdirSync(STORAGE_DIR, { recursive: true });
fs.mkdirSync(path.join(STORAGE_BASE_DIR, "avatars"), { recursive: true });

// Initialize SQLite database
const db = new DatabaseSync(DB_PATH);

// Pragmas for performance and consistency
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

// Initialize Schema matching Supabase 0001_init.sql
db.exec(`
  CREATE TABLE IF NOT EXISTS auth_users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    raw_user_meta_data TEXT DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    email TEXT,
    full_name TEXT,
    avatar_url TEXT,
    avatar_preset TEXT,
    user_type TEXT NOT NULL DEFAULT 'student',
    headline TEXT,
    current_level TEXT,
    education TEXT,
    goals TEXT,
    location TEXT,
    country TEXT,
    open_to_remote INTEGER NOT NULL DEFAULT 1,
    skills TEXT NOT NULL DEFAULT '[]',
    interests TEXT NOT NULL DEFAULT '[]',
    preferred_categories TEXT NOT NULL DEFAULT '[]',
    experience TEXT NOT NULL DEFAULT '[]',
    resume_path TEXT,
    resume_summary TEXT,
    ai_profile TEXT,
    onboarded INTEGER NOT NULL DEFAULT 0,
    plan TEXT NOT NULL DEFAULT 'free',
    email_notifications INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY(id) REFERENCES auth_users(id) ON DELETE CASCADE
  );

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
    cost_kind TEXT NOT NULL DEFAULT 'unknown',
    deadline_state TEXT NOT NULL DEFAULT 'check_source',
    reward TEXT,
    tags TEXT NOT NULL DEFAULT '[]',
    starts_at TEXT,
    ends_at TEXT,
    deadline TEXT,
    posted_at TEXT,
    source_hash TEXT,
    last_seen_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    canonical_key TEXT,
    enrichment_source TEXT NOT NULL DEFAULT 'rule_fallback',
    open_to_pakistan TEXT NOT NULL DEFAULT 'unknown',
    raw_sources TEXT NOT NULL DEFAULT '[]',
    source_description TEXT,
    dedupe_keys TEXT NOT NULL DEFAULT '[]',
    created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE(source, external_id)
  );

  CREATE TABLE IF NOT EXISTS sync_checkpoints (
    source_id TEXT NOT NULL,
    phase TEXT NOT NULL DEFAULT 'fetch',
    cursor TEXT,
    last_success_at TEXT,
    last_good_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (source_id, phase)
  );

  CREATE TABLE IF NOT EXISTS seen_urls (
    source_id TEXT NOT NULL,
    url_hash TEXT NOT NULL,
    canonical_url TEXT NOT NULL,
    first_seen_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_seen_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_status TEXT NOT NULL DEFAULT 'ok',
    PRIMARY KEY (source_id, url_hash)
  );

  CREATE TABLE IF NOT EXISTS user_matches (
    user_id TEXT NOT NULL,
    opportunity_id TEXT NOT NULL,
    score INTEGER NOT NULL,
    reasons TEXT NOT NULL DEFAULT '[]',
    created_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, opportunity_id),
    FOREIGN KEY(user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    FOREIGN KEY(opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS saved_opportunities (
    user_id TEXT NOT NULL,
    opportunity_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'saved',
    created_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, opportunity_id),
    FOREIGN KEY(user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    FOREIGN KEY(opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    opportunity_id TEXT,
    type TEXT NOT NULL DEFAULT 'match',
    title TEXT NOT NULL,
    body TEXT,
    read_at TEXT,
    emailed_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(user_id, opportunity_id, type),
    FOREIGN KEY(user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    FOREIGN KEY(opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ai_insights (
    user_id TEXT NOT NULL,
    opportunity_id TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, opportunity_id),
    FOREIGN KEY(user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    FOREIGN KEY(opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sync_runs (
    id TEXT PRIMARY KEY,
    started_at TEXT DEFAULT (datetime('now')),
    finished_at TEXT,
    results TEXT
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    opportunity_id TEXT,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    is_hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    FOREIGN KEY(opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_opportunities_category ON opportunities(category);
  CREATE INDEX IF NOT EXISTS idx_opportunities_deadline ON opportunities(deadline);
  CREATE INDEX IF NOT EXISTS idx_user_matches_user_score ON user_matches(user_id, score DESC);
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_chat_messages_user ON chat_messages(user_id, opportunity_id, created_at ASC);
`);

// Apply incremental schema migrations to existing local SQLite DB (0003_avatars, 0006_opportunity_ends_at)
function ensureColumn(table, column, typeSql) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${typeSql};`);
    console.log(`🔧 Local DB migration applied: added ${table}.${column}`);
  }
}
ensureColumn("profiles", "avatar_preset", "TEXT");
ensureColumn("opportunities", "ends_at", "TEXT");
ensureColumn("opportunities", "source_hash", "TEXT");
ensureColumn("opportunities", "last_seen_at", "TEXT");
ensureColumn("opportunities", "cost_kind", "TEXT NOT NULL DEFAULT 'unknown'");
ensureColumn("opportunities", "deadline_state", "TEXT NOT NULL DEFAULT 'check_source'");
ensureColumn("opportunities", "canonical_key", "TEXT");
ensureColumn("opportunities", "enrichment_source", "TEXT NOT NULL DEFAULT 'rule_fallback'");
ensureColumn("opportunities", "open_to_pakistan", "TEXT NOT NULL DEFAULT 'unknown'");
ensureColumn("opportunities", "raw_sources", "TEXT NOT NULL DEFAULT '[]'");
ensureColumn("opportunities", "source_description", "TEXT");
ensureColumn("opportunities", "dedupe_keys", "TEXT NOT NULL DEFAULT '[]'");
ensureColumn("profiles", "last_digest_at", "TEXT");
ensureColumn("saved_opportunities", "reminded_at", "TEXT");
// Normalize legacy SQLite space-separated timestamps ("YYYY-MM-DD HH:MM:SS") to ISO-8601 ("...T...Z")
// so PostgREST string comparisons (lt/gt against ISO timestamps) work identically to Postgres.
db.exec(`
  UPDATE opportunities
  SET updated_at = replace(updated_at, ' ', 'T') || 'Z'
  WHERE updated_at IS NOT NULL AND instr(updated_at, 'T') = 0;
  UPDATE opportunities
  SET created_at = replace(created_at, ' ', 'T') || 'Z'
  WHERE created_at IS NOT NULL AND instr(created_at, 'T') = 0;
`);

// Simple password hashing
function hashPassword(password) {
  return crypto.createHash("sha256").update(password + "opportunity_salt").digest("hex");
}

// Simple JWT generation and verification
const JWT_SECRET = "local-supabase-jwt-secret-key-32chars!";

function base64UrlEncode(obj) {
  return Buffer.from(JSON.stringify(obj))
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(str) {
  let b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  return JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
}

function createJWT(payload) {
  const header = { alg: "HS256", typ: "JWT" };
  const p = { ...payload, iat: Math.floor(Date.now() / 1000) };
  const encHeader = base64UrlEncode(header);
  const encPayload = base64UrlEncode(p);
  const signature = crypto
    .createHmac("sha256", JWT_SECRET)
    .update(`${encHeader}.${encPayload}`)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `${encHeader}.${encPayload}.${signature}`;
}

function verifyJWT(token) {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [encHeader, encPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac("sha256", JWT_SECRET)
    .update(`${encHeader}.${encPayload}`)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  if (signature !== expectedSig) return null;
  try {
    return base64UrlDecode(encPayload);
  } catch {
    return null;
  }
}

function getUserFromRequest(req) {
  const authHeader = req.headers["authorization"] || "";
  let token = authHeader.replace(/^Bearer\s+/i, "").trim();

  // If token is absent or is the public anon / service-role key, look inside cookies
  if (!token || token.includes("anon") || token.includes("service")) {
    const cookieHeader = req.headers["cookie"] || "";
    const match = cookieHeader.match(/sb-[^=]+-auth-token=([^;]+)/);
    if (match) {
      try {
        const decoded = decodeURIComponent(match[1]);
        const parsed = JSON.parse(decoded);
        token = Array.isArray(parsed) ? parsed[0] : parsed?.access_token || parsed;
      } catch {
        token = match[1];
      }
    }
  }

  if (!token || token.includes("anon") || token.includes("service")) return null;
  const payload = verifyJWT(token);
  if (!payload || !payload.sub) return null;
  const stmt = db.prepare("SELECT * FROM auth_users WHERE id = ?");
  return stmt.get(payload.sub) || null;
}

// Convert SQLite row to PostgREST JSON format
const JSON_COLUMNS = new Set([
  "skills",
  "interests",
  "preferred_categories",
  "experience",
  "ai_profile",
  "tags",
  "reasons",
  "content",
  "results",
  "raw_user_meta_data",
  "dedupe_keys",
  "raw_sources",
]);

const BOOLEAN_COLUMNS = new Set([
  "open_to_remote",
  "onboarded",
  "email_notifications",
  "is_remote",
  "is_free",
  "is_hidden",
]);

function formatRow(row) {
  if (!row) return row;
  const out = { ...row };
  for (const key of Object.keys(out)) {
    if (JSON_COLUMNS.has(key)) {
      if (typeof out[key] === "string") {
        // Plain-text columns like chat_messages.content should stay strings (only parse JSON objects/arrays).
        const trimmed = out[key].trim();
        if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
          try {
            out[key] = JSON.parse(out[key]);
          } catch {
            // Keep original string if not valid JSON
          }
        }
      }
    } else if (BOOLEAN_COLUMNS.has(key)) {
      out[key] = Boolean(out[key]);
    }
  }
  return out;
}

function sanitizeValue(key, val) {
  if (val === null || val === undefined) return null;
  if (JSON_COLUMNS.has(key)) {
    return typeof val === "string" ? val : JSON.stringify(val);
  }
  if (BOOLEAN_COLUMNS.has(key)) {
    return val ? 1 : 0;
  }
  return val;
}

// Parse request body helper
async function parseBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks);
      const contentType = req.headers["content-type"] || "";
      if (contentType.includes("application/json")) {
        try {
          resolve(JSON.parse(raw.toString("utf8")));
        } catch {
          resolve(null);
        }
      } else {
        resolve(raw);
      }
    });
  });
}

function sendJson(res, statusCode, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body),
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Expose-Headers": "Content-Range, Range, Content-Length, Location",
    ...headers,
  });
  res.end(body);
}

// Parse PostgREST filter parameters
function parsePostgrestQuery(urlSearchParams) {
  const whereClauses = [];
  const params = [];
  let limit = null;
  let offset = 0;
  let orderBy = null;
  let select = "*";

  for (const [key, rawVal] of urlSearchParams.entries()) {
    if (key === "select") {
      select = rawVal;
      continue;
    }
    if (key === "limit") {
      limit = parseInt(rawVal, 10);
      continue;
    }
    if (key === "offset") {
      offset = parseInt(rawVal, 10);
      continue;
    }
    if (key === "order") {
      // e.g. score.desc or deadline.asc.nullslast or created_at.desc
      const parts = rawVal.split(".");
      const col = parts[0];
      const dir = parts[1]?.toUpperCase() === "ASC" ? "ASC" : "DESC";
      const nulls = parts[2]?.toUpperCase() === "NULLSLAST" ? " NULLS LAST" : parts[2]?.toUpperCase() === "NULLSFIRST" ? " NULLS FIRST" : "";
      orderBy = `${col} ${dir}${nulls}`;
      continue;
    }

    if (key === "or") {
      // e.g. or=(deadline.is.null,deadline.gt.2026-11-21T...)
      // or e.g. or=(title.ilike.%q%,organization.ilike.%q%,location.ilike.%q%)
      const content = rawVal.replace(/^\(|\)$/g, "");
      const orParts = content.split(",").map((p) => p.trim());
      const orSqls = [];
      for (const part of orParts) {
        if (part.includes(".is.not.null")) {
          const col = part.split(".is.not.null")[0];
          orSqls.push(`${col} IS NOT NULL`);
        } else if (part.includes(".is.null")) {
          const col = part.split(".is.null")[0];
          orSqls.push(`${col} IS NULL`);
        } else if (part.includes(".gte.")) {
          const [col, v] = part.split(".gte.");
          orSqls.push(`${col} >= ?`);
          params.push(v);
        } else if (part.includes(".gt.")) {
          const [col, v] = part.split(".gt.");
          orSqls.push(`${col} > ?`);
          params.push(v);
        } else if (part.includes(".lte.")) {
          const [col, v] = part.split(".lte.");
          orSqls.push(`${col} <= ?`);
          params.push(v);
        } else if (part.includes(".lt.")) {
          const [col, v] = part.split(".lt.");
          orSqls.push(`${col} < ?`);
          params.push(v);
        } else if (part.includes(".ilike.")) {
          const [col, v] = part.split(".ilike.");
          orSqls.push(`${col} LIKE ? COLLATE NOCASE`);
          params.push(v);
        } else if (part.includes(".neq.")) {
          const [col, v] = part.split(".neq.");
          orSqls.push(`${col} != ?`);
          params.push(v === "true" ? 1 : v === "false" ? 0 : v);
        } else if (part.includes(".eq.")) {
          const [col, v] = part.split(".eq.");
          orSqls.push(`${col} = ?`);
          params.push(v === "true" ? 1 : v === "false" ? 0 : v);
        }
      }
      if (orSqls.length) {
        whereClauses.push(`(${orSqls.join(" OR ")})`);
      }
      continue;
    }

    // Standard column conditions
    if (rawVal.startsWith("eq.")) {
      const v = rawVal.slice(3);
      whereClauses.push(`${key} = ?`);
      params.push(v === "true" ? 1 : v === "false" ? 0 : v);
    } else if (rawVal.startsWith("neq.")) {
      const v = rawVal.slice(4);
      whereClauses.push(`${key} != ?`);
      params.push(v === "true" ? 1 : v === "false" ? 0 : v);
    } else if (rawVal.startsWith("gt.")) {
      whereClauses.push(`${key} > ?`);
      params.push(rawVal.slice(3));
    } else if (rawVal.startsWith("gte.")) {
      whereClauses.push(`${key} >= ?`);
      params.push(rawVal.slice(4));
    } else if (rawVal.startsWith("lt.")) {
      whereClauses.push(`${key} < ?`);
      params.push(rawVal.slice(3));
    } else if (rawVal.startsWith("lte.")) {
      whereClauses.push(`${key} <= ?`);
      params.push(rawVal.slice(4));
    } else if (rawVal.startsWith("is.null")) {
      whereClauses.push(`${key} IS NULL`);
    } else if (rawVal.startsWith("is.not.null")) {
      whereClauses.push(`${key} IS NOT NULL`);
    } else if (rawVal.startsWith("in.")) {
      const items = rawVal
        .slice(3)
        .replace(/^\(|\)$/g, "")
        .split(",")
        .map((s) => s.trim().replace(/^"|"$/g, ""))
        .filter(Boolean);
      if (items.length) {
        whereClauses.push(`${key} IN (${items.map(() => "?").join(",")})`);
        params.push(...items);
      } else {
        whereClauses.push("1 = 0");
      }
    } else if (rawVal.startsWith("not.in.")) {
      const items = rawVal
        .slice(7)
        .replace(/^\(|\)$/g, "")
        .split(",")
        .map((s) => s.trim().replace(/^"|"$/g, ""))
        .filter(Boolean);
      if (items.length) {
        whereClauses.push(`${key} NOT IN (${items.map(() => "?").join(",")})`);
        params.push(...items);
      }
    } else if (rawVal.startsWith("not.eq.")) {
      const v = rawVal.slice(7);
      whereClauses.push(`${key} != ?`);
      params.push(v === "true" ? 1 : v === "false" ? 0 : v);
    } else if (rawVal.startsWith("not.is.null")) {
      whereClauses.push(`${key} IS NOT NULL`);
    } else if (rawVal.startsWith("ilike.")) {
      whereClauses.push(`${key} LIKE ? COLLATE NOCASE`);
      params.push(rawVal.slice(6));
    } else if (rawVal.startsWith("ov.")) {
      // PostgREST array overlaps: e.g. dedupe_keys=ov.{k1,k2} or ov.{"k1","k2"}
      const items = rawVal
        .slice(3)
        .replace(/^\{|\}$/g, "")
        .split(",")
        .map((s) => s.trim().replace(/^"|"$/g, ""))
        .filter(Boolean);
      if (items.length) {
        whereClauses.push(
          `(${key} IS NOT NULL AND json_valid(${key}) AND EXISTS (SELECT 1 FROM json_each(${key}) WHERE value IN (${items.map(() => "?").join(",")})))`
        );
        params.push(...items);
      } else {
        whereClauses.push("1 = 0");
      }
    }
  }

  return { whereClauses, params, limit, offset, orderBy, select };
}

// HTTP Server
const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || "127.0.0.1:54321"}`);
    const pathname = parsedUrl.pathname;
    const method = req.method.toUpperCase();

  // Handle CORS Preflight
  if (method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Expose-Headers": "*",
    });
    return res.end();
  }

  // ---------------------------------------------------------------------------
  // AUTH ROUTES (/auth/v1/...)
  // ---------------------------------------------------------------------------
  if (pathname.startsWith("/auth/v1/")) {
    const authSub = pathname.replace("/auth/v1/", "").split("/")[0];

    // POST /auth/v1/signup
    if (authSub === "signup" && method === "POST") {
      const body = await parseBody(req);
      const email = body?.email?.toLowerCase()?.trim();
      const password = body?.password;
      const metadata = body?.options?.data || body?.data || {};

      if (!email || !password) {
        return sendJson(res, 400, { error: "Email and password required" });
      }

      const existing = db.prepare("SELECT id FROM auth_users WHERE email = ?").get(email);
      if (existing) {
        return sendJson(res, 400, { error: "User already registered", message: "User already registered" });
      }

      const userId = crypto.randomUUID();
      const now = new Date().toISOString();
      const passwordHash = hashPassword(password);
      const rawMeta = JSON.stringify(metadata);

      db.prepare(
        "INSERT INTO auth_users (id, email, password_hash, raw_user_meta_data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
      ).run(userId, email, passwordHash, rawMeta, now, now);

      // Auto-create profile (matching 0001_init.sql handle_new_user trigger)
      const fullName = metadata.full_name || metadata.name || email.split("@")[0];
      db.prepare(
        "INSERT OR IGNORE INTO profiles (id, email, full_name, avatar_url, user_type, onboarded, plan, created_at, updated_at) VALUES (?, ?, ?, ?, 'student', 0, 'free', ?, ?)"
      ).run(userId, email, fullName, metadata.avatar_url || null, now, now);

      const token = createJWT({ sub: userId, email, role: "authenticated", aud: "authenticated" });
      const user = {
        id: userId,
        aud: "authenticated",
        role: "authenticated",
        email,
        user_metadata: metadata,
        app_metadata: { provider: "email", providers: ["email"] },
        created_at: now,
        updated_at: now,
      };

      return sendJson(res, 200, {
        access_token: token,
        token_type: "bearer",
        expires_in: 604800,
        refresh_token: `ref-${token}`,
        user,
      });
    }

    // POST /auth/v1/token?grant_type=password
    if (authSub === "token" && method === "POST") {
      const body = await parseBody(req);
      const email = body?.email?.toLowerCase()?.trim();
      const password = body?.password;

      if (!email || !password) {
        return sendJson(res, 400, { error: "Invalid login credentials", message: "Invalid login credentials" });
      }

      const userRow = db.prepare("SELECT * FROM auth_users WHERE email = ?").get(email);
      if (!userRow || userRow.password_hash !== hashPassword(password)) {
        return sendJson(res, 400, { error: "Invalid login credentials", message: "Invalid login credentials" });
      }

      let meta = {};
      try {
        meta = JSON.parse(userRow.raw_user_meta_data || "{}");
      } catch {}

      const token = createJWT({ sub: userRow.id, email: userRow.email, role: "authenticated", aud: "authenticated" });
      const user = {
        id: userRow.id,
        aud: "authenticated",
        role: "authenticated",
        email: userRow.email,
        user_metadata: meta,
        app_metadata: { provider: "email", providers: ["email"] },
        created_at: userRow.created_at,
        updated_at: userRow.updated_at,
      };

      return sendJson(res, 200, {
        access_token: token,
        token_type: "bearer",
        expires_in: 604800,
        refresh_token: `ref-${token}`,
        user,
      });
    }

    // GET /auth/v1/user
    if (authSub === "user" && method === "GET") {
      const userRow = getUserFromRequest(req);
      if (!userRow) {
        return sendJson(res, 401, { error: "Unauthorized", message: "JWT expired or invalid" });
      }
      let meta = {};
      try {
        meta = JSON.parse(userRow.raw_user_meta_data || "{}");
      } catch {}
      return sendJson(res, 200, {
        id: userRow.id,
        aud: "authenticated",
        role: "authenticated",
        email: userRow.email,
        user_metadata: meta,
        app_metadata: { provider: "email", providers: ["email"] },
        created_at: userRow.created_at,
        updated_at: userRow.updated_at,
      });
    }

    // POST /auth/v1/logout
    if (authSub === "logout" && method === "POST") {
      return sendJson(res, 200, {});
    }

    // POST /auth/v1/recover
    if (authSub === "recover" && method === "POST") {
      return sendJson(res, 200, {});
    }

    // DELETE /auth/v1/admin/users/:id
    if (pathname.startsWith("/auth/v1/admin/users/") && method === "DELETE") {
      const deleteUserId = pathname.replace("/auth/v1/admin/users/", "").split("?")[0];
      try {
        db.prepare("DELETE FROM auth_users WHERE id = ?").run(deleteUserId);
      } catch {}
      return sendJson(res, 200, { user: { id: deleteUserId } });
    }

    // GET /auth/v1/admin/users/:id
    if (pathname.startsWith("/auth/v1/admin/users/") && method === "GET") {
      const getUserId = pathname.replace("/auth/v1/admin/users/", "").split("?")[0];
      const userRow = db.prepare("SELECT * FROM auth_users WHERE id = ?").get(getUserId);
      if (!userRow) return sendJson(res, 404, { error: "User not found" });
      return sendJson(res, 200, {
        id: userRow.id,
        aud: "authenticated",
        role: "authenticated",
        email: userRow.email,
        created_at: userRow.created_at,
        updated_at: userRow.updated_at,
      });
    }
  }

// Extract file content from multipart/form-data payload
function extractMultipartFile(rawBuffer, contentType) {
  if (!Buffer.isBuffer(rawBuffer)) return rawBuffer;
  const boundaryMatch = (contentType || "").match(/boundary=([^;]+)/i);
  if (!boundaryMatch) return rawBuffer;
  const boundary = boundaryMatch[1].trim().replace(/^"|"$/g, "");
  const delimiter = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from("\r\n\r\n");

  let startIdx = rawBuffer.indexOf(delimiter);
  if (startIdx === -1) return rawBuffer;

  while (startIdx !== -1) {
    const nextStart = rawBuffer.indexOf(delimiter, startIdx + delimiter.length);
    if (nextStart === -1) break;
    const partBuffer = rawBuffer.subarray(startIdx + delimiter.length, nextStart);
    const sepIdx = partBuffer.indexOf(headerSep);
    if (sepIdx !== -1) {
      const headerStr = partBuffer.subarray(0, sepIdx).toString("utf8");
      // Find the file part
      if (headerStr.includes("filename=") || headerStr.includes("name=\"file\"") || headerStr.includes("name=\"\"")) {
        let fileData = partBuffer.subarray(sepIdx + headerSep.length);
        if (fileData.length >= 2 && fileData[fileData.length - 2] === 0x0d && fileData[fileData.length - 1] === 0x0a) {
          fileData = fileData.subarray(0, fileData.length - 2);
        }
        return fileData;
      }
    }
    startIdx = nextStart;
  }
  return rawBuffer;
}

  // ---------------------------------------------------------------------------
  // STORAGE ROUTES (/storage/v1/object/...)
  // ---------------------------------------------------------------------------
  if (pathname.startsWith("/storage/v1/object/list/")) {
    const bucket = pathname.replace(/^\/storage\/v1\/object\/list\/?/, "").split("/")[0].split("?")[0];
    const body = await parseBody(req).catch(() => ({}));
    const prefix = typeof body?.prefix === "string" ? body.prefix.trim() : "";
    const limit = typeof body?.limit === "number" ? body.limit : 100;
    const offset = typeof body?.offset === "number" ? body.offset : 0;

    const bucketDir = path.join(STORAGE_BASE_DIR, bucket);
    const targetDir = prefix ? path.join(bucketDir, prefix) : bucketDir;

    if (!fs.existsSync(targetDir)) {
      return sendJson(res, 200, []);
    }

    try {
      const entries = fs.readdirSync(targetDir, { withFileTypes: true });
      const items = entries.map((e) => {
        const full = path.join(targetDir, e.name);
        try {
          const st = fs.statSync(full);
          return {
            name: e.name,
            id: e.name,
            updated_at: st.mtime.toISOString(),
            created_at: st.birthtime.toISOString(),
            last_accessed_at: st.atime.toISOString(),
            metadata: { size: st.size, mimetype: "application/octet-stream" },
          };
        } catch {
          return { name: e.name, id: e.name };
        }
      });
      return sendJson(res, 200, items.slice(offset, offset + limit));
    } catch {
      return sendJson(res, 200, []);
    }
  }

  if (pathname.startsWith("/storage/v1/object/")) {
    const subPath = pathname.replace(/^\/storage\/v1\/object\/?/, "");
    const parts = subPath.split("/");
    const bucket = parts[0] ? decodeURIComponent(parts[0]) : "resumes";
    const rawPath = parts.slice(1).join("/");
    const decodedPath = decodeURIComponent(rawPath);
    const bucketDir = path.join(STORAGE_BASE_DIR, bucket);
    fs.mkdirSync(bucketDir, { recursive: true });

    // DELETE batch on /storage/v1/object/:bucket (with { prefixes: [...] })
    if (method === "DELETE" && !decodedPath) {
      const body = await parseBody(req).catch(() => ({}));
      const prefixes = Array.isArray(body?.prefixes) ? body.prefixes : [];
      for (const p of prefixes) {
        const target = path.join(bucketDir, p);
        if (fs.existsSync(target)) {
          try {
            if (fs.statSync(target).isDirectory()) {
              fs.rmSync(target, { recursive: true, force: true });
            } else {
              fs.unlinkSync(target);
            }
          } catch {}
        }
      }
      return sendJson(res, 200, prefixes.map((p) => ({ name: p })));
    }

    const targetFile = path.join(bucketDir, decodedPath);

    // DELETE single file
    if (method === "DELETE") {
      if (fs.existsSync(targetFile)) {
        try {
          if (fs.statSync(targetFile).isDirectory()) {
            fs.rmSync(targetFile, { recursive: true, force: true });
          } else {
            fs.unlinkSync(targetFile);
          }
        } catch {}
      }
      return sendJson(res, 200, { message: "Successfully deleted" });
    }

    // POST / PUT: Upload file
    if (method === "POST" || method === "PUT") {
      fs.mkdirSync(path.dirname(targetFile), { recursive: true });
      const buffer = await parseBody(req);
      const cType = req.headers["content-type"] || "";
      const cleanedBuffer = extractMultipartFile(buffer, cType);
      if (Buffer.isBuffer(cleanedBuffer)) {
        fs.writeFileSync(targetFile, cleanedBuffer);
      } else {
        fs.writeFileSync(targetFile, JSON.stringify(cleanedBuffer));
      }
      return sendJson(res, 200, {
        Key: `${bucket}/${decodedPath}`,
        Id: decodedPath,
        Message: "Successfully uploaded",
      });
    }

    // GET: Download file
    if (method === "GET") {
      if (!fs.existsSync(targetFile)) {
        return sendJson(res, 404, { error: "File not found" });
      }
      const data = fs.readFileSync(targetFile);
      const ext = path.extname(targetFile).toLowerCase();
      const mimeTypes = {
        ".pdf": "application/pdf",
        ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".txt": "text/plain",
        ".md": "text/markdown",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
      };
      res.writeHead(200, {
        "Content-Type": mimeTypes[ext] || "application/octet-stream",
        "Content-Length": data.length,
        "Access-Control-Allow-Origin": "*",
      });
      return res.end(data);
    }
  }

  // ---------------------------------------------------------------------------
  // POSTGREST REST API ROUTES (/rest/v1/:table)
  // ---------------------------------------------------------------------------
  if (pathname.startsWith("/rest/v1/")) {
    const table = pathname.replace("/rest/v1/", "").split("/")[0].split("?")[0];
    const VALID_TABLES = new Set([
      "profiles",
      "opportunities",
      "user_matches",
      "saved_opportunities",
      "notifications",
      "ai_insights",
      "sync_runs",
      "chat_messages",
      "sync_checkpoints",
      "seen_urls",
    ]);

    if (!VALID_TABLES.has(table)) {
      return sendJson(res, 404, { error: `Table '${table}' not found` });
    }

    const preferHeader = req.headers["prefer"] || "";
    const acceptHeader = req.headers["accept"] || "";
    const isSingle = acceptHeader.includes("application/vnd.pgrst.object+json");
    const { whereClauses, params, limit, offset, orderBy, select } = parsePostgrestQuery(parsedUrl.searchParams);

    // ---------------- GET / HEAD ----------------
    if (method === "GET" || method === "HEAD") {
      let countSql = `SELECT COUNT(*) as count FROM ${table}`;
      if (whereClauses.length) countSql += ` WHERE ${whereClauses.join(" AND ")}`;
      const countRow = db.prepare(countSql).get(...params);
      const totalCount = countRow ? countRow.count : 0;

      if (method === "HEAD") {
        res.writeHead(200, {
          "Content-Range": `*/${totalCount}`,
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Expose-Headers": "Content-Range",
        });
        return res.end();
      }

      // Handle joined queries (e.g. user_matches/saved_opportunities/notifications with opportunity:opportunities(*))
      const hasJoinedOpp = (table === "user_matches" || table === "saved_opportunities" || table === "notifications") && select.includes("opportunity");

      let querySql = `SELECT * FROM ${table}`;
      if (whereClauses.length) {
        querySql += ` WHERE ${whereClauses.join(" AND ")}`;
      }
      if (orderBy) {
        querySql += ` ORDER BY ${orderBy}`;
      }
      // Support PostgREST Range header (e.g. "Range: 0-999" from supabase.range(from, to))
      let effLimit = limit;
      let effOffset = offset;
      const rangeHeader = req.headers["range"];
      if (rangeHeader && typeof rangeHeader === "string" && /^\d+-\d+$/.test(rangeHeader.trim())) {
        const [rStart, rEnd] = rangeHeader.trim().split("-").map((n) => parseInt(n, 10));
        effOffset = rStart;
        effLimit = Math.max(0, rEnd - rStart + 1);
      }

      if (effLimit !== null) {
        querySql += ` LIMIT ${effLimit}`;
      }
      if (effOffset > 0) {
        querySql += ` OFFSET ${effOffset}`;
      }

      const rows = db.prepare(querySql).all(...params).map(formatRow);

      if (hasJoinedOpp && rows.length > 0) {
        const oppIds = [...new Set(rows.map((r) => r.opportunity_id).filter(Boolean))];
        if (oppIds.length > 0) {
          const oppStmt = db.prepare(
            `SELECT * FROM opportunities WHERE id IN (${oppIds.map(() => "?").join(",")})`
          );
          const oppMap = new Map();
          for (const oppRow of oppStmt.all(...oppIds).map(formatRow)) {
            oppMap.set(oppRow.id, oppRow);
          }
          for (const r of rows) {
            r.opportunity = oppMap.get(r.opportunity_id) || null;
          }
        } else {
          for (const r of rows) {
            r.opportunity = null;
          }
        }
      }

      if (isSingle) {
        if (!rows.length) {
          return sendJson(res, 406, { error: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" });
        }
        return sendJson(res, 200, rows[0], {
          "Content-Range": `0-0/${totalCount}`,
        });
      }

      return sendJson(res, 200, rows, {
        "Content-Range": rows.length > 0 ? `0-${rows.length - 1}/${totalCount}` : `*/${totalCount}`,
      });
    }

    // ---------------- POST (Insert / Upsert) ----------------
    if (method === "POST") {
      const body = await parseBody(req);
      if (!body) return sendJson(res, 400, { error: "Invalid payload" });
      const records = Array.isArray(body) ? body : [body];
      const inserted = [];

      const TABLES_WITH_UPDATED_AT = new Set(["profiles", "opportunities", "auth_users", "sync_checkpoints"]);
      const nowIso = new Date().toISOString();

      for (const item of records) {
        const itemCopy = { ...item };
        const hadId = Boolean(itemCopy.id);
        if (!hadId && (table === "opportunities" || table === "notifications" || table === "sync_runs" || table === "chat_messages")) {
          itemCopy.id = crypto.randomUUID();
        }
        if (TABLES_WITH_UPDATED_AT.has(table) && !itemCopy.updated_at) {
          itemCopy.updated_at = nowIso;
        }
        if (table === "sync_runs" && !itemCopy.started_at) {
          itemCopy.started_at = nowIso;
        }

        const keys = Object.keys(itemCopy);
        const cols = keys.join(", ");
        const placeholders = keys.map(() => "?").join(", ");
        const values = keys.map((k) => sanitizeValue(k, itemCopy[k]));

        // Conflict resolution (never overwrite primary key `id` when merging duplicates!)
        let conflictClause = "";
        if (preferHeader.includes("resolution=merge-duplicates")) {
          if (table === "opportunities") {
            const updateCols = keys
              .filter((k) => k !== "id" && k !== "source" && k !== "external_id")
              .map((k) => `${k} = excluded.${k}`)
              .join(", ");
            conflictClause = `ON CONFLICT(source, external_id) DO UPDATE SET ${updateCols}`;
          } else if (table === "user_matches") {
            const updateCols = keys.filter((k) => k !== "user_id" && k !== "opportunity_id").map((k) => `${k} = excluded.${k}`).join(", ");
            conflictClause = `ON CONFLICT(user_id, opportunity_id) DO UPDATE SET ${updateCols}`;
          } else if (table === "saved_opportunities") {
            conflictClause = "ON CONFLICT(user_id, opportunity_id) DO UPDATE SET status = excluded.status";
          } else if (table === "notifications") {
            conflictClause = "ON CONFLICT(user_id, opportunity_id, type) DO UPDATE SET title = excluded.title, body = excluded.body";
          } else if (table === "ai_insights") {
            conflictClause = "ON CONFLICT(user_id, opportunity_id) DO UPDATE SET content = excluded.content";
          } else if (table === "profiles") {
            const updateCols = keys.filter((k) => k !== "id").map((k) => `${k} = excluded.${k}`).join(", ");
            conflictClause = `ON CONFLICT(id) DO UPDATE SET ${updateCols}`;
          } else if (table === "sync_checkpoints") {
            const updateCols = keys.filter((k) => k !== "source_id" && k !== "phase").map((k) => `${k} = excluded.${k}`).join(", ");
            conflictClause = `ON CONFLICT(source_id, phase) DO UPDATE SET ${updateCols}`;
          } else if (table === "seen_urls") {
            const updateCols = keys.filter((k) => k !== "source_id" && k !== "url_hash").map((k) => `${k} = excluded.${k}`).join(", ");
            conflictClause = `ON CONFLICT(source_id, url_hash) DO UPDATE SET ${updateCols}`;
          }
        } else if (preferHeader.includes("resolution=ignore-duplicates") || preferHeader.includes("ignore-duplicates")) {
          conflictClause = "ON CONFLICT DO NOTHING";
        }

        const insertSql = `INSERT INTO ${table} (${cols}) VALUES (${placeholders}) ${conflictClause}`;
        try {
          db.prepare(insertSql).run(...values);
          inserted.push(itemCopy);
        } catch (e) {
          if (!preferHeader.includes("ignore-duplicates")) {
            console.error(`Insert error on ${table}:`, e.message);
            return sendJson(res, 400, { error: e.message, message: e.message });
          }
        }
      }

      if (isSingle) {
        return sendJson(res, 201, inserted[0] || {});
      }
      return sendJson(res, 201, inserted);
    }

    // ---------------- PATCH (Update) ----------------
    if (method === "PATCH") {
      const body = await parseBody(req);
      if (!body) return sendJson(res, 400, { error: "Invalid payload" });

      const updates = [];
      const updateParams = [];
      for (const [k, v] of Object.entries(body)) {
        updates.push(`${k} = ?`);
        updateParams.push(sanitizeValue(k, v));
      }

      const TABLES_WITH_UPDATED_AT = new Set(["profiles", "opportunities", "auth_users"]);
      if (TABLES_WITH_UPDATED_AT.has(table) && !body.updated_at) {
        updates.push("updated_at = ?");
        updateParams.push(new Date().toISOString());
      }

      let patchSql = `UPDATE ${table} SET ${updates.join(", ")}`;
      if (whereClauses.length) {
        patchSql += ` WHERE ${whereClauses.join(" AND ")}`;
      }

      try {
        db.prepare(patchSql).run(...updateParams, ...params);
      } catch (err) {
        console.error(`Patch error on ${table}:`, err.message);
        return sendJson(res, 400, { error: err.message });
      }

      // Return updated rows if requested
      let fetchSql = `SELECT * FROM ${table}`;
      if (whereClauses.length) fetchSql += ` WHERE ${whereClauses.join(" AND ")}`;
      const updatedRows = db.prepare(fetchSql).all(...params).map(formatRow);

      if (isSingle) {
        return sendJson(res, 200, updatedRows[0] || {});
      }
      return sendJson(res, 200, updatedRows);
    }

    // ---------------- DELETE ----------------
    if (method === "DELETE") {
      let delSql = `DELETE FROM ${table}`;
      if (whereClauses.length) {
        delSql += ` WHERE ${whereClauses.join(" AND ")}`;
      }
      db.prepare(delSql).run(...params);
      return sendJson(res, 200, []);
    }
  }

  // Fallback 404
  sendJson(res, 404, { error: "Endpoint not found" });
  } catch (err) {
    console.error("Local Supabase request error:", err);
    sendJson(res, 500, { error: "Internal Server Error", message: err.message });
  }
});

process.on("uncaughtException", (err) => {
  console.error("Local Supabase uncaught exception:", err);
});
process.on("unhandledRejection", (reason) => {
  console.error("Local Supabase unhandled rejection:", reason);
});

const PORT = 54321;
server.listen(PORT, "127.0.0.1", () => {
  console.log(`\n=============================================================`);
  console.log(`⚡ Local Supabase Backend Engine is RUNNING on http://127.0.0.1:${PORT}`);
  console.log(`📁 Database: ${DB_PATH}`);
  console.log(`📦 Storage:  ${STORAGE_DIR}`);
  console.log(`=============================================================\n`);
});

export { server, db, parsePostgrestQuery };
