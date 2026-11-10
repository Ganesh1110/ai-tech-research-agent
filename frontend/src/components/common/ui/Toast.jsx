import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { Button } from "./Button"

const ToastContext = createContext(null)
const MAX_TOASTS = 3

function ToastItem({ item, onDismiss }) {
  const remainingRef = useRef(item.durationMs)
  const startedAtRef = useRef(0)
  const timerRef = useRef(null)
  const pausedRef = useRef(false)

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const startTimer = useCallback(() => {
    if (item.durationMs <= 0 || pausedRef.current) return
    clearTimer()
    startedAtRef.current = Date.now()
    timerRef.current = setTimeout(() => {
      onDismiss(item.id)
    }, Math.max(50, remainingRef.current))
  }, [item.durationMs, item.id, onDismiss, clearTimer])

  const pauseTimer = useCallback(() => {
    if (pausedRef.current || item.durationMs <= 0) return
    pausedRef.current = true
    if (startedAtRef.current) {
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current))
    }
    clearTimer()
  }, [item.durationMs, clearTimer])

  const resumeTimer = useCallback(() => {
    if (!pausedRef.current) return
    pausedRef.current = false
    startTimer()
  }, [startTimer])

  useEffect(() => {
    startTimer()
    return clearTimer
  }, [startTimer, clearTimer])

  return (
    <div
      className={`ui-toast ui-toast--${item.tone}`}
      role={item.tone === "error" ? "alert" : "status"}
      onMouseEnter={pauseTimer}
      onMouseLeave={resumeTimer}
      onFocus={pauseTimer}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          resumeTimer()
        }
      }}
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
              onDismiss(item.id)
            }}
          >
            {item.action.label}
          </Button>
        ) : null}
        <button
          type="button"
          className="ui-toast__dismiss"
          aria-label="Dismiss notification"
          onClick={() => onDismiss(item.id)}
        >
          ✕
        </button>
      </div>
    </div>
  )
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const idCounter = useRef(0)

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const show = useCallback(({ title, message, tone = "info", durationMs = 5000, action }) => {
    const id = ++idCounter.current
    setToasts((prev) => [...prev.slice(-(MAX_TOASTS - 1)), { id, title, message, tone, durationMs, action }])
    return id
  }, [])

  const api = useMemo(
    () => ({
      show,
      dismiss,
      success: (message, opts = {}) => show({ ...opts, message, tone: "success" }),
      warning: (message, opts = {}) => show({ ...opts, message, tone: "warning" }),
      error: (message, opts = {}) =>
        show({ ...opts, message, tone: "error", durationMs: opts.durationMs ?? 7000 }),
      info: (message, opts = {}) => show({ ...opts, message, tone: "info" }),
    }),
    [show, dismiss]
  )

  const politeToasts = toasts.filter((t) => t.tone !== "error")
  const assertiveToasts = toasts.filter((t) => t.tone === "error")

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="ui-toast-region">
        <div aria-live="polite" aria-atomic="false" style={{ display: "contents" }}>
          {politeToasts.map((item) => (
            <ToastItem key={item.id} item={item} onDismiss={dismiss} />
          ))}
        </div>
        <div aria-live="assertive" aria-atomic="false" style={{ display: "contents" }}>
          {assertiveToasts.map((item) => (
            <ToastItem key={item.id} item={item} onDismiss={dismiss} />
          ))}
        </div>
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
