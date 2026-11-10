import React from "react"

export function Button({
  type = "button",
  variant = "secondary",
  size = "md",
  pill = false,
  loading = false,
  disabled = false,
  className = "",
  children,
  ...props
}) {
  const classes = [
    "ui-btn",
    `ui-btn--${variant}`,
    size === "sm" ? "ui-btn--sm" : "",
    pill ? "ui-btn--pill" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {children}
    </button>
  )
}
