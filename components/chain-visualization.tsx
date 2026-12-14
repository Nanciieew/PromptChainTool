"use client";
import { useRef, useState } from "react";
import type { ChainDocument, Model } from "@/lib/types";
import { chainIssues } from "@/lib/validation";
import { Icon } from "./icons";
export function ChainVisualization({
  chain,
  models,
  dirty,
  saving,
  onSelect,
  onReorder,
}: {
  chain: ChainDocument;
  models: Model[];
  dirty: boolean;
  saving: boolean;
  onSelect: (id: string) => void;
  onReorder: (from: number, to: number) => void;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const pointerDrag = useRef<{
    from: number;
    to: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  function clearDrag() {
    pointerDrag.current = null;
    setDragging(null);
    setTarget(null);
  }
  const [first, last] = [chain.steps[0], chain.steps.at(-1)];
  const issues = chainIssues(chain, models);
  return (
    <section className="visualization">
      <div className="visualization-heading">
        <div>
          <p className="eyebrow">THE BIG PICTURE</p>
          <h2>
            A CHAIN REACTION,
            <br />
            <em>WITHOUT THE GUESSWORK.</em>
          </h2>
          <p>
            Drag steps to change the sequence. Each move saves automatically.
            Select a step to edit it.
          </p>
        </div>
        <span className={`save-badge ${dirty ? "unsaved" : ""}`}>
          {saving
            ? "● SAVING…"
            : dirty
              ? "● UNSAVED CHANGES"
              : "● CURRENT CHAIN"}
        </span>
      </div>
      <div className="diagram-legend">
        <span>
          <i className="legend-line" /> Previous step’s output
        </span>
        <span>
          <Icon name="image" size={14} /> Original image included
        </span>
        <span>
          <i className="legend-warning" /> Needs attention
        </span>
      </div>
      <div
        className="diagram-canvas"
        role="region"
        aria-label="Linear prompt chain visualization"
        tabIndex={0}
      >
        <ol className="linear-chain">
          <li className="terminal-node">
            <span className="node-icon">
              <Icon name="image" size={26} />
            </span>
            <span className="tiny muted">WHERE IT STARTS</span>
            <strong>YOUR INPUT</strong>
            <span>Image + creative direction</span>
          </li>
          {chain.steps.map((step, index) => {
            const problems = issues.filter((issue) => issue.index === index);
            const model = models.find(
              (model) => model.id === step.llm_model_id,
            );
            return (
              <li
                className="flow-group"
                key={step.id}
                data-step-id={step.id}
                onDragOver={(event) => {
                  if (saving || dragging === null) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  setTarget(index);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const from = dragging;
                  clearDrag();
                  if (!saving && from !== null) onReorder(from, index);
                }}
              >
                <div className="flow-connector" aria-hidden="true">
                  <span>
                    {index === 0
                      ? first?.include_image
                        ? "input"
                        : "direction"
                      : "output"}
                  </span>
                  <i />
                  <Icon name="arrow" size={16} />
                </div>
                <div
                  className={`flow-card ${dragging === index ? "is-dragging" : ""} ${target === index && dragging !== index ? "is-drop-target" : ""}`}
                  draggable={!saving}
                  onDragStart={(event) => {
                    if (saving || event.defaultPrevented) {
                      event.preventDefault();
                      return;
                    }
                    setDragging(index);
                    setTarget(index);
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", step.id);
                  }}
                  onDragEnd={clearDrag}
                >
                  <button
                    className={`flow-node ${problems.length ? "has-issues" : ""}`}
                    onClick={() => onSelect(step.id)}
                    aria-label={`Edit step ${index + 1}: ${step.name}${problems.length ? `. ${problems.map((issue) => issue.message).join(" ")}` : ""}`}
                  >
                    <div className="flow-node-top">
                      <span className="step-number">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <Icon
                        name={
                          step.output_format === "captions" ? "sparkle" : "text"
                        }
                      />
                    </div>
                    <span className="tiny muted">STEP {index + 1}</span>
                    <h3>{step.name || "Untitled step"}</h3>
                    <p>
                      {step.user_prompt ||
                        step.system_prompt ||
                        "A prompt goes here."}
                    </p>
                    <div className="node-model">
                      <span className="model-dot" />
                      {model?.name ?? "Choose a model"}
                    </div>
                    <div className="node-output">
                      <span>
                        {step.output_format === "captions"
                          ? "5 captions · JSON"
                          : "Text"}
                      </span>
                      {step.include_image && (
                        <span
                          className="image-badge"
                          title="Receives the original image"
                        >
                          <Icon name="image" size={12} /> Image
                        </span>
                      )}
                    </div>
                    {problems.length > 0 && (
                      <span className="node-warning">
                        ! {problems[0].message}
                      </span>
                    )}
                    <span className="node-edit">
                      Open step <Icon name="arrow" size={13} />
                    </span>
                  </button>
                  <div
                    className="flow-reorder"
                    aria-label={`Reorder ${step.name}`}
                  >
                    <button
                      className="flow-drag-handle"
                      aria-label={`Drag step ${index + 1} to reorder`}
                      title="Drag to reorder"
                      disabled={saving}
                      draggable={false}
                      onDragStart={(event) => event.preventDefault()}
                      onPointerDown={(event) => {
                        if (saving || !event.isPrimary || event.button !== 0)
                          return;
                        event.preventDefault();
                        event.currentTarget.focus();
                        event.currentTarget.setPointerCapture(event.pointerId);
                        pointerDrag.current = {
                          from: index,
                          to: index,
                          x: event.clientX,
                          y: event.clientY,
                          moved: false,
                        };
                      }}
                      onPointerMove={(event) => {
                        const drag = pointerDrag.current;
                        if (!drag) return;
                        if (
                          !drag.moved &&
                          Math.hypot(
                            event.clientX - drag.x,
                            event.clientY - drag.y,
                          ) < 6
                        )
                          return;
                        drag.moved = true;
                        setDragging(drag.from);
                        const card = window.document
                          .elementFromPoint(event.clientX, event.clientY)
                          ?.closest<HTMLElement>("[data-step-id]");
                        const next = chain.steps.findIndex(
                          (item) => item.id === card?.dataset.stepId,
                        );
                        drag.to = next;
                        setTarget(next < 0 ? null : next);
                      }}
                      onPointerUp={(event) => {
                        const drag = pointerDrag.current;
                        clearDrag();
                        event.currentTarget.releasePointerCapture(
                          event.pointerId,
                        );
                        if (drag?.moved && drag.to >= 0 && !saving)
                          onReorder(drag.from, drag.to);
                      }}
                      onPointerCancel={clearDrag}
                      onLostPointerCapture={clearDrag}
                      onKeyDown={(event) => {
                        const offset = ["ArrowLeft", "ArrowUp"].includes(
                          event.key,
                        )
                          ? -1
                          : ["ArrowRight", "ArrowDown"].includes(event.key)
                            ? 1
                            : 0;
                        if (!offset) return;
                        event.preventDefault();
                        if (
                          index + offset >= 0 &&
                          index + offset < chain.steps.length
                        )
                          onReorder(index, index + offset);
                      }}
                    >
                      <Icon name="grip" size={16} />
                      <span>Drag to reorder</span>
                    </button>
                    <button
                      aria-label={`Move step ${index + 1} earlier`}
                      title="Move earlier"
                      disabled={saving || index === 0}
                      onClick={() => onReorder(index, index - 1)}
                    >
                      ←
                    </button>
                    <button
                      aria-label={`Move step ${index + 1} later`}
                      title="Move later"
                      disabled={saving || index === chain.steps.length - 1}
                      onClick={() => onReorder(index, index + 1)}
                    >
                      →
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
          {chain.steps.length > 0 && (
            <li className="flow-group">
              <div className="flow-connector" aria-hidden="true">
                <span>
                  {last?.output_format === "captions" ? "render" : "output"}
                </span>
                <i />
                <Icon name="arrow" size={16} />
              </div>
              <div className="terminal-node output-node">
                <span className="node-icon">
                  <Icon name="sparkle" size={26} />
                </span>
                <span className="tiny muted">THE PAYOFF</span>
                <strong>
                  {last?.output_format === "captions"
                    ? "FIVE MEMES"
                    : "TEXT OUTPUT"}
                </strong>
                <span>
                  {last?.output_format === "captions"
                    ? "Ready for the group chat"
                    : "Choose five captions to render"}
                </span>
              </div>
            </li>
          )}
        </ol>
        {!chain.steps.length && (
          <p className="diagram-empty">
            Your chain needs its first link. Add a step in the editor.
          </p>
        )}
      </div>
      <div className="diagram-footer">
        <span>
          <Icon name="chains" size={15} />
          {chain.steps.length} steps · Linear execution
        </span>
        <span>
          One output becomes the next input. Original image is included only
          where marked.
        </span>
      </div>
    </section>
  );
}
