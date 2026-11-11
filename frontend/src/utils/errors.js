/**
 * Normalize network, Vite-proxy 5xx, and structured JSON server errors
 * into a unified user-facing message.
 */
export function humanizeError(errorOrMessage) {
  const isObj = errorOrMessage && typeof errorOrMessage === "object"
  const raw = isObj
    ? String(errorOrMessage.message || "")
    : errorOrMessage
    ? String(errorOrMessage)
    : ""
  const status = isObj && errorOrMessage.status ? Number(errorOrMessage.status) : null
  const isProxy5xx =
    isObj &&
    (Boolean(errorOrMessage.isProxyError) ||
      (status >= 500 && errorOrMessage.isJsonBody === false))
  const isNetwork =
    isProxy5xx ||
    (isObj && Boolean(errorOrMessage.isNetworkError)) ||
    /failed to fetch|networkerror|load failed|connectionrefused|econnrefused|network request failed/i.test(raw)

  if (isNetwork && (!status || isProxy5xx)) {
    return {
      friendly: "Backend unreachable — could not connect to the API server.",
      raw,
    }
  }

  const parsedStatus =
    status || (raw.match(/\b([45]\d{2})\b/) ? Number(raw.match(/\b([45]\d{2})\b/)[1]) : null)
  if (parsedStatus || isObj || raw) {
    return {
      friendly: parsedStatus
        ? `The server returned an error (${parsedStatus})`
        : "The server returned an error",
      raw,
    }
  }

  return {
    friendly: "",
    raw: "",
  }
}
