import "server-only";
import { db } from "./db";
import { AppError } from "./auth";
import { databaseError } from "./http";
import type { Chain, ChainStep, Model } from "./types";
import { documentSchema, uuid } from "./validation";

export async function listChains() {
  const result = await db()
    .from("prompt_chains")
    .select("*,steps:prompt_chain_steps(*)")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(500);
  databaseError(result.error);
  return (result.data ?? []).map(normalizeChain);
}
function normalizeChain(row: Record<string, unknown>): Chain {
  const steps = (row.steps ?? []) as (ChainStep & { position: number })[];
  return {
    ...row,
    steps: [...steps].sort((a, b) => a.position - b.position),
  } as unknown as Chain;
}
export async function readChain(id: string, includeDeleted = false) {
  uuid.parse(id);
  let query = db()
    .from("prompt_chains")
    .select("*,steps:prompt_chain_steps(*)")
    .eq("id", id);
  if (!includeDeleted) query = query.is("deleted_at", null);
  const result = await query.maybeSingle();
  databaseError(result.error);
  if (!result.data) throw new AppError("Chain not found.", 404);
  return normalizeChain(result.data);
}
export async function listModels(): Promise<Model[]> {
  const result = await db()
    .from("llm_models")
    .select("id,name,model_id,enabled,provider:llm_providers(name,enabled)")
    .order("name");
  databaseError(result.error);
  const models: Model[] = [];
  for (const row of result.data ?? []) {
    const provider = row.provider as unknown as {
      name: string;
      enabled: boolean;
    } | null;
    models.push({
      id: row.id,
      name: row.name,
      model_id: row.model_id,
      enabled: row.enabled && !!provider?.enabled,
      provider_name: provider?.name ?? "Unknown",
      supported:
        /^(google|google gemini|gemini)$/i.test(provider?.name ?? "") &&
        /^[a-zA-Z0-9._-]+$/.test(row.model_id),
    });
  }
  return models;
}
export async function saveChain(
  id: string | null,
  revision: number,
  input: unknown,
) {
  const document = documentSchema.parse(input);
  const result = await db().rpc("tool_save_chain", {
    p_id: id,
    p_revision: revision,
    p_document: document,
  });
  databaseError(result.error);
  return readChain(result.data as string);
}
export async function copyChain(id: string) {
  const chain = await readChain(id);
  return saveChain(null, 0, {
    name: `${chain.name.slice(0, 160)} — copy ${crypto.randomUUID().slice(0, 6)}`,
    description: chain.description,
    steps: chain.steps.map((step) => ({
      id: crypto.randomUUID(),
      name: step.name,
      llm_model_id: step.llm_model_id,
      system_prompt: step.system_prompt,
      user_prompt: step.user_prompt,
      include_image: step.include_image,
      output_format: step.output_format,
    })),
  });
}
export async function deleteChain(id: string, revision: number) {
  uuid.parse(id);
  const result = await db().rpc("tool_delete_chain", {
    p_id: id,
    p_revision: revision,
  });
  databaseError(result.error);
}
