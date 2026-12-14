import type { ChainStep } from "./types";

export const MAX_PROMPT_LENGTH = 20_000;
const PROMPT_FIELD_LIMIT = 10_000;

export function combinePrompts(systemPrompt: string, userPrompt: string) {
  if (!systemPrompt) return userPrompt;
  if (!userPrompt) return systemPrompt;
  // New single-field prompts are split at this boundary only to fit the
  // existing two-column storage limit, so join them without adding text.
  if (systemPrompt.length === PROMPT_FIELD_LIMIT) {
    return `${systemPrompt}${userPrompt}`;
  }
  if (systemPrompt.length + userPrompt.length + 2 > MAX_PROMPT_LENGTH) {
    return `${systemPrompt}${userPrompt}`;
  }
  return `${systemPrompt}\n\n${userPrompt}`;
}

export function splitPrompt(
  prompt: string,
): Pick<ChainStep, "system_prompt" | "user_prompt"> {
  return {
    system_prompt: prompt.slice(0, PROMPT_FIELD_LIMIT),
    user_prompt: prompt.slice(PROMPT_FIELD_LIMIT, MAX_PROMPT_LENGTH),
  };
}
