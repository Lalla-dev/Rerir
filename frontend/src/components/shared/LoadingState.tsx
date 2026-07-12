interface LoadingStateProps {
  message?: string;
  variant?: "page" | "section" | "inline";
}

export default function LoadingState({
  message,
  variant = "page",
}: LoadingStateProps) {
  if (variant === "inline") {
    return (
      <span className="loading-inline" aria-busy="true" aria-live="polite">
        <span className="loading-dots">
          <span className="loading-dot" />
          <span className="loading-dot" />
          <span className="loading-dot" />
        </span>
        {message && <span className="loading-inline__msg">{message}</span>}
      </span>
    );
  }

  if (variant === "section") {
    return (
      <div className="loading-section" aria-busy="true" aria-live="polite">
        <div className="loading-dots">
          <span className="loading-dot" />
          <span className="loading-dot" />
          <span className="loading-dot" />
        </div>
        {message && <p className="loading-section__msg">{message}</p>}
      </div>
    );
  }

  // page variant — full skeleton
  return (
    <div className="loading-page" aria-busy="true" aria-live="polite">
      <div className="loading-page__inner">
        <div className="skel" style={{ width: "45%", height: 20, borderRadius: 6, marginBottom: 10 }} />
        <div className="skel" style={{ width: "30%", height: 13, borderRadius: 4, marginBottom: 28 }} />
        <div className="skel" style={{ width: "100%", height: 80, borderRadius: 10, marginBottom: 14 }} />
        <div className="skel" style={{ width: "100%", height: 80, borderRadius: 10, marginBottom: 14 }} />
        <div className="skel" style={{ width: "70%", height: 80, borderRadius: 10 }} />
      </div>
      {message && <p className="loading-page__msg">{message}</p>}
    </div>
  );
}
