import React, { useId, useRef } from "react"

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

  return (
    <div ref={listRef} className={`ui-tabs ${className}`.trim()} role="tablist" aria-label={ariaLabel}>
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
  )
}
