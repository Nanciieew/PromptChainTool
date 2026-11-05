import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { NonRetriableError } from "inngest";
import { executeRun } from "../lib/inngest/functions";
import { chain } from "./browser/fixture";
import type { Run, RunStep } from "../lib/types";

test("durable execution passes saved outputs forward, renders media, and skips completed provider calls", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
  process.env.SUPABASE_SECRET_KEY = "test-server-key";
  process.env.GEMINI_API_KEY = "test-provider-key";
  const user = crypto.randomUUID();
  const run: Run = {
    id: crypto.randomUUID(),
    prompt_chain_id: chain.id,
    user_id: user,
    status: "queued",
    direction: "office",
    snapshot: {
      ...chain,
      steps: chain.steps.map((step) => ({
        ...step,
        model_identifier: "gemini-test",
        provider_name: "Google Gemini",
      })),
    },
    original_path: "test/original.jpg",
    created_at: new Date().toISOString(),
    completed_at: null,
    error: null,
    dispatch_error: null,
    dispatched_at: null,
  };
  const steps: RunStep[] = chain.steps.map((step, position) => ({
    id: crypto.randomUUID(),
    position,
    name: step.name,
    status: "queued",
    output: null,
    error: null,
    attempt: 0,
    started_at: null,
    completed_at: null,
  }));
  const image = await sharp({
    create: { width: 600, height: 600, channels: 3, background: "#bacaa0" },
  })
    .jpeg()
    .toBuffer();
  const payloads: unknown[] = [];
  const media = new Map<number, unknown>();
  let calls = 0;
  let revoked = false;
  const captions = [
    "Budget said no",
    "Inbox has witnesses",
    "Meeting survived me",
    "Delusion got promoted",
    "The group project",
  ];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(
        typeof input === "string" || input instanceof URL ? input : input.url,
      );
      const method = init?.method ?? "GET";
      const parsed =
        typeof init?.body === "string" ? JSON.parse(init.body) : null;
      if (url.hostname === "generativelanguage.googleapis.com") {
        payloads.push(parsed);
        calls++;
        return Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text:
                      calls === 1
                        ? "A tired person at a meeting"
                        : calls === 2
                          ? "Their inbox is the actual manager"
                          : JSON.stringify({ captions }),
                  },
                ],
              },
            },
          ],
        });
      }
      if (url.pathname.startsWith("/auth/v1/admin/users/"))
        return Response.json({
          id: user,
          email_confirmed_at: "2026-01-01",
          identities: [{ provider: "google" }],
        });
      if (url.pathname === "/rest/v1/profiles")
        return Response.json({ is_superadmin: !revoked });
      if (url.pathname === "/rest/v1/prompt_chain_runs") {
        if (method === "PATCH") {
          Object.assign(run, parsed);
          return new Response(null, { status: 204 });
        }
        return Response.json(run);
      }
      if (url.pathname === "/rest/v1/prompt_chain_run_steps") {
        const position = Number(
          url.searchParams.get("position")?.replace("eq.", ""),
        );
        const selected = steps[position];
        if (method === "PATCH") {
          Object.assign(selected, parsed);
          return new Response(null, { status: 204 });
        }
        return Response.json(selected);
      }
      if (
        url.pathname === "/rest/v1/prompt_chain_steps" ||
        url.pathname === "/rest/v1/llm_models"
      )
        return Response.json({ id: chain.steps[0].id });
      if (
        url.pathname === "/rest/v1/generation_requests" ||
        url.pathname === "/rest/v1/llm_responses"
      )
        return new Response(null, { status: 201 });
      if (url.pathname === "/rest/v1/rpc/tool_finish_step") {
        Object.assign(steps[parsed.p_position], {
          status: "succeeded",
          output: parsed.p_output,
        });
        return Response.json(null);
      }
      if (url.pathname.startsWith("/storage/v1/object/")) {
        if (method === "GET")
          return new Response(new Uint8Array(image), {
            headers: { "Content-Type": "image/jpeg" },
          });
        return Response.json({ Key: "saved" });
      }
      if (url.pathname === "/rest/v1/prompt_chain_media") {
        media.set(parsed.position, parsed);
        return new Response(null, { status: 201 });
      }
      throw new Error(`Unexpected test request: ${method} ${url.pathname}`);
    },
  );
  const checkpoint = {
    run: async (_id: string, work: () => Promise<void>) => work(),
  };
  await executeRun({ event: { data: { runId: run.id } }, step: checkpoint });
  assert.equal(run.status, "succeeded");
  assert.equal(calls, 3);
  assert.equal(media.size, 5);
  assert.match(JSON.stringify(payloads[1]), /A tired person at a meeting/);
  assert.doesNotMatch(JSON.stringify(payloads[1]), /inlineData/);
  assert.match(JSON.stringify(payloads[0]), /inlineData/);
  // Simulate loss of the final durable acknowledgement: DB completion is sufficient.
  await executeRun({ event: { data: { runId: run.id } }, step: checkpoint });
  assert.equal(calls, 3);
  // Simulate a restart after all prompts persisted but before rendering completion.
  run.status = "running";
  await executeRun({ event: { data: { runId: run.id } }, step: checkpoint });
  assert.equal(calls, 3);
  assert.equal(media.size, 5);
  run.status = "running";
  revoked = true;
  await assert.rejects(
    executeRun({ event: { data: { runId: run.id } }, step: checkpoint }),
    NonRetriableError,
  );
  assert.equal(calls, 3);
});
