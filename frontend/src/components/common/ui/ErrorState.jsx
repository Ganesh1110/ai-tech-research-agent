import React from "react"
import { Button } from "./Button"

function humanizeError(message) {
  const raw = message ? String(message) : ""
  const isNetwork = /failed to fetch|networkerror|load failed|connectionrefused|econnrefused|network request failed/i.test(raw)
  if (isNetwork) {
    return {
      friendly: "Can't reach the backend (is it running on :8000?)",
      raw,
    }
  }
  return {
    friendly: raw,
    raw: "",
  }
}

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
  retryLabel = "Retry",
  className = "",
}) {
  const { friendly, raw } = humanizeError(message)

  return (
    <div className={`ui-error-state ${className}`.trim()} role="alert">
      <div className="ui-error-state__content">
        <div className="ui-error-state__title">{title}</div>
        {friendly ? <div className="ui-error-state__msg">{friendly}</div> : null}
        {raw ? (
          <details className="ui-error-state__details">
            <summary>Technical details</summary>
            <code>{raw}</code>
          </details>
        ) : null}
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  )
}
