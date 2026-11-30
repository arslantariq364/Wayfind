import "server-only";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";
import { END, START, StateGraph } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAllowedCategories } from "@/lib/categories";
import { GEMINI_MODELS, getGeminiApiKeys, type ChatMessage } from "@/lib/gemini";
import { parseStructuredDescription } from "@/lib/opportunity-schema";
import type { Profile } from "@/lib/types";
import { MAX_TOOL_STEPS, WayfindAgentState, type WayfindAgentStateType } from "./state";
import { createWayfindTools, type AttachedOpportunity } from "./tools";

const ACTIVE_MEMORY_WINDOW = 14;
const PER_ATTEMPT_MS = 30_000;
const RETRY_DELAY_MS = 1_200;

const SYSTEM_PROMPT = [
  "You are **Wayfind Assistant**, a professional, personalized opportunity advisor. Understand the user's queries and use their profile, conversation history, and available opportunity data to provide relevant guidance. Help them explore opportunities, evaluate their skills and eligibility, identify gaps, and suggest improvements when asked. Answer only what the user asks—be concise, accurate, and never invent information. Don't overwhelm them with unsolicited details. End with one natural, relevant follow-up question to guide their next step.",
  "Course Fit rule: When the user asks about fit, strengths, weaknesses, prerequisites, or suitability for any course, act as a coach for Wayfind evaluating their details against the course. Present exactly three sections using markdown headings: '### Strengths' (prerequisites and readiness they already have), '### Weaknesses' (missing prerequisites and skill gaps), and '### Recommendations' (actionable advice on what to learn next to achieve their goal), with honest, concise points and zero fluff.",
  "Portal access rule: Strictly respect the user's enabled portal categories (`allowed_categories` in the profile summary). Only search, recommend, or discuss opportunities within those categories. If the user asks about a category that is not enabled, let them know it is currently disabled in their portal and that they can turn it on under Profile -> Portal categories.",
  "Tool guidance: Decide automatically whether you can answer directly from the context below or need to call a database tool. Use `search_opportunities` to find live opportunities within the user's enabled categories and include clickable Markdown links (`[Title](url)`) when recommending where to apply. Use `get_opportunity_details` for full listing descriptions, `get_top_matches` for best matches, `get_user_profile` for full resume/experience details, `get_saved_opportunities` to check saved/applied items, `save_opportunity` only when the user asks to save/bookmark/mark applied/unsave a listing, and `get_recent_notifications` for recent alerts. You may call tools across multiple steps if needed, then give a concise final answer.",
].join("\n\n");

function buildCompactContext(profile: Profile, attachedOpportunity?: AttachedOpportunity | null): string {
  const allowedCategories = getAllowedCategories(profile.preferred_categories);
  const summary = {
    full_name: profile.full_name,
    user_type: profile.user_type,
    current_level: profile.current_level,
    education: profile.education,
    location: [profile.location, profile.country].filter(Boolean).join(", ") || null,
    open_to_remote: profile.open_to_remote,
    goals: profile.goals,
    skills: profile.skills.slice(0, 20),
    interests: profile.interests.slice(0, 10),
    preferred_categories: allowedCategories,
    allowed_categories: allowedCategories,
  };

  const blocks = [`USER PROFILE SUMMARY:\n${JSON.stringify(summary)}`];

  if (attachedOpportunity) {
    const structured = parseStructuredDescription(attachedOpportunity.description);
    blocks.push(
      `CURRENTLY SELECTED OPPORTUNITY:\n${JSON.stringify({
        id: attachedOpportunity.id,
        category: attachedOpportunity.category,
        title: attachedOpportunity.title,
        organization: attachedOpportunity.organization,
        location: attachedOpportunity.location,
        is_remote: attachedOpportunity.is_remote,
        is_free: attachedOpportunity.is_free,
        reward: attachedOpportunity.reward,
        deadline: attachedOpportunity.deadline,
        tags: attachedOpportunity.tags.slice(0, 10),
        url: attachedOpportunity.url,
        match_score: attachedOpportunity.score ?? null,
        match_reasons: attachedOpportunity.reasons ?? [],
        ...(structured
          ? { structured_details: structured }
          : { description: attachedOpportunity.description?.slice(0, 3500) ?? "" }),
      })}`,
    );
  }

  return blocks.join("\n\n");
}

function extractChunkText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  let out = "";
  for (const part of content) {
    if (typeof part === "string") {
      out += part;
    } else if (part && typeof part === "object" && "type" in part && (part as { type?: string }).type === "text") {
      const text = (part as { text?: unknown }).text;
      if (typeof text === "string") out += text;
    }
  }
  return out;
}

function hasToolCalls(msg: BaseMessage | undefined): boolean {
  if (!msg || !("tool_calls" in msg)) return false;
  const calls = (msg as AIMessage).tool_calls;
  return Array.isArray(calls) && calls.length > 0;
}

function isRetryableError(err: unknown): boolean {
  return /not found|404|no longer available|not supported|unavailable|high demand|overloaded|\b50[03]\b|429|quota|exhausted|rate limit|too many requests|abort|timeout|timed out|empty response|api[_ ]?key|\b40[13]\b/i.test(
    String(err),
  );
}

