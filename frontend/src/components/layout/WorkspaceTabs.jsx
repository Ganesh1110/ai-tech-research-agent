import React, { useRef, useEffect } from "react"
import { XIcon, PlusIcon, FileTextIcon } from "../common/Icons"
import { getTabMeta } from "./navigation"

export function WorkspaceTabs({
  tabs = [],
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
}) {
  const tabsContainerRef = useRef(null)

  // Scroll active tab into view when changed
  useEffect(() => {
    if (!tabsContainerRef.current) return
    const activeEl = tabsContainerRef.current.querySelector(".obsidian-tab.is-active")
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" })
    }
  }, [activeTabId])

  const handleAuxClick = (e, tabId) => {
    // Middle click closes tab
    if (e.button === 1) {
      e.preventDefault()
      onCloseTab(tabId)
    }
  }

  return (
    <div className="obsidian-tabs-bar" role="tablist" aria-label="Workspace document tabs">
      <div className="obsidian-tabs-scroll" ref={tabsContainerRef}>
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId
          const meta = getTabMeta(tab.id)
          const Icon = meta.icon || FileTextIcon

          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              className={`obsidian-tab ${isActive ? "is-active" : ""}`}
              onClick={() => onSelectTab(tab.id)}
              onAuxClick={(e) => handleAuxClick(e, tab.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  onSelectTab(tab.id)
                }
              }}
              title={tab.title || meta.label}
            >
              <span className="obsidian-tab__icon">
                <Icon size={13} />
              </span>
              <span className="obsidian-tab__title">{tab.title || meta.label}</span>
              {tabs.length > 1 && (
                <button
                  type="button"
                  className="obsidian-tab__close"
                  onClick={(e) => {
                    e.stopPropagation()
                    onCloseTab(tab.id)
                  }}
                  title="Close tab (⌘W)"
                  aria-label={`Close ${tab.title || meta.label}`}
                >
                  <XIcon size={11} />
                </button>
              )}
            </div>
          )
        })}
      </div>

      <div className="obsidian-tabs-actions">
        <button
          type="button"
          className="obsidian-tabs__new-btn"
          onClick={onNewTab}
          title="Open new tab / Command Palette (⌘P)"
          aria-label="New tab"
        >
          <PlusIcon size={14} />
        </button>
      </div>
    </div>
  )
}
