import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { streamWayfindAgent } from "@/lib/agent/graph";
import { isCategoryAllowed } from "@/lib/categories";
import { hasGeminiConfigured } from "@/lib/gemini";
import { buildMatcher } from "@/lib/matching";
import { createClient } from "@/lib/supabase/server";
import type { Opportunity, Profile } from "@/lib/types";

export const maxDuration = 120;

const HISTORY_LIMIT = 50;

const Body = z.object({
  opportunityId: z.string().min(1).nullish(),
  score: z.number().min(0).max(100).optional(),
  reasons: z.array(z.string().max(200)).max(10).optional(),
  hidden: z.boolean().optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(4000),
      }),
    )
    .min(1)
    .max(30),
});

type ChatMessageRow = {
  id: string;
  role: "user" | "assistant";
  content: string;
  is_hidden: boolean;
  created_at: string;
};

/**
 * Loads saved chat history for the signed-in user (either general chat or a specific opportunity).
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const opportunityId = request.nextUrl.searchParams.get("opportunityId")?.trim() || null;

  let query = supabase
    .from("chat_messages")
    .select("id, role, content, is_hidden, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);

  query = opportunityId ? query.eq("opportunity_id", opportunityId) : query.is("opportunity_id", null);

  const { data, error } = await query;
  if (error) {
    console.error("load chat_messages failed", error);
    return NextResponse.json({ messages: [] });
  }

  const rows = ((data ?? []) as ChatMessageRow[]).reverse();
  return NextResponse.json({
    messages: rows.map((r) => ({
      id: r.id,
      role: r.role,
      content: r.content,
      hidden: Boolean(r.is_hidden),
    })),
  });
}

/**
 * Deletes saved chat history for the signed-in user (general chat or a specific opportunity).
 */
export async function DELETE(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const opportunityId = request.nextUrl.searchParams.get("opportunityId")?.trim() || null;

  let query = supabase.from("chat_messages").delete().eq("user_id", user.id);
  query = opportunityId ? query.eq("opportunity_id", opportunityId) : query.is("opportunity_id", null);

  const { error } = await query;
  if (error) {
    console.error("delete chat_messages failed", error);
    return NextResponse.json({ error: "Could not clear conversation" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

/**
 * Streaming Wayfind Assistant endpoint with simple Postgres chat persistence.
 * Streams tokens progressively as Gemini generates them and persists each exchange to chat_messages.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid chat request" },
      { status: 400 },
    );
  }

  const { opportunityId, score, reasons, hidden, messages } = parsed.data;
  const lastMessage = messages[messages.length - 1];
  if (!lastMessage || lastMessage.role !== "user") {
    return NextResponse.json({ error: "Last message must be from the user" }, { status: 400 });
  }

  const { data: profileData, error: profileErr } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (profileErr || !profileData) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }
  const profile = profileData as Profile;

  let opportunity: (Opportunity & { score?: number; reasons?: string[] }) | null = null;

  if (opportunityId) {
    const { data: oppData, error: oppErr } = await supabase
      .from("opportunities")
      .select("*")
      .eq("id", opportunityId)
      .maybeSingle();
    if (oppErr || !oppData) {
      return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
    }
    const opp = oppData as Opportunity;
    if (!isCategoryAllowed(opp.category, profile.preferred_categories)) {
      return NextResponse.json(
        { error: "This opportunity belongs to a category not enabled in your portal." },
        { status: 403 },
      );
    }
    const computed = typeof score === "number" ? { score, reasons: reasons ?? [] } : buildMatcher(profile)(opp);
    opportunity = { ...opp, score: computed.score, reasons: reasons?.length ? reasons : computed.reasons };
  }

  const gen = streamWayfindAgent(
    { supabase, profile, attachedOpportunity: opportunity, messages },
    request.signal,
  );

  // Pull the first chunk before starting HTTP 200 so configuration/API failures return a proper JSON error status
  // and failed attempts do not duplicate user rows on retry.
  let firstChunk: IteratorResult<string>;
  try {
    firstChunk = await gen.next();
  } catch (err) {
    console.error("chat stream init failed", err);
    const unconfigured = !hasGeminiConfigured();
    return NextResponse.json(
      {
        error: unconfigured
          ? "AI is not configured on the server"
          : "Wayfind Assistant is temporarily busy. Please try again in a moment.",
      },
      { status: unconfigured ? 500 : 502 },
    );
  }

  // Persist user message right before flushing assistant tokens so timestamps stay strictly ordered.
  const { error: userInsertErr } = await supabase.from("chat_messages").insert({
    user_id: user.id,
    opportunity_id: opportunityId ?? null,
    role: "user",
    content: lastMessage.content,
    is_hidden: Boolean(hidden),
  });
  if (userInsertErr) {
    console.error("save user chat_message failed", userInsertErr);
  }

  let assistantSaved = false;
  let fullReply = "";

  const persistAssistantReply = async () => {
    if (assistantSaved) return;
    assistantSaved = true;
    const trimmed = fullReply.trim();
    if (!trimmed) return;
    const { error: assistantInsertErr } = await supabase.from("chat_messages").insert({
      user_id: user.id,
      opportunity_id: opportunityId ?? null,
      role: "assistant",
      content: trimmed,
      is_hidden: false,
    });
    if (assistantInsertErr) {
      console.error("save assistant chat_message failed", assistantInsertErr);
    }
  };

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        if (!firstChunk.done && firstChunk.value) {
          fullReply += firstChunk.value;
          controller.enqueue(encoder.encode(firstChunk.value));
        }
        for await (const chunk of gen) {
          if (request.signal.aborted) break;
          fullReply += chunk;
          controller.enqueue(encoder.encode(chunk));
        }
        await persistAssistantReply();
        controller.close();
      } catch (err) {
        if (!request.signal.aborted) {
          console.error("chat stream error", err);
        }
        await persistAssistantReply();
        controller.close();
      }
    },
    async cancel() {
      await gen.return(undefined).catch(() => {});
      await persistAssistantReply();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
