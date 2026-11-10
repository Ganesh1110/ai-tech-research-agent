import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react"
import { Button } from "./Button"

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const idCounter = useRef(0)

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const show = useCallback(
    ({ title, message, tone = "info", durationMs = 5000, action }) => {
      const id = ++idCounter.current
      setToasts((prev) => [...prev.slice(-3), { id, title, message, tone, action }])
      if (durationMs > 0) {
        setTimeout(() => dismiss(id), durationMs)
      }
      return id
    },
    [dismiss]
  )

  const api = useMemo(
    () => ({
      show,
      dismiss,
      success: (message, opts = {}) => show({ ...opts, message, tone: "success" }),
      warning: (message, opts = {}) => show({ ...opts, message, tone: "warning" }),
      error: (message, opts = {}) => show({ ...opts, message, tone: "error", durationMs: opts.durationMs ?? 7000 }),
      info: (message, opts = {}) => show({ ...opts, message, tone: "info" }),
    }),
    [show, dismiss]
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="ui-toast-region" aria-live="polite" aria-atomic="false">
        {toasts.map((item) => (
          <div
            key={item.id}
            className={`ui-toast ui-toast--${item.tone}`}
            role={item.tone === "error" ? "alert" : "status"}
          >
            <div className="ui-toast__content">
              {item.title ? <div className="ui-toast__title">{item.title}</div> : null}
              <div className="ui-toast__msg">{item.message}</div>
            </div>
            <div className="ui-toast__actions">
              {item.action ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    item.action.onClick?.()
                    dismiss(item.id)
                  }}
                >
                  {item.action.label}
                </Button>
              ) : null}
              <button
                type="button"
                className="ui-toast__dismiss"
                aria-label="Dismiss notification"
                onClick={() => dismiss(item.id)}
              >
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    return {
      show: () => {},
      dismiss: () => {},
      success: () => {},
      warning: () => {},
      error: () => {},
      info: () => {},
    }
  }
  return ctx
}
