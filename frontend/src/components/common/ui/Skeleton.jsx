import React from "react"

export function Skeleton({
  variant = "text",
  lines = 1,
  className = "",
}) {
  if (variant === "text" && lines > 1) {
    return (
      <div className={`ui-skeleton-group ${className}`.trim()} aria-busy="true" aria-label="Loading">
        {Array.from({ length: lines }).map((_, idx) => (
          <div
            key={idx}
            className="ui-skeleton ui-skeleton--text"
            style={idx === lines - 1 ? { width: "72%" } : undefined}
          />
        ))}
      </div>
    )
  }

  return (
    <div
      className={`ui-skeleton ui-skeleton--${variant} ${className}`.trim()}
      aria-busy="true"
      aria-label="Loading"
    />
  )
}
