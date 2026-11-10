import React from "react"

/**
 * Pill / Badge primitive.
 * Status tones ("success", "warning", "danger") must ONLY be used for status.
 * Decorative tones ("violet", "cyan", "indigo", "magenta", "neutral") must never convey status.
 */
export function Pill({
  tone = "neutral",
  className = "",
  children,
  ...props
}) {
  const classes = ["ui-pill", `ui-pill--${tone}`, className].filter(Boolean).join(" ")
  return (
    <span className={classes} {...props}>
      {children}
    </span>
  )
}
