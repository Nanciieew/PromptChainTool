"use client";
/* Authenticated image routes recheck superadmin permission on every request. */
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Chain, Media, Run, RunStep } from "@/lib/types";
import { api, formatDate } from "@/lib/client";
import { Icon } from "./icons";
type HistoryRun = Pick<
  Run,
  | "id"
  | "status"
  | "created_at"
  | "error"
  | "direction"
  | "prompt_chain_id"
  | "snapshot"
  | "dispatch_error"
>;
export function ChainRunPanel({
  chain,
  dirty,
  issues,
  onEdit,
}: {
  chain: Chain | null;
  dirty: boolean;
  issues: { index: number; message: string }[];
  onEdit: () => void;
}) {
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<string | null>(null),
    [direction, setDirection] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const router = useRouter();
  const canRun = !!chain && !dirty && !issues.length;
  async function generate(event: React.FormEvent) {
    event.preventDefault();
    if (!chain || !file) return;
    setBusy(true);
    setError("");
    const form = new FormData();
    form.set("image", file);
    form.set("direction", direction);
    form.set("revision", String(chain.revision));
    try {
      const run = await api<Run>(`/api/chains/${chain.id}/runs`, {
        method: "POST",
        body: form,
      });
      router.push(`/runs/${run.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="run-layout">
      <section>
        <p className="eyebrow">LET’S SEE WHAT HAPPENS</p>
        <h2>
          PUT YOUR CHAIN
          <br />
          <em>TO WORK.</em>
        </h2>
        <p className="panel-description">
          One image goes in. A whole chain of ideas comes out.
        </p>
        {!canRun && (
          <div className="notice">
            {!chain
              ? "Save your chain before generating."
              : dirty
                ? "Save your changes before starting a run."
                : "Your chain needs a little attention before it can run."}
            {issues.length > 0 && (
              <ul>
                {issues.map((issue, i) => (
                  <li key={i}>
                    {issue.index >= 0 ? `Step ${issue.index + 1}: ` : ""}
                    {issue.message}
                  </li>
                ))}
              </ul>
            )}
            <button className="text-link" onClick={onEdit}>
              Back to editor <Icon name="arrow" size={14} />
            </button>
          </div>
        )}
        <form onSubmit={generate}>
          <fieldset disabled={!canRun || busy}>
            <label className="upload-zone">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const next = e.target.files?.[0] ?? null;
                  if (next && next.size > 2 * 1024 * 1024) {
                    setError("Choose an image up to 2 MB.");
                    e.target.value = "";
                    setFile(null);
                    setPreview(null);
                  } else {
                    setFile(next);
                    setPreview(next ? URL.createObjectURL(next) : null);
                    setError("");
                  }
                }}
              />
              {preview ? (
                <img src={preview} alt="Selected input image" />
              ) : (
                <>
                  <span className="upload-icon">
                    <Icon name="image" size={30} />
                  </span>
                  <strong>DROP IN A LITTLE INSPIRATION.</strong>
                  <span>Choose an image to get things moving.</span>
                  <span className="tiny muted">
                    JPG, PNG OR WEBP · UP TO 2 MB
                  </span>
                </>
              )}
              {file && (
                <span className="upload-filename">
                  {file.name} · Click to change
                </span>
              )}
            </label>
            <label>
              Creative direction <span className="muted">(optional)</span>
              <textarea
                value={direction}
                rows={4}
                maxLength={2000}
                onChange={(e) => setDirection(e.target.value)}
                placeholder="A theme, a situation, or just a little nudge…"
              />
            </label>
            <button
              className="button primary full-width"
              disabled={!file || !canRun || busy}
            >
              {busy ? "Starting the chain…" : "Generate memes"}
              <Icon name="sparkle" />
            </button>
          </fieldset>
        </form>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <p className="tiny muted">
          RUNS CONTINUE IN THE BACKGROUND. YOU CAN COME BACK FOR THE PUNCHLINE.
        </p>
      </section>
      <section className="run-recipe">
        <span className="eyebrow">THE RECIPE</span>
        <h3>{chain?.name || "YOUR CHAIN"}</h3>
        <ol>
          {chain?.steps.map((step, i) => (
            <li key={step.id}>
              <span className="step-number">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span>
                <strong>{step.name}</strong>
                <small>
                  {step.output_format === "captions"
                    ? "Five captions → five memes"
                    : "Text → next step"}
                </small>
              </span>
              <Icon
                name={step.output_format === "captions" ? "sparkle" : "text"}
                size={18}
              />
            </li>
          ))}
        </ol>
        <div className="recipe-end">
          <span>✳</span> CHAIN REACTION INCOMING.
        </div>
      </section>
      {chain && (
        <div className="chain-recent-runs">
          <RunHistory chainId={chain.id} compact />
        </div>
      )}
    </div>
  );
}
export function MediaGrid({ media }: { media: Media[] }) {
  return (
    <div className="media-grid">
      {media.map((item) => (
        <article className="media-card" key={item.id}>
          <a href={`/api/media/${item.id}`} target="_blank" rel="noreferrer">
            <img
              src={`/api/media/${item.id}`}
              alt={item.caption}
              loading="lazy"
            />
          </a>
          <div>
            <h3>{item.caption}</h3>
            <span className="tiny muted" suppressHydrationWarning>
              {formatDate(item.created_at)}
            </span>
            <div className="media-actions">
              <Link href={`/runs/${item.run_id}`} className="text-link">
                View run <Icon name="arrow" size={14} />
              </Link>
              <a
                href={`/api/media/${item.id}?download=1`}
                download
                className="icon-button"
                aria-label={`Download meme: ${item.caption}`}
              >
                <Icon name="download" size={17} />
              </a>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
export function ChainMediaPanel({ chainId }: { chainId: string }) {
  const [items, setItems] = useState<Media[]>([]),
    [page, setPage] = useState(0),
    [more, setMore] = useState(true),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    let ignore = false;
    api<Media[]>(`/api/chains/${chainId}/media?page=${page}`)
      .then((next) => {
        if (!ignore) {
          setItems((previous) => (page === 0 ? next : [...previous, ...next]));
          setMore(next.length === 25);
          setError("");
        }
      })
      .catch((e) => {
        if (!ignore) setError(e.message);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [chainId, page]);
  return (
    <section className="media-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">THE FRUITS OF YOUR NONSENSE</p>
          <h2>MADE BY THIS CHAIN.</h2>
        </div>
        <span className="tiny muted">PRIVATE · SUPERADMINS ONLY</span>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
          <button
            className="text-link"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </p>
      )}
      {loading && !items.length ? (
        <p className="loading-state" role="status">
          <span className="spinner" /> Loading media…
        </p>
      ) : items.length ? (
        <MediaGrid media={items} />
      ) : (
        !error && (
          <div className="empty-state">
            <Icon name="image" size={42} />
            <h2>THE WALL IS WAITING.</h2>
            <p>Run this chain to add your first five memes.</p>
          </div>
        )
      )}
      {more && items.length > 0 && (
        <button
          className="button secondary load-more"
          onClick={() => {
            setLoading(true);
            setPage(page + 1);
          }}
          disabled={loading}
        >
          {loading ? "Loading…" : "Load more"}
        </button>
      )}
    </section>
  );
}
export function RunHistory({
  chainId,
  compact = false,
}: {
  chainId?: string;
  compact?: boolean;
}) {
  const [runs, setRuns] = useState<HistoryRun[]>([]),
    [page, setPage] = useState(0),
    [loading, setLoading] = useState(true),
    [more, setMore] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    let ignore = false;
    api<HistoryRun[]>(
      `/api/runs?page=${page}${chainId ? `&chain=${chainId}` : ""}`,
    )
      .then((next) => {
        if (!ignore) {
          setRuns((previous) => (page === 0 ? next : [...previous, ...next]));
          setMore(next.length === 25);
          setError("");
        }
      })
      .catch((e) => {
        if (!ignore) setError(e.message);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [chainId, page]);
  return (
    <div className={compact ? "" : "page"}>
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            <span>✳</span> EVERY CHAIN HAS A STORY
          </p>
          {compact ? (
            <h2>RECENT RUNS.</h2>
          ) : (
            <h1>
              RUN <em>HISTORY.</em>
            </h1>
          )}
          <p className="page-description">
            The process, the punchlines, and everything in between.
          </p>
        </div>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
          <button
            className="text-link"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </p>
      )}
      {loading && !runs.length ? (
        <p className="loading-state" role="status">
          <span className="spinner" /> Loading runs…
        </p>
      ) : runs.length ? (
        <div className="run-table-wrapper">
          <table className="run-table">
            <thead>
              <tr>
                <th>CHAIN / RUN</th>
                <th>STATUS</th>
                <th>STARTED</th>
                <th>
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id}>
                  <td>
                    <Link href={`/runs/${run.id}`}>
                      <strong>{run.snapshot.name}</strong>
                      <small>{run.direction || run.id.slice(0, 8)}</small>
                    </Link>
                  </td>
                  <td>
                    <span className={`status ${run.status}`}>{run.status}</span>
                    {run.dispatch_error && (
                      <span className="dispatch-label">
                        Dispatch needs attention
                      </span>
                    )}
                  </td>
                  <td suppressHydrationWarning>{formatDate(run.created_at)}</td>
                  <td>
                    <Link
                      href={`/runs/${run.id}`}
                      className="icon-button"
                      aria-label={`Open run ${run.id}`}
                    >
                      <Icon name="arrow" size={17} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        !error && (
          <div className="empty-state">
            <Icon name="clock" size={42} />
            <h2>NO RUNS. YET.</h2>
            <p>Pick a chain, add an image, and let the ideas follow.</p>
            <Link href="/chains" className="button primary">
              Find a chain <Icon name="arrow" size={16} />
            </Link>
          </div>
        )
      )}
      {more && runs.length > 0 && (
        <button
          className="button secondary load-more"
          onClick={() => {
            setLoading(true);
            setPage(page + 1);
          }}
          disabled={loading}
        >
          {loading ? "Loading…" : "Load more"}
        </button>
      )}
    </div>
  );
}
export function RunDetail({
  initial,
}: {
  initial: { run: Run; steps: RunStep[]; media: Media[] };
}) {
  const [data, setData] = useState(initial),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const active = ["queued", "running"].includes(data.run.status);
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    async function refresh() {
      try {
        const next = await api<typeof initial>(`/api/runs/${initial.run.id}`);
        if (!stopped) {
          setData(next);
          setError("");
        }
      } catch (e) {
        if (!stopped) setError((e as Error).message);
      }
    }
    const timer = setInterval(refresh, 2500);
    window.addEventListener("focus", refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [active, initial.run.id]);
  async function action(kind: "cancel" | "dispatch") {
    setBusy(true);
    setError("");
    try {
      await api(
        `/api/runs/${data.run.id}${kind === "dispatch" ? "/dispatch" : ""}`,
        { method: kind === "cancel" ? "DELETE" : "POST" },
      );
      setData(await api<typeof initial>(`/api/runs/${data.run.id}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const completed = data.steps.filter(
    (step) => step.status === "succeeded",
  ).length;
  return (
    <div className="page">
      <Link className="back-link" href="/runs">
        <Icon name="back" size={14} /> RUN HISTORY
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            CHAIN REACTION / {data.run.id.slice(0, 8).toUpperCase()}
          </p>
          <h1>
            {data.run.status === "succeeded" ? (
              <>
                THE <em>PAYOFF.</em>
              </>
            ) : (
              <>
                FOLLOW THE <em>FLOW.</em>
              </>
            )}
          </h1>
          <p className="page-description">
            {data.run.snapshot.name} · Version {data.run.snapshot.revision}
          </p>
        </div>
        <div className="actions">
          <span className={`status large ${data.run.status}`}>
            {data.run.status}
          </span>
          {active && (
            <button
              className="button secondary"
              onClick={() => action("cancel")}
              disabled={busy}
            >
              Cancel run
            </button>
          )}
          <Link
            href={`/chains/${data.run.prompt_chain_id}`}
            className="button secondary"
          >
            {active ? "View chain" : "Run again"}
            <Icon name="arrow" size={16} />
          </Link>
        </div>
      </div>
      <div className="run-summary">
        <span>
          <Icon name="clock" size={17} />
          <span suppressHydrationWarning>
            {formatDate(data.run.created_at)}
          </span>
        </span>
        <span>
          {completed} / {data.steps.length} steps complete
        </span>
        <span>{data.media.length} memes saved</span>
      </div>
      <div
        className="run-progress"
        role="progressbar"
        aria-label="Chain steps complete"
        aria-valuenow={completed}
        aria-valuemin={0}
        aria-valuemax={data.steps.length || 1}
      >
        <span
          style={{
            width: `${data.steps.length ? (completed / data.steps.length) * 100 : 0}%`,
          }}
        />
      </div>
      <p className="sr-only" aria-live="polite">
        {data.run.status}. {completed} of {data.steps.length} steps complete.{" "}
        {data.media.length} memes saved.
      </p>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {data.run.dispatch_error && (
        <div className="notice error">
          <p>{data.run.dispatch_error}</p>
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => action("dispatch")}
          >
            Retry dispatch
          </button>
        </div>
      )}
      {data.run.error && <div className="notice error">{data.run.error}</div>}
      {data.run.direction && (
        <div className="direction-note">
          <span className="eyebrow">YOUR CREATIVE DIRECTION</span>
          <p>{data.run.direction}</p>
        </div>
      )}
      <ol className="run-timeline">
        {data.steps.map((step, index) => (
          <li key={step.id} className={`timeline-step ${step.status}`}>
            <span className="timeline-marker">
              {step.status === "succeeded" ? (
                <Icon name="check" size={17} />
              ) : step.status === "running" ? (
                <span className="spinner" />
              ) : (
                String(index + 1).padStart(2, "0")
              )}
            </span>
            <section>
              <div className="timeline-heading">
                <div>
                  <p className="eyebrow">STEP {index + 1}</p>
                  <h2>{step.name}</h2>
                </div>
                <span className={`status ${step.status}`}>{step.status}</span>
              </div>
              {step.output ? (
                <div className="step-output">
                  {data.run.snapshot.steps[index]?.output_format ===
                  "captions" ? (
                    <CaptionOutput text={step.output} />
                  ) : (
                    <p>{step.output}</p>
                  )}
                </div>
              ) : (
                <p className="muted">
                  {step.status === "running"
                    ? "Working on the next good bad idea…"
                    : step.status === "queued"
                      ? "Waiting for its turn."
                      : "This step did not finish."}
                </p>
              )}
              {step.error && <p className="inline-warning">{step.error}</p>}
              <details className="prompt-details">
                <summary>View prompt snapshot</summary>
                <dl>
                  <dt>Model</dt>
                  <dd>{data.run.snapshot.steps[index]?.model_identifier}</dd>
                  <dt>System prompt</dt>
                  <dd>
                    {data.run.snapshot.steps[index]?.system_prompt || "—"}
                  </dd>
                  <dt>User prompt</dt>
                  <dd>{data.run.snapshot.steps[index]?.user_prompt || "—"}</dd>
                </dl>
              </details>
            </section>
          </li>
        ))}
      </ol>
      {active && completed === data.steps.length && (
        <p className="loading-state" role="status">
          <span className="spinner" /> Rendering the punchlines…
        </p>
      )}
      {data.media.length > 0 && (
        <section className="media-panel">
          <p className="eyebrow">THE END RESULT</p>
          <h2>FIVE REASONS TO HIT SEND.</h2>
          <MediaGrid media={data.media} />
        </section>
      )}
    </div>
  );
}
function CaptionOutput({ text }: { text: string }) {
  let captions: string[] | null = null;
  try {
    const value = JSON.parse(text).captions;
    if (Array.isArray(value) && value.every((item) => typeof item === "string"))
      captions = value;
  } catch {
    /* Display the original output if it is not caption JSON. */
  }
  return captions ? (
    <ol className="caption-list">
      {captions.map((caption, index) => (
        <li key={index}>{caption}</li>
      ))}
    </ol>
  ) : (
    <p>{text}</p>
  );
}
