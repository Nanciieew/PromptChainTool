export type OutputFormat = "text" | "captions";
export type ChainStep = {
  id: string;
  name: string;
  llm_model_id: string | null;
  system_prompt: string;
  user_prompt: string;
  include_image: boolean;
  output_format: OutputFormat;
};
export type Chain = {
  id: string;
  name: string;
  description: string;
  revision: number;
  managed_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  steps: ChainStep[];
};
export type ChainDocument = Pick<Chain, "name" | "description" | "steps">;
export type Model = {
  id: string;
  name: string;
  model_id: string;
  enabled: boolean;
  provider_name: string;
  supported: boolean;
};
export type RunStatus =
  "queued" | "running" | "succeeded" | "failed" | "cancelled";
export type RunStep = {
  id: string;
  position: number;
  name: string;
  status: RunStatus;
  output: string | null;
  error: string | null;
  attempt: number;
  started_at: string | null;
  completed_at: string | null;
};
export type RunSnapshot = Omit<Chain, "steps"> & {
  steps: (ChainStep & { model_identifier: string; provider_name: string })[];
};
export type Run = {
  id: string;
  prompt_chain_id: string;
  user_id: string;
  status: RunStatus;
  direction: string;
  snapshot: RunSnapshot;
  original_path: string;
  created_at: string;
  completed_at: string | null;
  error: string | null;
  dispatch_error: string | null;
  dispatched_at: string | null;
};
export type Media = {
  id: string;
  run_id: string;
  prompt_chain_id: string;
  caption: string;
  position: number;
  created_at: string;
};
export const TOOL = "prompt_chain_tool";
