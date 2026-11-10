import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react"
import { Button } from "./Button"

function getFocusableElements(container) {
  if (!container) return []
  return Array.from(
    container.querySelectorAll(
      'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => !el.hasAttribute("aria-hidden"))
}

export function ConfirmDialog({
  open,
  title = "Confirm action",
  description = "",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "primary",
  loading = false,
  onConfirm,
  onCancel,
}) {
  const titleId = useId()
  const descId = useId()
  const dialogRef = useRef(null)
  const previousFocusRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    if (!previousFocusRef.current || previousFocusRef.current === document.body) {
      previousFocusRef.current = document.activeElement
    }

    const focusFirst = () => {
      const focusables = getFocusableElements(dialogRef.current)
      if (focusables.length > 0) {
        focusables[0].focus()
      } else {
        dialogRef.current?.focus()
      }
    }
    const frame = requestAnimationFrame(focusFirst)

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault()
        onCancel?.()
        return
      }
      if (event.key === "Tab") {
        const focusables = getFocusableElements(dialogRef.current)
        if (focusables.length === 0) {
          event.preventDefault()
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("keydown", onKeyDown)
      const prev = previousFocusRef.current
      previousFocusRef.current = null
      if (prev && typeof prev.focus === "function") {
        requestAnimationFrame(() => prev.focus())
      }
    }
  }, [open, onCancel])

  if (!open) return null

  return (
    <div
      className="ui-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel?.()
        }
      }}
    >
      <div
        ref={dialogRef}
        className={`ui-modal ${variant === "danger" ? "ui-modal--danger" : ""}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
      >
        <h2 id={titleId} className="ui-modal__title">
          {title}
        </h2>
        {description ? (
          <p id={descId} className="ui-modal__desc">
            {description}
          </p>
        ) : null}
        <div className="ui-modal__actions">
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant === "danger" ? "danger" : "primary"}
            size="sm"
            onClick={onConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

const ConfirmContext = createContext(null)

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null)
  const resolverRef = useRef(null)

  const close = useCallback((accepted) => {
    const resolve = resolverRef.current
    resolverRef.current = null
    setRequest(null)
    resolve?.(accepted)
  }, [])

  const confirm = useCallback((options) => {
    const config = typeof options === "string" ? { description: options } : options || {}
    return new Promise((resolve) => {
      resolverRef.current = resolve
      setRequest(config)
    })
  }, [])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <ConfirmDialog
        open={Boolean(request)}
        title={request?.title || "Confirm action"}
        description={request?.description || ""}
        confirmLabel={request?.confirmLabel || "Confirm"}
        cancelLabel={request?.cancelLabel || "Cancel"}
        variant={request?.variant || "primary"}
        onConfirm={() => close(true)}
        onCancel={() => close(false)}
      />
    </ConfirmContext.Provider>
  )
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext)
  if (!ctx) {
    return async () => false
  }
  return ctx
}
