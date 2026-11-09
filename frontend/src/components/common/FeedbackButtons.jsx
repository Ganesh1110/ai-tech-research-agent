import React from "react"

export function FeedbackButtons({ value, onVote, disabled = false, compact = false }) {
  const button = (vote, label, glyph) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={value === vote}
      title={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation()
        onVote?.(value === vote ? null : vote)
      }}
      style={{
        minWidth: compact ? 30 : 34,
        minHeight: compact ? 28 : 32,
        padding: compact ? "3px 7px" : "5px 9px",
        borderRadius: 7,
        border: `1px solid ${value === vote ? (vote === 1 ? "rgba(52,211,153,.65)" : "rgba(251,113,133,.65)") : "var(--border-subtle, rgba(148,163,184,.22))"}`,
        background: value === vote ? (vote === 1 ? "rgba(16,185,129,.16)" : "rgba(244,63,94,.14)") : "rgba(255,255,255,.03)",
        color: value === vote ? (vote === 1 ? "#6ee7b7" : "#fda4af") : "var(--text-muted, #94a3b8)",
        fontSize: compact ? 13 : 14,
        cursor: disabled ? "wait" : "pointer",
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {glyph}
    </button>
  )

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }} aria-label="Rate this item">
      {button(1, "Useful discovery", "👍")}
      {button(-1, "Not useful", "👎")}
    </div>
  )
}
