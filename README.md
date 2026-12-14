# Checked · Prompt Chain Tool

A standalone superadmin workspace for The Humor Project. Create and edit linear prompt chains, reorder their steps, visualize the current draft, run them against an uploaded image, and browse the five rendered memes from each run.

The interface follows the existing Checked apps: the same Inter and Anton fonts, brand assets, outlined controls, collapsible navigation, and yellow-green accent. Light, dark, and system appearance modes are supported.

## Local setup

Use Node 24.x and the **same Supabase project** as HumorAdmin and The Humor Project.

```sh
npm ci
cp .env.example .env.local
```

Populate the ignored `.env.local` with the shared Supabase and Gemini configuration. Never commit credentials. Provider keys remain server-side; the tool does not use OpenAI.

This app requires the existing HumorAdmin catalog and generation-audit schema, then both tool migrations in order: `supabase/migrations/20261105000000_prompt_chain_tool.sql` followed by `supabase/migrations/20261105000001_edit_existing_chains.sql`. If the first tool migration is already installed, apply only the second. Review and apply them with your normal Supabase migration process. Do not replay the other apps' historical migrations against production. The migrations add tool metadata and run tables and allow editing existing chains in place. Factory and roast apps continue using their deployed prompts. Their audit logger tolerates removed catalog steps and preserves edited model selections.

The migration creates the private `prompt-chain-media` bucket. Originals and outputs use this bucket instead of Factory's temporary preview storage.

In Supabase Auth, retain existing callback entries and add:

```text
http://localhost:3002/auth/callback
```

Run the app and the Inngest development server in separate terminals:

```sh
# .env.local must have INNGEST_DEV=1 for the local runner.
npm run dev
npm run inngest:dev
```

Open http://localhost:3002 and sign in with a confirmed Google account whose `profiles.is_superadmin` is exactly `true`. This application never grants that permission. Each standalone deployment has its own login session.

Check configuration without modifying data or calling an AI provider:

```sh
node --env-file=.env.local scripts/check-setup.mjs
```

At least one enabled Gemini model and its enabled provider must already exist in the shared model catalog. Supported provider names are `Google Gemini`, `Google`, and `Gemini`. Maintain model/provider metadata in HumorAdmin. The model selector uses the catalog's model identifier; `GEMINI_MODEL` documents the shared configuration but does not override a step's selection.

## Using the tool

1. Create a chain and add steps, or use the three-step image-to-punchline example.
2. Select each step's model, system prompt, user prompt, image inclusion, and output format. Every step receives creative direction; steps after the first also receive the preceding output as data.
3. Use drag handles or Move Up/Down buttons to reorder. Save commits the whole draft atomically. Concurrent saves are rejected with a reload message.
4. The **Visualize** tab appears when a chain has more than one step and draws the current draft as a linear diagram. Drag a card (or its drag handle on touch screens) onto another step to move it to that position. The arrow buttons and arrow keys on a focused drag handle also reorder steps. Each move automatically saves the whole current draft, including pending edits, and the new order appears immediately in **Edit chain**. Failed saves leave the draft intact with an error and can be retried with **Save chain**. The diagram marks image inputs, models, output formats, and configuration problems; select a card to edit it. Desktop uses a horizontal canvas; mobile stacks cards vertically.
5. The final step must produce five distinct captions as JSON. Intermediate steps return text. Captions must fit within 14 words and 100 characters, and the original Factory renderer checks the fixed two-line Anton layout. Short 4–8 word captions work best.
6. Save, open **Run chain**, upload a non-animated JPG/PNG/WebP up to 2 MB, and optionally add creative direction. The runner uses an immutable snapshot of that saved chain.
7. Follow progress in Run History. The browser can close while generation continues. Media stays private, with preview and download available to current superadmins.

