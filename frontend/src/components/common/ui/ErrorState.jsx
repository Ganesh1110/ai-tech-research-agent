import React from "react"
import { Button } from "./Button"

function humanizeError(errorOrMessage) {
  const isObj = errorOrMessage && typeof errorOrMessage === "object"
  const raw = isObj
    ? String(errorOrMessage.message || "")
    : errorOrMessage
    ? String(errorOrMessage)
    : ""
  const status = isObj && errorOrMessage.status ? Number(errorOrMessage.status) : null
  const isNetwork =
    (isObj && Boolean(errorOrMessage.isNetworkError)) ||
    /failed to fetch|networkerror|load failed|connectionrefused|econnrefused|network request failed/i.test(raw)

  if (isNetwork && !status) {
    return {
      friendly: "Can't reach the backend (is it running on :8000?)",
      raw,
    }
  }

  const parsedStatus = status || (raw.match(/\b([45]\d{2})\b/) ? Number(raw.match(/\b([45]\d{2})\b/)[1]) : null)
  if (parsedStatus || isObj || raw) {
    return {
      friendly: parsedStatus ? `The server returned an error (${parsedStatus})` : "The server returned an error",
      raw,
    }
  }

  return {
    friendly: "",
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
