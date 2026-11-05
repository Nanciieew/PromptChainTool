"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="page">
      <div className="empty-state">
        <span className="asterisk">✳</span>
        <h1>A LINK CAME LOOSE.</h1>
        <p>
          We couldn’t load the prompt room. Check your connection and project
          configuration.
        </p>
        <button className="button primary" onClick={reset}>
          Try again
        </button>
      </div>
    </div>
  );
}