Existing built-in chains can be edited directly, including their names, descriptions, prompts, models, step additions/deletions, and ordering. Their saved configurations can run in this tool when they meet its Gemini and five-caption requirements. Copying is optional. Changes apply to future tool runs; running jobs retain their snapshots. Built-in chain deletion remains restricted because deployed workflows reference these records. Deleting a tool-owned chain hides it, stops unfinished work, and retains completed run snapshots and media. Retained media can be found through Run History. Public Gallery publishing, AI image creation, audio/video, and branching are outside this version.

## Background execution and recovery

Inngest executes one durable checkpoint per prompt and a final rendering checkpoint. Successfully persisted steps are reused on retries. A per-user concurrency limit allows one queued/running chain at a time. Run creation and event dispatch are separate operations: dispatch failures remain visible, a Retry Dispatch button is available, and a two-minute reconciliation function resends undispatched queued runs using the same event ID.

Provider HTTP 429/5xx errors receive up to two Inngest retries with backoff. Invalid configuration, malformed captions, and ambiguous network timeouts stop the run instead of automatically repeating a potentially billed request. Provider calls cannot promise exactly-once billing across process crashes; persisted outputs and deterministic storage paths prevent repeated completed work and duplicate media rows. A failed run can be started again from the latest saved chain.

The existing Factory renderer is reused, including its lossless WebP output, original dimensions, fixed caption size, and font outlines. A layout failure retains the captions and reports a failed run; revise the caption step to request shorter output and run again. This tool never silently rewrites the prompts to repair a result.

## Access and data boundaries

Protected pages, APIs, previews, and downloads verify the current server session and profile permission. Missing profiles and failed permission lookups deny access. Mutations check the request origin. New tables have RLS enabled and no `anon`/`authenticated` grants; tool RPCs are service-role-only. The service-role client is used after authorization.

The Inngest endpoint authenticates runner callbacks using its signing key in production. Background steps verify the initiating user's current confirmed Google identity and superadmin permission before provider calls and saving results. Permission revocation prevents further work. Provider audit records retain the prompt snapshot and visible output, omitting image bytes, credentials, and provider thought parts.

## Verification

```sh
npm test
npm run test:browser
npm run typecheck
npm run lint
npm run build
```

Database tests use an isolated in-memory PostgreSQL engine (PGlite). They apply the real migration to a catalog fixture and exercise transactional reordering, stale revisions, editing existing chains, legacy audit compatibility, protected built-in deletion, immutable model/prompt snapshots, cancellation, audit records, and database grants. Provider tests mock HTTP responses; no live AI calls are made.

Browser tests use Chrome and an isolated test-only server that renders the real UI components with fixture data and mocked API responses. The fixture server is never imported by production routes and provides no authentication bypass. Screenshots are written to the ignored `.browser-test/` directory. Install Chrome, or adjust `playwright.config.ts` to an installed Playwright browser.

## Deployment

Deploy this repository as a separate Next.js project on Vercel using Node 24. Set `APP_URL` to its stable HTTPS origin, set the shared Supabase/Gemini variables, set `INNGEST_DEV=0`, and add Inngest Cloud's event and signing keys. Add the exact production OAuth callback to the existing Supabase allowlist without removing other apps' callbacks.

Keep Vercel's Root Directory at the repository root (the directory containing `package.json`). The tracked `vercel.json` selects Next.js, runs `npm run build`, and uses the framework's default output directory. Serving the `public` directory by itself will display assets but return Vercel 404s for application pages and APIs. After changing build settings, create a new deployment; existing deployment URLs retain their original build output.

Connect the deployed `/api/inngest` endpoint to Inngest Cloud. Verify both `execute-prompt-chain` and `recover-prompt-chain-dispatch` are registered. The endpoint uses the Node runtime so Sharp/OpenType and the traced Anton font remain available. Do not add a second Vercel cron for this tool.

Before opening access, run the read-only setup checker, sign in as an existing superadmin, verify denial with an ordinary account, and perform one controlled image-to-captions run. Confirm that it finishes after closing the browser, all five downloads work, and existing Factory and roast workflows still operate normally.

Font license files are retained alongside the local font assets. Brand assets and the meme renderer originate from the sibling HumorAdmin project.
