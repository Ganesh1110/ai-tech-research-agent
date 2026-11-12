import React, { useCallback, useEffect, useId, useRef, useState } from "react"

export function Tabs({
  tabs = [],
  value,
  onChange,
  ariaLabel = "Sections",
  idPrefix,
  className = "",
}) {
  const generatedPrefix = useId()
  const prefix = idPrefix || generatedPrefix
  const listRef = useRef(null)
  const [scrollCue, setScrollCue] = useState({ left: false, right: false })

  const updateScrollCue = useCallback(() => {
    const el = listRef.current
    if (!el) return
    const hasLeft = el.scrollLeft > 4
    const hasRight = el.scrollWidth - el.clientWidth - el.scrollLeft > 4
    setScrollCue((prev) =>
      prev.left === hasLeft && prev.right === hasRight ? prev : { left: hasLeft, right: hasRight }
    )
  }, [])

  useEffect(() => {
    updateScrollCue()
    const el = listRef.current
    if (!el) return
    el.addEventListener("scroll", updateScrollCue, { passive: true })
    window.addEventListener("resize", updateScrollCue)
    let ro = null
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(updateScrollCue)
      ro.observe(el)
    }
    return () => {
      el.removeEventListener("scroll", updateScrollCue)
      window.removeEventListener("resize", updateScrollCue)
      ro?.disconnect()
    }
  }, [updateScrollCue, tabs.length])

  const scrollByStep = (dir) => {
    const el = listRef.current
    if (!el) return
    el.scrollBy({ left: dir * 160, behavior: "smooth" })
  }

  const handleKeyDown = (event, index) => {
    const enabledIndices = tabs
      .map((tab, idx) => (tab.disabled ? -1 : idx))
      .filter((idx) => idx !== -1)
    if (enabledIndices.length === 0) return

    let targetIndex = null
    if (event.key === "ArrowRight") {
      const next = enabledIndices.find((idx) => idx > index)
      targetIndex = next !== undefined ? next : enabledIndices[0]
    } else if (event.key === "ArrowLeft") {
      const prev = [...enabledIndices].reverse().find((idx) => idx < index)
      targetIndex = prev !== undefined ? prev : enabledIndices[enabledIndices.length - 1]
    } else if (event.key === "Home") {
      targetIndex = enabledIndices[0]
    } else if (event.key === "End") {
      targetIndex = enabledIndices[enabledIndices.length - 1]
    }

    if (targetIndex !== null) {
      event.preventDefault()
      const targetTab = tabs[targetIndex]
      onChange?.(targetTab.id)
      const buttons = listRef.current?.querySelectorAll('[role="tab"]')
      buttons?.[targetIndex]?.focus()
    }
  }

  const wrapClasses = [
    "ui-tabs-wrap",
    scrollCue.left ? "has-overflow-left" : "",
    scrollCue.right ? "has-overflow-right" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <div className={wrapClasses}>
      {scrollCue.left && (
        <button
          type="button"
          className="ui-tabs__cue ui-tabs__cue--left"
          aria-label="Scroll tabs left"
          onClick={() => scrollByStep(-1)}
        >
          ‹
        </button>
      )}
      <div ref={listRef} className="ui-tabs" role="tablist" aria-label={ariaLabel}>
        {tabs.map((tab, idx) => {
          const selected = tab.id === value
          return (
            <button
              key={tab.id}
              id={`${prefix}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${prefix}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              disabled={tab.disabled}
              className="ui-tabs__tab"
              onClick={() => onChange?.(tab.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>
      {scrollCue.right && (
        <button
          type="button"
          className="ui-tabs__cue ui-tabs__cue--right"
          aria-label="Scroll tabs right"
          onClick={() => scrollByStep(1)}
        >
          ›
        </button>
      )}
    </div>
  )
}
