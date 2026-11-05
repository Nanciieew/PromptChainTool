import { createClient } from "@supabase/supabase-js";
const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "GEMINI_API_KEY",
];
let failures = 0;
for (const key of required) {
  const present = Boolean(process.env[key]);
  console.log(`${present ? "OK" : "MISSING"} ${key}`);
  if (!present) failures++;
}
const runner =
  process.env.INNGEST_DEV === "1" ||
  (process.env.INNGEST_EVENT_KEY && process.env.INNGEST_SIGNING_KEY);
console.log(`${runner ? "OK" : "MISSING"} Inngest configuration`);
if (!runner) failures++;
if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SECRET_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const tables = {
    profiles: "id,is_superadmin",
    prompt_chains: "id,revision,managed_by,deleted_at",
    prompt_chain_steps: "id,include_image,output_format",
    prompt_chain_runs: "id",
    prompt_chain_run_steps: "id",
    prompt_chain_media: "id",
    generation_requests: "id,prompt_chain_run_id",
    llm_responses: "id,request_id",
    llm_models: "id,model_id",
    llm_providers: "id,name",
  };
  for (const [table, columns] of Object.entries(tables)) {
    try {
      const { error } = await client
        .from(table)
        .select(columns)
        .limit(0)
        .abortSignal(AbortSignal.timeout(8000));
      console.log(`${error ? "MISSING OR INACCESSIBLE" : "OK"} ${table}`);
      if (error) failures++;
    } catch {
      console.log(`UNREACHABLE ${table}`);
      failures++;
    }
  }
  try {
    const { data, error } =
      await client.storage.getBucket("prompt-chain-media");
    const okay = !error && data && !data.public;
    console.log(
      `${okay ? "OK" : "MISSING OR PUBLIC"} private prompt-chain-media bucket`,
    );
    if (!okay) failures++;
  } catch {
    console.log("UNREACHABLE private media bucket");
    failures++;
  }
}
console.log(
  failures
    ? `${failures} setup check(s) need attention. See README.md.`
    : "All setup checks passed. This check does not call an AI provider or modify the database.",
);
process.exitCode = failures ? 1 : 0;
