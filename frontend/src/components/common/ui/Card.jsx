import React from "react"

export function Card({
  as: Component = "div",
  variant = "glass",
  interactive = false,
  compact = false,
  className = "",
  children,
  ...props
}) {
  const classes = [
    "ui-card",
    `ui-card--${variant}`,
    interactive ? "ui-card--interactive" : "",
    compact ? "ui-card--compact" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <Component className={classes} {...props}>
      {children}
    </Component>
  )
}
