import "server-only";
import { Annotation, MessagesAnnotation } from "@langchain/langgraph";

export const MAX_TOOL_STEPS = 4;

/**
 * LangGraph State for Wayfind Assistant.
 * - messages: conversation + tool-call/tool-result trajectory (managed by MessagesAnnotation)
 * - contextSummary: compact user profile & attached listing metadata built in load_context
 * - toolSteps: counts tool execution loops in the current turn (capped at MAX_TOOL_STEPS)
 */
export const WayfindAgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
  contextSummary: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "",
  }),
  toolSteps: Annotation<number>({
    reducer: (prev, next) => prev + next,
    default: () => 0,
  }),
});

export type WayfindAgentStateType = typeof WayfindAgentState.State;
