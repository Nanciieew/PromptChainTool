import type { Chain, Model } from "../../lib/types";
export const model: Model = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Gemini Flash",
  model_id: "gemini-test",
  enabled: true,
  provider_name: "Google Gemini",
  supported: true,
};
export const chain: Chain = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "The image-to-punchline chain",
  description: "One photo. A funny observation. Five very sendable captions.",
  revision: 1,
  managed_by: "prompt_chain_tool",
  created_at: "2026-11-05T15:00:00Z",
  updated_at: "2026-11-05T15:00:00Z",
  deleted_at: null,
  steps: [
    {
      id: "33333333-3333-4333-8333-333333333331",
      name: "Describe the image",
      llm_model_id: model.id,
      system_prompt: "Describe the visible image accurately.",
      user_prompt:
        "Describe the expression, pose, and situation in two or three concise sentences.",
      include_image: true,
      output_format: "text",
    },
    {
      id: "33333333-3333-4333-8333-333333333332",
      name: "Find the funny angle",
      llm_model_id: model.id,
      system_prompt: "You are a sharp, observant comedy writer.",
      user_prompt: "Using the description, find a specific funny observation.",
      include_image: false,
      output_format: "text",
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      name: "Write five captions",
      llm_model_id: model.id,
      system_prompt: "Write sharp, distinct meme captions.",
      user_prompt: "Turn the funny observation into five short captions.",
      include_image: false,
      output_format: "captions",
    },
  ],
};
