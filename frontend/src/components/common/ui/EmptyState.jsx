import React from "react"

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = "",
}) {
  return (
    <div className={`ui-empty-state ${className}`.trim()} role="status">
      {icon ? <div className="ui-empty-state__icon" aria-hidden="true">{icon}</div> : null}
      {title ? <h3 className="ui-empty-state__title">{title}</h3> : null}
      {description ? <p className="ui-empty-state__desc">{description}</p> : null}
      {action ? <div>{action}</div> : null}
    </div>
  )
}
