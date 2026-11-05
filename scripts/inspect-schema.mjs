// Read only: print database structure, never rows or credential values.
const tables = [
  "profiles",
  "prompt_chains",
  "prompt_chain_steps",
  "prompt_chain_runs",
  "prompt_chain_run_steps",
  "prompt_chain_media",
  "generation_requests",
  "llm_responses",
  "llm_models",
  "llm_providers",
];
try {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error();
  const response = await fetch(`${url}/rest/v1/`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: "application/openapi+json",
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error();
  const spec = await response.json();
  for (const table of tables) {
    const definition = spec.definitions?.[table];
    console.log(
      JSON.stringify({
        table,
        columns: definition
          ? Object.fromEntries(
              Object.entries(definition.properties ?? {}).map(
                ([key, value]) => [
                  key,
                  {
                    type: value.type,
                    format: value.format,
                    description: value.description,
                  },
                ],
              ),
            )
          : null,
      }),
    );
  }
} catch {
  console.error(
    "Unable to read the database schema. No secrets or records were printed.",
  );
  process.exitCode = 1;
}
