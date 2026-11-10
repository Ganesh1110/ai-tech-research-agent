import React from "react"
import { Button } from "./Button"

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
  retryLabel = "Retry",
  className = "",
}) {
  return (
    <div className={`ui-error-state ${className}`.trim()} role="alert">
      <div>
        <div className="ui-error-state__title">{title}</div>
        {message ? <div className="ui-error-state__msg">{message}</div> : null}
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  )
}
