import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { analyzeResume, hasGeminiConfigured } from "@/lib/gemini";
import {
  extractResumeText,
  getResumeExtension,
  UnsupportedResumeFormatError,
} from "@/lib/resume-extract";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ResumeAnalysis } from "@/lib/types";

export const maxDuration = 120;

const MAX_FILE_BYTES = 10 * 1024 * 1024;

/**
 * Extracts pure text in memory from an uploaded .pdf, .doc, or .docx resume
 * (without saving the file anywhere) and extracts only the exact structured fields.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let buf: Buffer | null = null;
  let fileName = "resume.pdf";
  let userGoal = "";

  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json({ error: "Invalid request. Upload a resume file as multipart/form-data." }, { status: 400 });
    }

    const rawGoals = formData.get("goals");
    if (typeof rawGoals === "string") userGoal = rawGoals.trim();

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing resume file" }, { status: 400 });
    }

    if (!getResumeExtension(file.name)) {
      return NextResponse.json(
        { error: "Unsupported file type. Only .pdf, .doc, .docx, and .txt files are supported." },
        { status: 415 },
      );
    }

    if (file.size === 0) {
      return NextResponse.json({ error: "That document is empty." }, { status: 422 });
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: "File is over the 10 MB limit." }, { status: 413 });
    }

    buf = Buffer.from(await file.arrayBuffer());
    fileName = file.name;
  } else if (contentType.includes("application/json")) {
    const json = await request.json().catch(() => null);
    if (typeof json?.goals === "string") userGoal = json.goals.trim();
    if (json?.path) {
      const { data: fileData, error: dlErr } = await supabase.storage.from("resumes").download(json.path);
      if (dlErr || !fileData) {
        return NextResponse.json({ error: "Could not retrieve resume from storage." }, { status: 404 });
      }
      buf = Buffer.from(await fileData.arrayBuffer());
      fileName = json.path.split("/").pop() ?? "resume.txt";
    } else if (typeof json?.text === "string" && json.text.trim()) {
      buf = Buffer.from(json.text, "utf-8");
      fileName = "resume.txt";
    } else {
      return NextResponse.json({ error: "Missing resume file path or content" }, { status: 400 });
    }
  } else {
    return NextResponse.json({ error: "Unsupported Content-Type" }, { status: 400 });
  }

  let extractedText: string;
  try {
    extractedText = await extractResumeText(buf, fileName);
  } catch (err) {
    if (err instanceof UnsupportedResumeFormatError) {
      return NextResponse.json({ error: err.message }, { status: 415 });
    }
    console.error("resume text extraction failed", err);
    return NextResponse.json(
      { error: "Could not extract text from this document. Please check that the file is a valid .pdf, .doc, or .docx." },
      { status: 422 },
    );
  }

  if (!extractedText.trim()) {
    return NextResponse.json(
      { error: "That document looks empty or contains no readable text." },
      { status: 422 },
    );
  }

  // Same resume text as last time (re-upload, or the same CV saved as PDF instead of DOCX):
  // reuse the stored analysis instead of spending another Gemini call.
  const sourceHash = createHash("sha256")
    .update(`${extractedText.replace(/\s+/g, " ").trim()}\n::goal::${userGoal.toLowerCase()}`)
    .digest("hex")
    .slice(0, 24);
  const { data: existing } = await supabase.from("profiles").select("ai_profile").eq("id", user.id).maybeSingle();
  const previous = existing?.ai_profile as ResumeAnalysis | null | undefined;
  if (previous?.source_hash === sourceHash && (previous.is_resume === false || Array.isArray(previous.gaps))) {
    return NextResponse.json({ analysis: previous, cached: true });
  }

  try {
    const analysis: ResumeAnalysis = { ...(await analyzeResume(extractedText, userGoal)), source_hash: sourceHash };

    const admin = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase;
    await admin
      .from("profiles")
      .upsert(
        { id: user.id, email: user.email ?? null, resume_path: null, resume_summary: null, ai_profile: analysis },
        { onConflict: "id" },
      );

    return NextResponse.json({ analysis });
  } catch (err) {
    console.error("resume analysis failed", err);
    const unconfigured = !hasGeminiConfigured();
    return NextResponse.json(
      {
        error: unconfigured
          ? "AI is not configured on the server"
          : "Could not analyze this CV right now. Please try again in a moment.",
      },
      { status: unconfigured ? 500 : 502 },
    );
  }
}
