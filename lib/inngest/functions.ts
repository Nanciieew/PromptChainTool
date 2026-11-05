import "server-only";
import { NonRetriableError } from "inngest";
import { inngest } from "./client";
import { db } from "../db";
import { AppError, workerAdmin } from "../auth";
import { readRun, BUCKET, dispatchRun } from "../runs";
import { databaseError } from "../http";
import {
  providerPayload,
  callGemini,
  validateOutput,
  ProviderFailure,
} from "../gemini";
import { CaptionLayoutError, renderFactoryMemes } from "../factory/render";
import { parseCaptions } from "../validation";
import type { Run } from "../types";

async function activeRun(id: string) {
  const run = await readRun(id);
  if (!["queued", "running"].includes(run.status))
    throw new NonRetriableError("This run has stopped.");
  try {
    await workerAdmin(run.user_id);
  } catch (error) {
    if (error instanceof AppError) throw new NonRetriableError(error.message);
    throw error;
  }
  return run;
}
async function original(run: Run) {
  const result = await db().storage.from(BUCKET).download(run.original_path);
  if (result.error || !result.data)
    throw new Error("Unable to load the original image.");
  return Buffer.from(await result.data.arrayBuffer());
}

export const executeChain = inngest.createFunction(
  {
    id: "execute-prompt-chain",
    retries: 2,
    concurrency: { limit: 1, key: "event.data.userId" },
    onFailure: async ({ event }) => {
      const id = event.data.event.data.runId as string;
      const result = await db().rpc("tool_fail_run", { p_run: id });
      databaseError(result.error);
    },
  },
  { event: "prompt-chain/run.requested" },
  executeRun,
);

