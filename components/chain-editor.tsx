"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Chain, ChainDocument, ChainStep, Model } from "@/lib/types";
import { TOOL } from "@/lib/types";
import { chainIssues, documentSchema, moveStep } from "@/lib/validation";
import { api } from "@/lib/client";
import { Icon } from "./icons";
import { ChainVisualization } from "./chain-visualization";
import { ChainRunPanel, ChainMediaPanel } from "./run-panels";
function clean(chain: ChainDocument): ChainDocument {
  return {
    name: chain.name,
    description: chain.description,
    steps: chain.steps.map((step) => ({
      id: step.id,
      name: step.name,
      llm_model_id: step.llm_model_id,
      system_prompt: step.system_prompt,
      user_prompt: step.user_prompt,
      include_image: step.include_image,
      output_format: step.output_format,
    })),
  };
}
export function ChainEditor({
  initial,
  models,
}: {
  initial: Chain | null;
  models: Model[];
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [document, setDocument] = useState<ChainDocument>(
    initial ? clean(initial) : { name: "", description: "", steps: [] },
  );
  const [baseline, setBaseline] = useState(
    JSON.stringify(
      initial ? clean(initial) : { name: "", description: "", steps: [] },
    ),
  );
  const [tab, setTab] = useState("edit"),
    [selected, setSelected] = useState<string | null>(
      initial?.steps[0]?.id ?? null,
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [dragging, setDragging] = useState<number | null>(null);
  const savingRef = useRef(false);
  const stepNameRef = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(document) !== baseline;
  const builtIn = !!saved && saved.managed_by !== TOOL;
  const issues = chainIssues(document, models);
  const chosen =
    document.steps.find((step) => step.id === selected) ?? document.steps[0];
  const selectedIndex = chosen
    ? document.steps.findIndex((step) => step.id === chosen.id)
    : -1;
  const tabs = [
    ["edit", "edit", "Edit chain"],
    ...(document.steps.length > 1 ? [["visualize", "eye", "Visualize"]] : []),
    ["run", "runs", "Run chain"],
    ["media", "image", "Media"],
  ];
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  useEffect(() => {
    if (!dirty) return;
    function guard(event: MouseEvent) {
      const anchor = (event.target as HTMLElement).closest("a");
      if (
        anchor &&
        anchor.href !== window.location.href &&
        !anchor.hasAttribute("download") &&
        !window.confirm("Discard your unsaved chain changes?")
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    documentGlobal().addEventListener("click", guard, true);
    return () => documentGlobal().removeEventListener("click", guard, true);
  }, [dirty]);
  function patch(patch: Partial<ChainDocument>) {
    setDocument((value) => ({ ...value, ...patch }));
    setNotice("");
  }
  function patchStep(patch: Partial<ChainStep>) {
    if (!chosen) return;
    setDocument((value) => ({
      ...value,
      steps: value.steps.map((step) =>
        step.id === chosen.id ? { ...step, ...patch } : step,
      ),
    }));
    setNotice("");
  }
  function newStep() {
    const id = crypto.randomUUID();
    const step: ChainStep = {
      id,
      name: `Step ${document.steps.length + 1}`,
      llm_model_id:
        models.find((model) => model.enabled && model.supported)?.id ?? null,
      system_prompt: "",
      user_prompt: "",
      include_image: document.steps.length === 0,
      output_format: "text",
    };
    patch({ steps: [...document.steps, step] });
    setSelected(id);
  }
  function addExample() {
    const model =
      models.find((model) => model.enabled && model.supported)?.id ?? null;
    const steps: ChainStep[] = [
      {
        id: crypto.randomUUID(),
        name: "Describe the image",
        llm_model_id: model,
        system_prompt:
          "Describe the visible image accurately. Do not invent identities or hidden context.",
        user_prompt:
          "Describe the expression, pose, objects, and situation in two or three concise sentences.",
        include_image: true,
        output_format: "text",
      },
      {
        id: crypto.randomUUID(),
        name: "Find the funny angle",
        llm_model_id: model,
        system_prompt:
          "You are a sharp, observant comedy writer. Find a specific relatable premise, with a surprising twist. Avoid slurs and protected-trait insults.",
        user_prompt:
          "Using the previous description, write one funny observation about the scene. Be specific, brief, and unexpected.",
        include_image: false,
        output_format: "text",
      },
      {
        id: crypto.randomUUID(),
        name: "Write five captions",
        llm_model_id: model,
        system_prompt:
          "Write sharp, distinct meme captions. Aim for 4–8 words per caption. Avoid emoji and unsupported characters. Keep captions short enough for a fixed bottom-caption box.",
        user_prompt:
          'Turn the previous funny observation into five distinct short captions. Return JSON: {"captions":[five strings]}.',
        include_image: false,
        output_format: "captions",
      },
    ];
    patch({
      name: document.name || "The image-to-punchline chain",
      description:
        document.description ||
        "One photo. A funny observation. Five very sendable captions.",
      steps,
    });
    setSelected(steps[0].id);
  }
  async function save(nextDocument = document, automatic = false) {
    if (savingRef.current) return;
    setNotice("");
    const parsed = documentSchema.safeParse(nextDocument);
    if (!parsed.success) {
      setError(
        `${automatic ? "Order not saved. " : ""}${parsed.error.issues[0].message}`,
      );
      return;
    }
    savingRef.current = true;
    setBusy(true);
    setError("");
    try {
      const chain = await api<Chain>(
        saved ? `/api/chains/${saved.id}` : "/api/chains",
        {
          method: saved ? "PUT" : "POST",
          body: JSON.stringify(
            saved
              ? { revision: saved.revision, document: parsed.data }
              : parsed.data,
          ),
        },
      );
      setSaved(chain);
      setDocument(clean(chain));
      setBaseline(JSON.stringify(clean(chain)));
      setNotice(
        automatic ? "Step order saved automatically." : "All changes saved.",
      );
      if (!saved) {
        router.replace(`/chains/${chain.id}`);
        router.refresh();
      }
    } catch (e) {
      setError(
        `${automatic ? "Order not saved. Your changes are still here; use Save chain to retry. " : ""}${(e as Error).message}`,
      );
    } finally {
      savingRef.current = false;
      setBusy(false);
    }
  }
  function reorderVisualization(from: number, to: number) {
    if (busy || savingRef.current || from === to) return;
    const nextDocument = {
      ...document,
      steps: moveStep(document.steps, from, to),
    };
    setDocument(nextDocument);
    void save(nextDocument, true);
  }
  async function copy() {
    if (!saved) return;
    setBusy(true);
    setError("");
    try {
      const next = await api<Chain>(`/api/chains/${saved.id}/copy`, {
        method: "POST",
      });
      router.push(`/chains/${next.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function selectStep(id: string) {
    setSelected(id);
    setTab("edit");
    setTimeout(() => stepNameRef.current?.focus(), 0);
  }
  return (
    <div className="page editor-page">
      <Link href="/chains" className="back-link">
        <Icon name="back" size={14} /> ALL CHAINS
      </Link>
      <div className="editor-heading">
        <div>
          <p className="eyebrow">
            {saved
              ? builtIn
                ? "BUILT-IN WORKFLOW"
                : "YOUR NEXT CHAIN REACTION"
              : "A NEW CHAIN REACTION"}
          </p>
          <h1>
            {document.name || "UNTITLED CHAIN"}
            <span className="title-period">.</span>
          </h1>
          <p className="page-description">
            {document.description ||
              "A few connected prompts. Endless possibilities."}
          </p>
        </div>
        <div className="editor-heading-actions">
          <span className={`save-badge ${dirty ? "unsaved" : ""}`}>
            {dirty
              ? "● UNSAVED"
              : saved
                ? `● SAVED · V${saved.revision}`
                : "● NEW CHAIN"}
          </span>
          {saved && (
            <button
              className="button secondary"
              onClick={copy}
              disabled={busy || dirty}
            >
              Copy chain <Icon name="copy" size={17} />
            </button>
          )}
          <button
            className="button secondary"
            disabled={!dirty || busy}
            onClick={() => {
              const nextDocument = saved
                ? clean(saved)
                : { name: "", description: "", steps: [] };
              setDocument(nextDocument);
              if (nextDocument.steps.length <= 1) setTab("edit");
              setError("");
              setNotice("");
            }}
          >
            Discard
          </button>
          <button
            className="button primary"
            onClick={() => void save()}
            disabled={busy || (!dirty && !!saved)}
          >
            {busy ? "Saving…" : "Save chain"}
            <Icon name="check" size={17} />
          </button>
        </div>
      </div>
      {error && (
        <div className="notice error" role="alert">
          {error}
          {error.includes("another session") && (
            <button
              className="text-link"
              onClick={() => window.location.reload()}
            >
              Reload chain
            </button>
          )}
        </div>
      )}
      {notice && (
        <p className="save-notice" role="status">
          {notice}
        </p>
      )}
      {builtIn && (
        <div className="notice">
          This chain is shared with HumorAdmin. Changes are saved to the catalog
          and used for future runs in this tool.
        </div>
      )}
      <div className="tabs" role="tablist" aria-label="Chain views">
        {tabs.map(([key, icon, label], i) => (
          <button
            key={key}
            id={`tab-${key}`}
            role="tab"
            aria-selected={tab === key}
            aria-controls={`panel-${key}`}
            tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)}
            onKeyDown={(event) => {
              if (
                ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              ) {
                event.preventDefault();
                const keys = tabs.map(([key]) => key);
                const next =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? keys.length - 1
                      : (i +
                          (event.key === "ArrowRight" ? 1 : keys.length - 1)) %
                        keys.length;
                setTab(keys[next]);
                documentGlobal().getElementById(`tab-${keys[next]}`)?.focus();
              }
            }}
          >
            <Icon name={icon} size={17} />
            {label}
            {key === "edit" && (
              <span className="tab-count">{document.steps.length}</span>
            )}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "edit" && (
          <>
            <section className="chain-details">
              <div>
                <p className="eyebrow">SET THE SCENE</p>
                <h2>THE BASICS.</h2>
              </div>
              <fieldset disabled={busy}>
                <label>
                  Chain name
                  <input
                    maxLength={200}
                    value={document.name}
                    placeholder="Give this chain a good name"
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                </label>
                <label>
                  Description <span className="muted">(optional)</span>
                  <textarea
                    rows={2}
                    maxLength={2000}
                    value={document.description}
                    placeholder="What should this chain do?"
                    onChange={(e) => patch({ description: e.target.value })}
                  />
                </label>
              </fieldset>
            </section>
            <div className="steps-section-heading">
              <div>
                <p className="eyebrow">ONE PROMPT AT A TIME</p>
                <h2>
                  BUILD THE CHAIN
                  <span className="muted"> ({document.steps.length})</span>
                </h2>
              </div>
              <button
                className="button secondary"
                onClick={newStep}
                disabled={busy || document.steps.length >= 30}
              >
                <Icon name="plus" size={16} /> Add step
              </button>
            </div>
            {!document.steps.length ? (
              <div className="empty-state editor-empty">
                <span className="asterisk">✳</span>
                <h2>EVERY CHAIN STARTS SOMEWHERE.</h2>
                <p>
                  Add your first step, or start with image → observation →
                  captions.
                </p>
                <div className="actions">
                  <button
                    className="button secondary"
                    onClick={newStep}
                    disabled={busy}
                  >
                    Add a blank step
                  </button>
                  <button
                    className="button primary"
                    onClick={addExample}
                    disabled={busy}
                  >
                    Use the example chain <Icon name="arrow" size={16} />
                  </button>
                </div>
              </div>
            ) : (
              <div className="step-editor-layout">
                <div className="step-list">
                  <ol>
                    {document.steps.map((step, index) => (
                      <li
                        key={step.id}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragging !== null && !busy) {
                            patch({
                              steps: moveStep(document.steps, dragging, index),
                            });
                            setDragging(null);
                          }
                        }}
                        className={selected === step.id ? "selected" : ""}
                      >
                        <button
                          className="drag-handle"
                          draggable={!busy}
                          onDragStart={(e) => {
                            setDragging(index);
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", step.id);
                          }}
                          onDragEnd={() => setDragging(null)}
                          aria-label={`Drag step ${index + 1} to reorder`}
                          disabled={busy}
                        >
                          <Icon name="grip" size={14} />
                        </button>
                        <button
                          className="step-list-select"
                          onClick={() => setSelected(step.id)}
                          aria-pressed={selected === step.id}
                        >
                          <span className="step-number">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span>
                            <strong>{step.name}</strong>
                            <small>
                              {step.output_format === "captions"
                                ? "5 captions"
                                : "Text output"}
                              {step.include_image ? " + image" : ""}
                            </small>
                          </span>
                          {issues.some((issue) => issue.index === index) && (
                            <span
                              className="step-alert"
                              title="This step needs attention"
                            >
                              !
                            </span>
                          )}
                        </button>
                        <div className="step-moves">
                          <button
                            aria-label={`Move step ${index + 1} up`}
                            title="Move up"
                            disabled={busy || index === 0}
                            onClick={() =>
                              patch({
                                steps: moveStep(
                                  document.steps,
                                  index,
                                  index - 1,
                                ),
                              })
                            }
                          >
                            ↑
                          </button>
                          <button
                            aria-label={`Move step ${index + 1} down`}
                            title="Move down"
                            disabled={
                              busy || index === document.steps.length - 1
                            }
                            onClick={() =>
                              patch({
                                steps: moveStep(
                                  document.steps,
                                  index,
                                  index + 1,
                                ),
                              })
                            }
                          >
                            ↓
                          </button>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <p className="tiny muted reorder-note">
                    DRAG TO REORDER, OR USE THE ARROWS.
                    <br />
                    THE ORDER IS THE RECIPE.
                  </p>
                </div>
                {chosen && (
                  <section className="step-fields">
                    <div className="step-fields-heading">
                      <div>
                        <p className="eyebrow">
                          STEP {String(selectedIndex + 1).padStart(2, "0")}
                        </p>
                        <h3>GIVE IT DIRECTION.</h3>
                      </div>
                      <button
                        className="icon-button"
                        aria-label={`Delete ${chosen.name}`}
                        title="Delete step"
                        disabled={busy}
                        onClick={() => {
                          const next = document.steps.filter(
                            (step) => step.id !== chosen.id,
                          );
                          patch({ steps: next });
                          setSelected(
                            next[Math.min(selectedIndex, next.length - 1)]
                              ?.id ?? null,
                          );
                        }}
                      >
                        <Icon name="trash" size={18} />
                      </button>
                    </div>
                    <fieldset disabled={busy}>
                      <div className="field-row">
                        <label>
                          Step name
                          <input
                            ref={stepNameRef}
                            value={chosen.name}
                            maxLength={200}
                            onChange={(e) =>
                              patchStep({ name: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          Model
                          <select
                            value={chosen.llm_model_id ?? ""}
                            onChange={(e) =>
                              patchStep({
                                llm_model_id: e.target.value || null,
                              })
                            }
                          >
                            <option value="">Choose a model</option>
                            {models.map((model) => (
                              <option
                                key={model.id}
                                value={model.id}
                                disabled={!model.enabled || !model.supported}
                              >
                                {model.name}
                                {!model.enabled
                                  ? " (disabled)"
                                  : !model.supported
                                    ? " (unsupported provider)"
                                    : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <label>
                        System prompt{" "}
                        <span className="label-hint">THE ROLE + THE RULES</span>
                        <textarea
                          rows={4}
                          maxLength={10000}
                          value={chosen.system_prompt}
                          placeholder="You are a sharp, observant comedy writer…"
                          onChange={(e) =>
                            patchStep({ system_prompt: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        User prompt{" "}
                        <span className="label-hint">
                          WHAT THIS STEP SHOULD DO
                        </span>
                        <textarea
                          rows={5}
                          maxLength={10000}
                          value={chosen.user_prompt}
                          placeholder="Using the previous output, write…"
                          onChange={(e) =>
                            patchStep({ user_prompt: e.target.value })
                          }
                        />
                      </label>
                      <div className="step-input-note">
                        <Icon name="chains" size={17} />
                        <div>
                          <strong>
                            {selectedIndex === 0
                              ? "Input: creative direction"
                              : "Input: previous step’s output"}
                          </strong>
                          <p>
                            {selectedIndex === 0
                              ? "This step starts the chain. Include the image below if it needs to see it."
                              : `Receives the saved output from “${document.steps[selectedIndex - 1].name}”.`}
                          </p>
                        </div>
                      </div>
                      <div className="field-row">
                        <label className="check-field">
                          <input
                            type="checkbox"
                            checked={chosen.include_image}
                            onChange={(e) =>
                              patchStep({ include_image: e.target.checked })
                            }
                          />
                          <span>
                            Include original image
                            <small>
                              Send the uploaded image with this prompt.
                            </small>
                          </span>
                        </label>
                        <label>
                          Output format
                          <select
                            value={chosen.output_format}
                            onChange={(e) =>
                              patchStep({
                                output_format: e.target
                                  .value as ChainStep["output_format"],
                              })
                            }
                          >
                            <option value="text">Text</option>
                            <option value="captions">
                              Five captions (JSON)
                            </option>
                          </select>
                        </label>
                      </div>
                    </fieldset>
                    {issues
                      .filter((issue) => issue.index === selectedIndex)
                      .map((issue) => (
                        <p key={issue.message} className="inline-warning">
                          ! {issue.message}
                        </p>
                      ))}
                  </section>
                )}
              </div>
            )}
            <div className="editor-bottom">
              <span className="tiny muted">
                {issues.length
                  ? `${issues.length} ITEM${issues.length === 1 ? "" : "S"} TO RESOLVE BEFORE RUNNING.`
                  : "READY FOR A CHAIN REACTION."}
              </span>
              {document.steps.length > 1 && (
                <button
                  className="text-link"
                  onClick={() => setTab("visualize")}
                >
                  See the whole picture <Icon name="eye" size={17} />
                </button>
              )}
            </div>
          </>
        )}
        {tab === "visualize" && document.steps.length > 1 && (
          <ChainVisualization
            chain={document}
            models={models}
            dirty={dirty}
            saving={busy}
            onSelect={selectStep}
            onReorder={reorderVisualization}
          />
        )}
        {tab === "run" && (
          <ChainRunPanel
            chain={saved}
            dirty={dirty}
            issues={issues}
            onEdit={() => setTab("edit")}
          />
        )}
        {tab === "media" &&
          (saved ? (
            <ChainMediaPanel chainId={saved.id} />
          ) : (
            <div className="empty-state">
              <h2>FIRST, SAVE YOUR CHAIN.</h2>
              <p>Generated media will live here after your first run.</p>
            </div>
          ))}
      </div>
    </div>
  );
}
function documentGlobal() {
  return window.document;
}
