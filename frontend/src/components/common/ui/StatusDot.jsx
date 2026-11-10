import React from "react"

export function StatusDot({
  status = "idle",
  pulse = false,
  label,
  className = "",
}) {
  const classes = [
    "ui-status-dot",
    `ui-status-dot--${status}`,
    pulse ? "ui-status-dot--pulse" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <span className={classes}>
      <span className="ui-status-dot__orb" aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </span>
  )
}