export async function executeRun({
  event,
  step,
}: {
  event: { data: { runId: string } };
  step: { run: (id: string, work: () => Promise<void>) => Promise<unknown> };
}) {
  const runId = event.data.runId as string;
  const run = await readRun(runId);
  if (["succeeded", "cancelled"].includes(run.status))
    return { runId, status: run.status };
  if (run.status === "failed")
    throw new NonRetriableError("This run has failed. Start a new run.");
  await step.run("start", async () => {
    await activeRun(runId);
    const result = await db()
      .from("prompt_chain_runs")
      .update({ status: "running", dispatch_error: null })
      .eq("id", runId)
      .eq("status", "queued");
    databaseError(result.error);
  });
  for (let position = 0; position < run.snapshot.steps.length; position++) {
    await step.run(`prompt-${position}`, async () => {
      const current = await activeRun(runId),
        client = db();
      const saved = await client
        .from("prompt_chain_run_steps")
        .select("status,attempt")
        .eq("run_id", runId)
        .eq("position", position)
        .single();
      databaseError(saved.error);
      if (saved.data?.status === "succeeded") return;
      const config = current.snapshot.steps[position];
      const attempt = (saved.data?.attempt ?? 0) + 1;
      const started = await client
        .from("prompt_chain_run_steps")
        .update({
          status: "running",
          error: null,
          started_at: new Date().toISOString(),
          attempt,
        })
        .eq("run_id", runId)
        .eq("position", position);
      databaseError(started.error);
      let previous: string | null = null;
      if (position) {
        const found = await client
          .from("prompt_chain_run_steps")
          .select("status,output")
          .eq("run_id", runId)
          .eq("position", position - 1)
          .single();
        databaseError(found.error);
        if (found.data?.status !== "succeeded")
          throw new NonRetriableError("The previous step has not succeeded.");
        previous = found.data.output;
      }
      const payload = providerPayload(
        config,
        current.direction,
        previous,
        config.include_image ? await original(current) : Buffer.alloc(0),
      );
      const requestId = crypto.randomUUID();
      // Editing can delete the original step; the immutable snapshot remains authoritative.
      const liveStep = await client
        .from("prompt_chain_steps")
        .select("id")
        .eq("id", config.id)
        .maybeSingle();
      databaseError(liveStep.error);
      const liveModel = await client
        .from("llm_models")
        .select("id")
        .eq("id", config.llm_model_id)
        .maybeSingle();
      databaseError(liveModel.error);
      const audit = await client.from("generation_requests").insert({
        id: requestId,
        user_id: current.user_id,
        source: "prompt_chain_tool",
        prompt_chain_run_id: runId,
        prompt_chain_id: current.prompt_chain_id,
        prompt_chain_step_id: liveStep.data?.id ?? null,
        provider: config.provider_name,
        model: config.model_identifier,
        llm_model_id: liveModel.data?.id ?? null,
        attempt,
        status: "running",
        request: {
          direction: current.direction,
          previous_output: previous,
          image_included: config.include_image,
          original_path: current.original_path,
        },
        prompt_snapshot: config,
      });
      databaseError(audit.error);
      const start = performance.now();
      try {
        const generated = await callGemini(config.model_identifier, payload);
        const output = validateOutput(generated.text, config.output_format);
        await activeRun(runId);
        const done = await client.rpc("tool_finish_step", {
          p_run: runId,
          p_position: position,
          p_output: output,
          p_request: requestId,
          p_response: generated.response,
          p_duration: Math.round(performance.now() - start),
        });
        databaseError(done.error);
      } catch (error) {
        const message =
          error instanceof ProviderFailure
            ? error.message
            : error instanceof NonRetriableError
              ? "Generation was cancelled or access was revoked."
              : "Unable to complete or save this step.";
        const failedAt = new Date().toISOString();
        await client
          .from("generation_requests")
          .update({
            status: "failed",
            error: { message },
            completed_at: failedAt,
          })
          .eq("id", requestId);
        await client.from("llm_responses").upsert(
          {
            request_id: requestId,
            provider: config.provider_name,
            model: config.model_identifier,
            response: {},
            status: "failed",
            http_status:
              error instanceof ProviderFailure ? error.httpStatus : null,
            duration_ms: Math.round(performance.now() - start),
            error: { message },
          },
          { onConflict: "request_id" },
        );
        await client
          .from("prompt_chain_run_steps")
          .update({ error: message })
          .eq("run_id", runId)
          .eq("position", position);
        if (error instanceof ProviderFailure && !error.retryable)
          throw new NonRetriableError(message);
        throw error;
      }
    });
  }
  await step.run("render-and-save", async () => {
    const current = await activeRun(runId),
      client = db();
    const found = await client
      .from("prompt_chain_run_steps")
      .select("output")
      .eq("run_id", runId)
      .eq("position", current.snapshot.steps.length - 1)
      .single();
    databaseError(found.error);
    const captions = parseCaptions(JSON.parse(found.data?.output ?? "{}"));
    const image = await original(current);
    let rendered: Buffer[];
    try {
      rendered = await renderFactoryMemes(
        `data:image/jpeg;base64,${image.toString("base64")}`,
        captions,
      );
    } catch (error) {
      if (error instanceof CaptionLayoutError) {
        const message = `${error.message} Ask the final step for shorter captions and run the chain again.`;
        const saved = await client
          .from("prompt_chain_runs")
          .update({ error: message })
          .eq("id", runId)
          .eq("status", "running");
        databaseError(saved.error);
        throw new NonRetriableError(message);
      }
      throw error;
    }
    for (let position = 0; position < rendered.length; position++) {
      await activeRun(runId);
      const path = `${current.user_id}/${runId}/${position}.webp`;
      const uploaded = await client.storage
        .from(BUCKET)
        .upload(path, rendered[position], {
          contentType: "image/webp",
          upsert: true,
        });
      if (uploaded.error) throw new Error("Unable to save rendered media.");
      const saved = await client.from("prompt_chain_media").upsert(
        {
          run_id: runId,
          prompt_chain_id: current.prompt_chain_id,
          position,
          caption: captions[position],
          storage_path: path,
        },
        { onConflict: "run_id,position" },
      );
      databaseError(saved.error);
    }
    await activeRun(runId);
    const result = await client
      .from("prompt_chain_runs")
      .update({ status: "succeeded", completed_at: new Date().toISOString() })
      .eq("id", runId)
      .eq("status", "running");
    databaseError(result.error);
  });
  return { runId };
}

// Reconcile the DB/event-send boundary, including a process crash before dispatch.
export const recoverDispatch = inngest.createFunction(
  { id: "recover-prompt-chain-dispatch", retries: 2 },
  { cron: "*/2 * * * *" },
  async ({ step }) => {
    await step.run("dispatch-pending", async () => {
      const pending = await db()
        .from("prompt_chain_runs")
        .select("*")
        .eq("status", "queued")
        .is("dispatched_at", null)
        .limit(50);
      databaseError(pending.error);
      for (const run of (pending.data ?? []) as Run[]) await dispatchRun(run);
    });
  },
);
