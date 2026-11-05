"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Chain } from "@/lib/types";
import { TOOL } from "@/lib/types";
import { api, formatDate } from "@/lib/client";
import { Icon } from "./icons";
export function ChainList({
  chains,
  latestRuns,
}: {
  chains: Chain[];
  latestRuns: { prompt_chain_id: string; status: string; created_at: string }[];
}) {
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [busy, setBusy] = useState<string | null>(null),
    [error, setError] = useState("");
  const [deleting, setDeleting] = useState<Chain | null>(null);
  const router = useRouter();
  const visible = chains.filter(
    (chain) =>
      `${chain.name} ${chain.description}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (filter === "all" ||
        (filter === "yours"
          ? chain.managed_by === TOOL
          : chain.managed_by !== TOOL)),
  );
  async function copy(chain: Chain) {
    setBusy(chain.id);
    setError("");
    try {
      const next = await api<Chain>(`/api/chains/${chain.id}/copy`, {
        method: "POST",
      });
      router.push(`/chains/${next.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function remove() {
    if (!deleting) return;
    setBusy(deleting.id);
    setError("");
    try {
      await api(`/api/chains/${deleting.id}`, {
        method: "DELETE",
        body: JSON.stringify({ revision: deleting.revision }),
      });
      setDeleting(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            <span>✳</span> ONE THING LEADS TO ANOTHER
          </p>
          <h1>
            PROMPT <em>CHAINS.</em>
          </h1>
          <p className="page-description">
            Connect a few good prompts. See where the joke goes.
          </p>
        </div>
        <Link className="button primary" href="/chains/new">
          Create a chain{" "}
          <span className="button-icon">
            <Icon name="plus" />
          </span>
        </Link>
      </div>
      <div className="section-top">
        <div className="filter-pills" aria-label="Filter chains">
          {[
            ["all", "All chains"],
            ["yours", "Created here"],
            ["built-in", "Built-in"],
          ].map(([key, label]) => (
            <button
              key={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="search">
          <span className="sr-only">Search chains</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find your next chain reaction…"
          />
          <span aria-hidden="true">⌕</span>
        </label>
      </div>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      <div className="collection-heading">
        <span className="eyebrow">
          THE COLLECTION <span className="count">{visible.length}</span>
        </span>
        <span className="tiny muted">A PROCESS FOR YOUR PUNCHLINES.</span>
      </div>
      {visible.length ? (
        <div className="chain-grid">
          {visible.map((chain, index) => {
            const run = latestRuns.find(
              (run) => run.prompt_chain_id === chain.id,
            );
            const builtin = chain.managed_by !== TOOL;
            return (
              <article className="chain-card" key={chain.id}>
                <div className={`chain-card-art art-${index % 3}`}>
                  <span className="card-index">
                    CHAIN / {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="mini-chain" aria-hidden="true">
                    <span>
                      <Icon name="image" size={24} />
                    </span>
                    <i />
                    <span>
                      <Icon name="text" size={24} />
                    </span>
                    <i />
                    <span>
                      <Icon name="sparkle" size={24} />
                    </span>
                  </div>
                  <span className="card-sticker">
                    {chain.steps.length}{" "}
                    {chain.steps.length === 1 ? "STEP" : "STEPS"} ↗
                  </span>
                </div>
                <div className="chain-card-body">
                  <div className="card-label-row">
                    <span className="tiny muted">
                      {builtin ? "BUILT-IN WORKFLOW" : "PROMPT CHAIN"}
                    </span>
                    {run ? (
                      <span className={`status ${run.status}`}>
                        {run.status}
                      </span>
                    ) : (
                      <span className="tiny muted">NOT RUN YET</span>
                    )}
                  </div>
                  <h2>
                    <Link href={`/chains/${chain.id}`}>{chain.name}</Link>
                  </h2>
                  <p>
                    {chain.description ||
                      "A blank canvas for your next chain reaction."}
                  </p>
                  <div className="card-step-preview">
                    {chain.steps.slice(0, 3).map((step, i) => (
                      <span key={step.id}>
                        {i > 0 && <Icon name="arrow" size={12} />}
                        <span>{step.name}</span>
                      </span>
                    ))}
                    {chain.steps.length > 3 && (
                      <span>+{chain.steps.length - 3}</span>
                    )}
                  </div>
                  <div className="card-footer">
                    <Link className="text-link" href={`/chains/${chain.id}`}>
                      Open chain
                      <Icon name="arrow" size={16} />
                    </Link>
                    <div className="card-actions">
                      <button
                        className="icon-button"
                        title={`Copy ${chain.name}`}
                        aria-label={`Copy ${chain.name}`}
                        disabled={busy === chain.id}
                        onClick={() => copy(chain)}
                      >
                        <Icon name="copy" size={17} />
                      </button>
                      {!builtin && (
                        <button
                          className="icon-button"
                          title={`Delete ${chain.name}`}
                          aria-label={`Delete ${chain.name}`}
                          disabled={busy === chain.id}
                          onClick={() => setDeleting(chain)}
                        >
                          <Icon name="trash" size={17} />
                        </button>
                      )}
                    </div>
                  </div>
                  <span className="tiny muted card-date">
                    {run
                      ? `LAST RUN ${formatDate(run.created_at)}`
                      : `UPDATED ${formatDate(chain.updated_at)}`}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">
          <span className="asterisk">✳</span>
          <h2>
            {search ? "NO CHAIN BY THAT NAME." : "LET’S START SOMETHING."}
          </h2>
          <p>
            {search
              ? "Try another search."
              : "Your first chain is a few prompts away."}
          </p>
          <Link href="/chains/new" className="button primary">
            Create a chain <Icon name="plus" />
          </Link>
        </div>
      )}
      {deleting && (
        <ConfirmDialog busy={!!busy} onDismiss={() => setDeleting(null)}>
          <p className="eyebrow">BREAK THE CHAIN?</p>
          <h2 id="delete-title">DELETE THIS CHAIN?</h2>
          <p>
            “{deleting.name}” will leave your collection. Unfinished runs will
            stop. Completed runs and media will remain in run history.
          </p>
          <div className="actions">
            <button
              className="button secondary"
              autoFocus
              onClick={() => setDeleting(null)}
              disabled={!!busy}
            >
              Keep it
            </button>
            <button
              className="button danger"
              onClick={remove}
              disabled={!!busy}
            >
              {busy ? "Deleting…" : "Delete chain"}
            </button>
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
}

function ConfirmDialog({
  busy,
  onDismiss,
  children,
}: {
  busy: boolean;
  onDismiss: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="delete-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