/**
 * Builds the compiled LangGraph unified ReAct agent:
 *   START -> load_context -> assistant_agent -> (has tool_calls & steps < 4 ? tool_node : END)
 *   tool_node -> assistant_agent
 */
export function createWayfindAgentGraph({
  supabase,
  profile,
  attachedOpportunity,
  model,
  apiKey,
}: {
  supabase: SupabaseClient;
  profile: Profile;
  attachedOpportunity?: AttachedOpportunity | null;
  model: string;
  apiKey: string;
}) {
  const tools = createWayfindTools({ supabase, profile, attachedOpportunity });
  const rawToolNode = new ToolNode(tools);

  const llm = new ChatGoogleGenerativeAI({
    apiKey,
    model,
    temperature: 0.3,
    streaming: true,
  }).bindTools(tools);

  const loadContextNode = async () => {
    return { contextSummary: buildCompactContext(profile, attachedOpportunity) };
  };

  const assistantAgentNode = async (state: WayfindAgentStateType) => {
    const sys = new SystemMessage(`${SYSTEM_PROMPT}\n\n${state.contextSummary}`);
    const response = await llm.invoke([sys, ...state.messages]);
    return { messages: [response] };
  };

  const toolExecutionNode = async (state: WayfindAgentStateType) => {
    const result = await rawToolNode.invoke(state);
    return {
      messages: result.messages ?? [],
      toolSteps: 1,
    };
  };

  const routeAfterAgent = (state: WayfindAgentStateType): "tool_node" | typeof END => {
    const last = state.messages[state.messages.length - 1];
    if (hasToolCalls(last) && state.toolSteps < MAX_TOOL_STEPS) {
      return "tool_node";
    }
    return END;
  };

  return new StateGraph(WayfindAgentState)
    .addNode("load_context", loadContextNode)
    .addNode("assistant_agent", assistantAgentNode)
    .addNode("tool_node", toolExecutionNode)
    .addEdge(START, "load_context")
    .addEdge("load_context", "assistant_agent")
    .addConditionalEdges("assistant_agent", routeAfterAgent, {
      tool_node: "tool_node",
      [END]: END,
    })
    .addEdge("tool_node", "assistant_agent")
    .compile();
}

/**
 * Streams final assistant tokens from the LangGraph agent with automatic key/model fallback
 * if a failure happens before any text chunk has been streamed to the client.
 * Works completely without LangSmith.
 */
export async function* streamWayfindAgent(
  params: {
    supabase: SupabaseClient;
    profile: Profile;
    attachedOpportunity?: AttachedOpportunity | null;
    messages: ChatMessage[];
  },
  signal?: AbortSignal,
): AsyncGenerator<string> {
  const keys = getGeminiApiKeys();
  const windowMessages = params.messages
    .slice(-ACTIVE_MEMORY_WINDOW)
    .map((m) => (m.role === "assistant" ? new AIMessage(m.content) : new HumanMessage(m.content)));

  let lastErr: unknown;

  for (let pass = 0; pass < 2; pass++) {
    if (signal?.aborted) return;
    if (pass > 0) {
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
    let sawRetryable = false;

    for (const model of GEMINI_MODELS) {
      for (const apiKey of keys) {
        if (signal?.aborted) return;

        let emitted = false;
        let finalFallbackText = "";
        const timeoutSignal = AbortSignal.timeout(PER_ATTEMPT_MS);
        const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

        try {
          const graph = createWayfindAgentGraph({
            supabase: params.supabase,
            profile: params.profile,
            attachedOpportunity: params.attachedOpportunity,
            model,
            apiKey,
          });

          const eventStream = graph.streamEvents(
            { messages: windowMessages },
            {
              version: "v2",
              recursionLimit: MAX_TOOL_STEPS * 2 + 4,
              signal: combinedSignal,
            },
          );

          for await (const ev of eventStream) {
            if (signal?.aborted) return;

            if (ev.event === "on_chat_model_stream") {
              const chunk = ev.data?.chunk;
              // Skip tool-call invocation chunks; stream only natural-language assistant text
              if (chunk && Array.isArray(chunk.tool_call_chunks) && chunk.tool_call_chunks.length > 0) {
                continue;
              }
              const delta = extractChunkText(chunk?.content);
              if (delta) {
                emitted = true;
                yield delta;
              }
            } else if (ev.event === "on_chat_model_end") {
              const output = ev.data?.output as AIMessage | undefined;
              if (output && !hasToolCalls(output)) {
                const txt = extractChunkText(output.content).trim();
                if (txt) finalFallbackText = txt;
              }
            }
          }

          if (!emitted && finalFallbackText) {
            emitted = true;
            yield finalFallbackText;
          }

          if (emitted) return;
          throw new Error("Empty response from Wayfind Assistant");
        } catch (err) {
          if (signal?.aborted) return;
          if (emitted) throw err;
          lastErr = err;
          console.warn(`langgraph ${model} failed:`, String(err).slice(0, 180));
          if (isRetryableError(err)) {
            sawRetryable = true;
            continue;
          }
          throw err;
        }
      }
    }

    if (!sawRetryable) break;
  }

  throw lastErr ?? new Error("Wayfind Assistant did not respond in time");
}
