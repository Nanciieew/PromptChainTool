import "server-only";
import sharp from "sharp";
import { db } from "./db";
import { AppError } from "./auth";
import { databaseError } from "./http";
import { readChain, listModels } from "./chains";
import { chainIssues, uuid } from "./validation";
import { inngest } from "./inngest/client";
import type { Media, Run, RunStep } from "./types";
export const BUCKET = "prompt-chain-media";
export async function readRun(id: string): Promise<Run> {
  uuid.parse(id);
  const result = await db()
    .from("prompt_chain_runs")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  databaseError(result.error);
  if (!result.data) throw new AppError("Run not found.", 404);
  return result.data as Run;
}
export async function runDetails(id: string) {
  const run = await readRun(id);
  const client = db();
  const [steps, media] = await Promise.all([
    client
      .from("prompt_chain_run_steps")
      .select("*")
      .eq("run_id", id)
      .order("position"),
    client
      .from("prompt_chain_media")
      .select("id,run_id,prompt_chain_id,caption,position,created_at")
      .eq("run_id", id)
      .order("position"),
  ]);
  databaseError(steps.error);
  databaseError(media.error);
  return {
    run,
    steps: (steps.data ?? []) as RunStep[],
    media: (media.data ?? []) as Media[],
  };
}
export async function listRuns(chainId?: string, page = 0) {
  let query = db()
    .from("prompt_chain_runs")
    .select(
      "id,prompt_chain_id,user_id,status,direction,created_at,completed_at,error,dispatch_error,snapshot",
    )
    .order("created_at", { ascending: false })
    .range(page * 25, page * 25 + 24);
  if (chainId) query = query.eq("prompt_chain_id", uuid.parse(chainId));
  const result = await query;
  databaseError(result.error);
  return result.data ?? [];
}
export async function listMedia(chainId: string, page = 0) {
  const result = await db()
    .from("prompt_chain_media")
    .select("id,run_id,prompt_chain_id,caption,position,created_at")
    .eq("prompt_chain_id", uuid.parse(chainId))
    .order("created_at", { ascending: false })
    .range(page * 25, page * 25 + 24);
  databaseError(result.error);
  return (result.data ?? []) as Media[];
}
export async function dispatchRun(run: Run) {
  if (run.status !== "queued") return;
  try {
    if (process.env.INNGEST_DEV !== "1" && !process.env.INNGEST_EVENT_KEY)
      throw new Error("Missing runner configuration");
    await inngest.send({
      id: `prompt-chain-${run.id}`,
      name: "prompt-chain/run.requested",
      data: { runId: run.id, userId: run.user_id },
    });
    const saved = await db()
      .from("prompt_chain_runs")
      .update({ dispatched_at: new Date().toISOString(), dispatch_error: null })
      .eq("id", run.id)
      .eq("status", "queued");
    databaseError(saved.error);
  } catch {
    await db()
      .from("prompt_chain_runs")
      .update({
        dispatch_error:
          "Background runner unavailable. Retry dispatch after checking Inngest configuration.",
      })
      .eq("id", run.id)
      .eq("status", "queued");
  }
}
export async function createRun(
  chainId: string,
  userId: string,
  revision: number,
  direction: string,
  file: File,
) {
  const chain = await readChain(chainId);
  const issues = chainIssues(chain, await listModels());
  if (issues.length)
    throw new AppError(
      issues
        .map(
          (issue) =>
            `${issue.index >= 0 ? `Step ${issue.index + 1}: ` : ""}${issue.message}`,
        )
        .join(" "),
    );
  if (!process.env.GEMINI_API_KEY)
    throw new AppError("Gemini generation is not configured.", 503);
  if (
    !file.size ||
    file.size > 2 * 1024 * 1024 ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type)
  )
    throw new AppError("Choose a JPG, PNG, or WebP image up to 2 MB.");
  let bytes: Buffer;
  try {
    const input = Buffer.from(await file.arrayBuffer());
    const meta = await sharp(input, {
      limitInputPixels: 24_000_000,
    }).metadata();
    if (
      !["jpeg", "png", "webp"].includes(meta.format ?? "") ||
      (meta.pages ?? 1) !== 1
    )
      throw new Error();
    bytes = await sharp(input, { limitInputPixels: 24_000_000 })
      .rotate()
      .jpeg({ quality: 95 })
      .toBuffer();
    if (bytes.length > 10 * 1024 * 1024) throw new Error();
  } catch {
    throw new AppError(
      "The image cannot be decoded. Choose a non-animated JPG, PNG, or WebP.",
    );
  }
  const id = crypto.randomUUID(),
    path = `${userId}/${id}/original.jpg`,
    client = db();
  const uploaded = await client.storage
    .from(BUCKET)
    .upload(path, bytes, { contentType: "image/jpeg" });
  if (uploaded.error)
    throw new AppError("Unable to save the original image.", 503);
  const saved = await client.rpc("tool_create_run", {
    p_id: id,
    p_chain: chainId,
    p_revision: revision,
    p_user: userId,
    p_direction: direction,
    p_path: path,
  });
  if (saved.error) {
    await client.storage.from(BUCKET).remove([path]);
    databaseError(saved.error);
  }
  const run = await readRun(id);
  await dispatchRun(run);
  return readRun(id);
}
export async function cancelRun(id: string) {
  uuid.parse(id);
  const result = await db().rpc("tool_cancel_run", { p_run: id });
  databaseError(result.error);
}
