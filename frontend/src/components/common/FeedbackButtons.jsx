import React from "react"

export function FeedbackButtons({ value, onVote, disabled = false, compact = false }) {
  const button = (vote, label, glyph) => {
    const isSelected = value === vote
    const voteTone = vote === 1 ? "is-positive" : "is-negative"
    return (
      <button
        type="button"
        aria-label={label}
        aria-pressed={isSelected}
        title={label}
        disabled={disabled}
        className={`ui-feedback-btn ${compact ? "is-compact" : ""} ${
          isSelected ? `is-selected ${voteTone}` : ""
        }`.trim()}
        onClick={(event) => {
          event.stopPropagation()
          onVote?.(isSelected ? null : vote)
        }}
      >
        {glyph}
      </button>
    )
  }

  return (
    <div className="ui-feedback-group" aria-label="Rate this item">
      {button(1, "Useful discovery", "👍")}
      {button(-1, "Not useful", "👎")}
    </div>
  )
}
