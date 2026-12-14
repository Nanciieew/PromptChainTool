import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
const fixture = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema storage;
create table auth.users(id uuid primary key);
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table public.llm_providers(id uuid primary key default gen_random_uuid(),name text not null unique,base_url text,enabled boolean not null default true);
create table public.llm_models(id uuid primary key default gen_random_uuid(),name text,model_id text,llm_provider_id uuid references llm_providers(id),enabled boolean not null default true,unique(llm_provider_id,model_id));
create table public.prompt_chains(id uuid primary key default gen_random_uuid(),name text not null unique,description text not null default '',workflow_key text unique,created_at timestamptz not null default now());
create table public.prompt_chain_steps(id uuid primary key default gen_random_uuid(),prompt_chain_id uuid not null references prompt_chains(id),position integer not null check(position>=0),name text not null,llm_model_id uuid references llm_models(id),system_prompt text not null default '',user_prompt text not null default '',created_at timestamptz not null default now(),unique(prompt_chain_id,position));
create table public.prompt_chain_mix(id uuid primary key default gen_random_uuid(),prompt_chain_id uuid references prompt_chains(id),weight numeric default 1,enabled boolean default true);
create table public.generation_requests(id uuid primary key default gen_random_uuid(),user_id uuid,source text not null,external_request_id text,session_id text,factory_batch_id uuid,prompt_chain_id uuid references prompt_chains(id) on delete set null,prompt_chain_step_id uuid references prompt_chain_steps(id) on delete set null,llm_model_id uuid references llm_models(id) on delete set null,provider text,model text,attempt integer not null default 1,status text not null default 'running',request jsonb,prompt_snapshot jsonb,mix_snapshot jsonb,error jsonb,created_at timestamptz default now(),completed_at timestamptz);
create table public.llm_responses(id uuid primary key default gen_random_uuid(),request_id uuid unique references generation_requests(id),provider text not null,model text not null,response jsonb not null,status text,http_status integer,duration_ms integer,usage jsonb,llm_model_id uuid references llm_models(id) on delete set null,prompt_chain_step_id uuid references prompt_chain_steps(id) on delete set null);
`;
test("migration, atomic ordering, revisions, snapshots, audit completion, deletion and grants", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(fixture);
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/20261105000000_prompt_chain_tool.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/20261105000001_edit_existing_chains.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const user = crypto.randomUUID(),
    model = crypto.randomUUID(),
    provider = crypto.randomUUID();
  await db.query("insert into auth.users values($1)", [user]);
  await db.query(
    "insert into llm_providers(id,name) values($1,'Google Gemini')",
    [provider],
  );
  await db.query(
    "insert into llm_models(id,name,model_id,llm_provider_id) values($1,'Gemini','gemini-test',$2)",
    [model, provider],
  );
  const steps = ["Describe", "Joke", "Captions"].map((name, index) => ({
    id: crypto.randomUUID(),
    name,
    llm_model_id: model,
    system_prompt: "role",
    user_prompt: "do it",
    include_image: index === 0,
    output_format: index === 2 ? "captions" : "text",
  }));
  const document = { name: "Test chain", description: "A chain", steps };
  const result = await db.query<{ id: string }>(
    "select tool_save_chain(null,0,$1::jsonb) as id",
    [JSON.stringify(document)],
  );
  const id = result.rows[0].id;
  const reorder = { ...document, steps: [steps[1], steps[0], steps[2]] };
  await db.query("select tool_save_chain($1,1,$2::jsonb)", [
    id,
    JSON.stringify(reorder),
  ]);
  let ordered = await db.query<{ name: string; position: number }>(
    "select name,position from prompt_chain_steps where prompt_chain_id=$1 order by position",
    [id],
  );
  assert.deepEqual(
    ordered.rows.map((row) => row.name),
    ["Joke", "Describe", "Captions"],
  );
  assert.deepEqual(
    ordered.rows.map((row) => row.position),
    [0, 1, 2],
  );
  await assert.rejects(
    db.query("select tool_save_chain($1,1,$2::jsonb)", [
      id,
      JSON.stringify(document),
    ]),
    /REVISION_CONFLICT/,
  );
  const malformed = { ...reorder, steps: [steps[0], steps[0]] };
  await assert.rejects(
    db.query("select tool_save_chain($1,2,$2::jsonb)", [
      id,
      JSON.stringify(malformed),
    ]),
    /DUPLICATE_STEP/,
  );
  ordered = await db.query(
    "select name,position from prompt_chain_steps where prompt_chain_id=$1 order by position",
    [id],
  );
  assert.deepEqual(
    ordered.rows.map((row) => row.name),
    ["Joke", "Describe", "Captions"],
  );
  const run = crypto.randomUUID();
  await db.query(
    "select tool_create_run($1,$2,2,$3,'direction','original.jpg')",
    [run, id, user],
  );
  await assert.rejects(
    db.query("select tool_create_run($1,$2,2,$3,'','original.jpg')", [
      crypto.randomUUID(),
      id,
      user,
    ]),
    /RUN_LIMIT/,
  );
  await db.query("select tool_save_chain($1,2,$2::jsonb)", [
    id,
    JSON.stringify({
      ...reorder,
      steps: [{ ...steps[2], user_prompt: "new prompt" }],
    }),
  ]);
  const snapshot = await db.query<{
    snapshot: {
      steps: { name: string; model_identifier: string; user_prompt: string }[];
    };
  }>("select snapshot from prompt_chain_runs where id=$1", [run]);
  assert.equal(snapshot.rows[0].snapshot.steps.length, 3);
  assert.equal(snapshot.rows[0].snapshot.steps[0].name, "Joke");
  assert.equal(
    snapshot.rows[0].snapshot.steps[0].model_identifier,
    "gemini-test",
  );
  assert.equal(snapshot.rows[0].snapshot.steps[2].user_prompt, "do it");
  const request = crypto.randomUUID();
  await db.query(
    "insert into generation_requests(id,source,provider,model,prompt_chain_run_id) values($1,'prompt_chain_tool','Google Gemini','gemini-test',$2)",
    [request, run],
  );
  await db.query("select tool_finish_step($1,0,'completed',$2,'{}',12)", [
    run,
    request,
  ]);
  await db.query("select tool_finish_step($1,0,'completed',$2,'{}',12)", [
    run,
    request,
  ]);
  assert.equal(
    (
      await db.query<{ count: number }>(
        "select count(*)::integer as count from llm_responses where request_id=$1",
        [request],
      )
    ).rows[0].count,
    1,
  );
  await db.query("select tool_delete_chain($1,3)", [id]);
  assert.equal(
    (
      await db.query<{ status: string }>(
        "select status from prompt_chain_runs where id=$1",
        [run],
      )
    ).rows[0].status,
    "cancelled",
  );
  await assert.rejects(
    db.query("select tool_finish_step($1,1,'late',$2,'{}',12)", [run, request]),
    /RUN_STOPPED/,
  );
  const builtin = crypto.randomUUID();
  await db.query(
    "insert into prompt_chains(id,name,workflow_key) values($1,'Builtin','factory_captions')",
    [builtin],
  );
  const builtinDocument = {
    ...document,
    name: "Edited built-in",
    steps: document.steps
      .map((step) => ({ ...step, id: crypto.randomUUID() }))
      .reverse(),
  };
  await db.query("select tool_save_chain($1,0,$2::jsonb)", [
    builtin,
    JSON.stringify(builtinDocument),
  ]);
  const edited = await db.query<{
    managed_by: null;
    workflow_key: string;
    revision: number;
    name: string;
  }>(
    "select managed_by,workflow_key,revision,name from prompt_chains where id=$1",
    [builtin],
  );
  assert.deepEqual(edited.rows[0], {
    managed_by: null,
    workflow_key: "factory_captions",
    revision: 1,
    name: "Edited built-in",
  });
  assert.deepEqual(
    (
      await db.query<{ name: string }>(
        "select name from prompt_chain_steps where prompt_chain_id=$1 order by position",
        [builtin],
      )
    ).rows.map((row) => row.name),
    ["Captions", "Joke", "Describe"],
  );
  await assert.rejects(
    db.query("select tool_save_chain($1,0,$2::jsonb)", [
      builtin,
      JSON.stringify(builtinDocument),
    ]),
    /REVISION_CONFLICT/,
  );
  const builtinRun = crypto.randomUUID();
  await db.query("select tool_create_run($1,$2,1,$3,'','original.jpg')", [
    builtinRun,
    builtin,
    user,
  ]);
  await db.query("select tool_cancel_run($1)", [builtinRun]);
  const logEntry = {
    id: crypto.randomUUID(),
    user_id: user,
    source: "factory",
    workflow: "factory_captions",
    step_position: 0,
    provider: "Google Gemini",
    model: "gemini-deployed",
    request: { systemInstruction: "The deployed prompt" },
  };
  await db.query("select record_generation_start($1::jsonb)", [
    JSON.stringify(logEntry),
  ]);
  assert.equal(
    (
      await db.query<{ llm_model_id: string }>(
        "select llm_model_id from prompt_chain_steps where prompt_chain_id=$1 and position=0",
        [builtin],
      )
    ).rows[0].llm_model_id,
    model,
  );
  await db.query("select tool_save_chain($1,1,$2::jsonb)", [
    builtin,
    JSON.stringify({ ...builtinDocument, steps: [] }),
  ]);
  const missingStepRequest = crypto.randomUUID();
  await db.query("select record_generation_start($1::jsonb)", [
    JSON.stringify({ ...logEntry, id: missingStepRequest }),
  ]);
  const logged = await db.query<{
    prompt_chain_step_id: null;
    prompt_snapshot: { actual_request: unknown; catalog_revision: number };
  }>(
    "select prompt_chain_step_id,prompt_snapshot from generation_requests where id=$1",
    [missingStepRequest],
  );
  assert.equal(logged.rows[0].prompt_chain_step_id, null);
  assert.equal(logged.rows[0].prompt_snapshot.catalog_revision, 2);
  assert.deepEqual(
    logged.rows[0].prompt_snapshot.actual_request,
    logEntry.request,
  );
  await db.query("select tool_delete_chain($1,2)", [builtin]);
  assert.equal(
    (
      await db.query<{ deleted_at: string | null }>(
        "select deleted_at from prompt_chains where id=$1",
        [builtin],
      )
    ).rows[0].deleted_at !== null,
    true,
  );
  const failureChain = (
    await db.query<{ id: string }>(
      "select tool_save_chain(null,0,$1::jsonb) as id",
      [
        JSON.stringify({
          ...document,
          name: "Failure chain",
          steps: document.steps.map((step) => ({
            ...step,
            id: crypto.randomUUID(),
          })),
        }),
      ],
    )
  ).rows[0].id;
  const failureRun = crypto.randomUUID();
  await db.query("select tool_create_run($1,$2,1,$3,'','original.jpg')", [
    failureRun,
    failureChain,
    user,
  ]);
  await db.query(
    "update prompt_chain_runs set error='The captions do not fit.' where id=$1",
    [failureRun],
  );
  await db.query(
    "update prompt_chain_run_steps set status='running',error='Provider rate limit.' where run_id=$1 and position=0",
    [failureRun],
  );
  await db.query("select tool_fail_run($1)", [failureRun]);
  const failed = await db.query<{ status: string; error: string }>(
    "select status,error from prompt_chain_runs where id=$1",
    [failureRun],
  );
  assert.equal(failed.rows[0].status, "failed");
  assert.equal(failed.rows[0].error, "The captions do not fit.");
  const failedStep = await db.query<{ error: string }>(
    "select error from prompt_chain_run_steps where run_id=$1 and position=0",
    [failureRun],
  );
  assert.equal(failedStep.rows[0].error, "Provider rate limit.");
  const cancelledRun = crypto.randomUUID();
  await db.query("select tool_create_run($1,$2,1,$3,'','original.jpg')", [
    cancelledRun,
    failureChain,
    user,
  ]);
  await db.query("select tool_cancel_run($1)", [cancelledRun]);
  assert.equal(
    (
      await db.query<{ status: string }>(
        "select status from prompt_chain_runs where id=$1",
        [cancelledRun],
      )
    ).rows[0].status,
    "cancelled",
  );
  await assert.rejects(
    db.query("select tool_cancel_run($1)", [cancelledRun]),
    /RUN_STOPPED/,
  );
  for (const role of ["anon", "authenticated"]) {
    const grants = await db.query<{
      table_access: boolean;
      rpc_access: boolean;
    }>(
      "select has_table_privilege($1,'public.prompt_chain_runs','select') as table_access,has_function_privilege($1,'public.tool_save_chain(uuid,integer,jsonb)','execute') as rpc_access",
      [role],
    );
    assert.equal(grants.rows[0].table_access, false);
    assert.equal(grants.rows[0].rpc_access, false);
  }
  const bucket = await db.query<{ public: boolean }>(
    "select public from storage.buckets where id='prompt-chain-media'",
  );
  assert.equal(bucket.rows[0].public, false);
});
