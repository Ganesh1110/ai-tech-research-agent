import React, { useEffect, useRef } from "react"
import { ALL_NAV_ITEMS, NAV_SECTIONS } from "./navigation"
import { BrainIcon, ClockIcon, SearchIcon, XIcon } from "../common/Icons"
import { Button, StatusDot } from "../common/ui"
import { getRuntimeChipState } from "./Header"

const MOBILE_PRIMARY_IDS = new Set(["overview", "discoveries", "problem_radar", "idea_vault"])

function getFocusableElements(container) {
  if (!container) return []
  return Array.from(
    container.querySelectorAll(
      'button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => !el.hasAttribute("aria-hidden"))
}

export function MobileDrawer({
  open,
  onClose,
  currentTab,
  onSelectTab,
  triggerRef,
  focusTarget = "nav",
  searchQuery = "",
  onSearchChange,
  onSearchSubmit,
  isSchedulerRunning = false,
  schedulerKnown = false,
  nextScanCountdown = "",
  healthData,
  backendReachable,
}) {
  const drawerRef = useRef(null)
  const searchInputRef = useRef(null)
  const previousFocusRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    previousFocusRef.current = triggerRef?.current || document.activeElement

    const frame = requestAnimationFrame(() => {
      if (focusTarget === "search" && searchInputRef.current) {
        searchInputRef.current.focus()
        return
      }
      const focusables = getFocusableElements(drawerRef.current)
      const current = focusables.find((el) => el.getAttribute("aria-current") === "page")
      ;(current || focusables[0] || drawerRef.current)?.focus()
    })

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault()
        onClose?.()
        return
      }
      if (event.key === "Tab") {
        const focusables = getFocusableElements(drawerRef.current)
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

    window.addEventListener("keydown", handleKeyDown)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("keydown", handleKeyDown)
      const target = triggerRef?.current || previousFocusRef.current
      if (target && typeof target.focus === "function") {
        requestAnimationFrame(() => target.focus())
      }
    }
  }, [open, focusTarget, onClose, triggerRef])

  if (!open) return null

  const runtime = getRuntimeChipState(healthData, backendReachable)

  return (
    <div
      className="mobile-drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div
        id="shell-mobile-drawer"
        ref={drawerRef}
        className="mobile-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Workspace navigation"
        tabIndex={-1}
      >
        <div className="mobile-drawer__head">
          <div className="shell-brand">
            <span className="shell-brand__mark" aria-hidden="true">
              <BrainIcon size={18} />
            </span>
            <span className="shell-brand__name">AI Research</span>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close navigation menu">
            <XIcon size={16} />
          </Button>
        </div>

        <div className="mobile-drawer__body">
          <form
            className="mobile-drawer__search"
            role="search"
            aria-label="Search discoveries"
            onSubmit={(event) => {
              event.preventDefault()
              onSearchSubmit?.(searchQuery)
              onClose?.()
            }}
          >
            <SearchIcon size={15} color="var(--text-faint)" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              className="ui-input"
              aria-label="Search discoveries"
              value={searchQuery}
              onChange={(e) => onSearchChange?.(e.target.value)}
              placeholder="Search discoveries…"
            />
            <Button type="submit" variant="secondary" size="sm">
              Go
            </Button>
          </form>
          {NAV_SECTIONS.map((section) => {
            const entries = section.items
              ? section.items
              : [{ id: section.tabId, label: section.label, icon: section.icon }]
            return (
              <div key={section.id} className="mobile-drawer__group">
                <div className="mobile-drawer__group-label">{section.label}</div>
                {entries.map((item) => {
                  const Icon = item.icon
                  const isCurrent = currentTab === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`mobile-drawer__item ${isCurrent ? "is-current" : ""}`.trim()}
                      aria-current={isCurrent ? "page" : undefined}
                      onClick={() => {
                        onSelectTab(item.id)
                        onClose?.()
                      }}
                    >
                      <Icon size={16} aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>

        <div className="mobile-drawer__foot">
          <div className="mobile-drawer__foot-row">
            <StatusDot
              status={runtime.dotStatus}
              pulse={runtime.pulse}
              label={runtime.label}
            />
            <span className="style-guide-meta">{runtime.detail}</span>
          </div>
          {schedulerKnown && backendReachable !== false && isSchedulerRunning && (
            <div className="mobile-drawer__scheduler">
              <ClockIcon size={13} color="var(--cyan)" aria-hidden="true" />
              <span>Next cycle in {nextScanCountdown}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function MobileNavigation({ currentTab, onSelectTab, onOpenDrawer, drawerOpen }) {
  const primaryItems = ALL_NAV_ITEMS.filter((item) => MOBILE_PRIMARY_IDS.has(item.id))
  const inMore = !MOBILE_PRIMARY_IDS.has(currentTab)

  return (
    <nav className="mobile-navigation" aria-label="Quick navigation">
      {primaryItems.map((item) => {
        const Icon = item.icon
        return (
          <button
            key={item.id}
            type="button"
            aria-current={currentTab === item.id ? "page" : undefined}
            aria-label={item.label}
            onClick={() => onSelectTab(item.id)}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{item.mobileLabel || item.label}</span>
          </button>
        )
      })}
      <button
        type="button"
        aria-expanded={drawerOpen}
        aria-controls="shell-mobile-drawer"
        onClick={onOpenDrawer}
      >
        <span aria-hidden="true">☰</span>
        <span>Menu</span>
      </button>
    </nav>
  )
}
