import React, { useEffect, useRef, useState } from "react"
import { NAV_SECTIONS, getActiveSectionId } from "./navigation"

export function TopPillNav({ currentTab, onSelectTab }) {
  const [openMenuId, setOpenMenuId] = useState(null)
  const navRef = useRef(null)
  const triggerRefs = useRef({})
  const menuRefs = useRef({})
  const activeSectionId = getActiveSectionId(currentTab)

  useEffect(() => {
    if (!openMenuId) return undefined
    const handlePointerDown = (event) => {
      if (navRef.current && !navRef.current.contains(event.target)) {
        setOpenMenuId(null)
      }
    }
    const handleFocusIn = (event) => {
      if (navRef.current && !navRef.current.contains(event.target)) {
        setOpenMenuId(null)
      }
    }
    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("focusin", handleFocusIn)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("focusin", handleFocusIn)
    }
  }, [openMenuId])

  const openAndFocusMenuItem = (sectionId, focusPosition = "active") => {
    setOpenMenuId(sectionId)
    requestAnimationFrame(() => {
      const menuEl = menuRefs.current[sectionId]
      if (!menuEl) return
      const items = Array.from(menuEl.querySelectorAll('[role="menuitem"]'))
      if (items.length === 0) return
      let target = items[0]
      if (focusPosition === "last") {
        target = items[items.length - 1]
      } else if (focusPosition === "active") {
        const current = items.find((el) => el.getAttribute("aria-current") === "page")
        if (current) target = current
      }
      target.focus()
    })
  }

  const moveTriggerFocus = (currentIndex, delta) => {
    const nextIndex = (currentIndex + delta + NAV_SECTIONS.length) % NAV_SECTIONS.length
    const nextSection = NAV_SECTIONS[nextIndex]
    triggerRefs.current[nextSection.id]?.focus()
    if (openMenuId) {
      if (nextSection.items) {
        openAndFocusMenuItem(nextSection.id, "first")
      } else {
        setOpenMenuId(null)
      }
    }
  }

  const handleTriggerKeyDown = (event, section, index) => {
    if (event.key === "ArrowRight") {
      event.preventDefault()
      moveTriggerFocus(index, 1)
    } else if (event.key === "ArrowLeft") {
      event.preventDefault()
      moveTriggerFocus(index, -1)
    } else if (section.items && (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ")) {
      event.preventDefault()
      openAndFocusMenuItem(section.id, "active")
    } else if (section.items && event.key === "ArrowUp") {
      event.preventDefault()
      openAndFocusMenuItem(section.id, "last")
    } else if (event.key === "Escape" && openMenuId) {
      event.preventDefault()
      setOpenMenuId(null)
    }
  }

  const handleMenuKeyDown = (event, section, sectionIndex) => {
    const menuEl = menuRefs.current[section.id]
    const items = menuEl ? Array.from(menuEl.querySelectorAll('[role="menuitem"]')) : []
    const currentIndex = items.indexOf(document.activeElement)

    if (event.key === "Escape") {
      event.preventDefault()
      setOpenMenuId(null)
      triggerRefs.current[section.id]?.focus()
    } else if (event.key === "ArrowDown") {
      event.preventDefault()
      if (items.length > 0) items[(currentIndex + 1) % items.length].focus()
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      if (items.length > 0) items[(currentIndex - 1 + items.length) % items.length].focus()
    } else if (event.key === "Home") {
      event.preventDefault()
      items[0]?.focus()
    } else if (event.key === "End") {
      event.preventDefault()
      items[items.length - 1]?.focus()
    } else if (event.key === "ArrowRight") {
      event.preventDefault()
      moveTriggerFocus(sectionIndex, 1)
    } else if (event.key === "ArrowLeft") {
      event.preventDefault()
      moveTriggerFocus(sectionIndex, -1)
    } else if (event.key === "Tab") {
      setOpenMenuId(null)
    }
  }

  return (
    <nav ref={navRef} className="top-pill-nav" aria-label="Primary">
      <div className="top-pill-track">
        {NAV_SECTIONS.map((section, index) => {
          const Icon = section.icon
          const isActiveGroup = activeSectionId === section.id
          const isOpen = openMenuId === section.id

          if (!section.items) {
            return (
              <button
                key={section.id}
                ref={(el) => {
                  triggerRefs.current[section.id] = el
                }}
                type="button"
                className={`top-pill-item ${isActiveGroup ? "is-active" : ""}`.trim()}
                aria-current={currentTab === section.tabId ? "page" : undefined}
                onClick={() => {
                  setOpenMenuId(null)
                  onSelectTab(section.tabId)
                }}
                onKeyDown={(e) => handleTriggerKeyDown(e, section, index)}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{section.label}</span>
              </button>
            )
          }

          return (
            <div key={section.id} className="top-pill-group">
              <button
                ref={(el) => {
                  triggerRefs.current[section.id] = el
                }}
                type="button"
                className={`top-pill-item ${isActiveGroup ? "is-active" : ""}`.trim()}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                aria-controls={`nav-menu-${section.id}`}
                onClick={() => {
                  if (isOpen) setOpenMenuId(null)
                  else openAndFocusMenuItem(section.id, "active")
                }}
                onKeyDown={(e) => handleTriggerKeyDown(e, section, index)}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{section.label}</span>
                <span className={`top-pill-caret ${isOpen ? "is-open" : ""}`.trim()} aria-hidden="true">
                  ▾
                </span>
              </button>

              {isOpen && (
                <div
                  id={`nav-menu-${section.id}`}
                  ref={(el) => {
                    menuRefs.current[section.id] = el
                  }}
                  role="menu"
                  aria-label={`${section.label} pages`}
                  className="top-pill-popover"
                  onKeyDown={(e) => handleMenuKeyDown(e, section, index)}
                >
                  {section.items.map((item) => {
                    const ItemIcon = item.icon
                    const isCurrent = currentTab === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        aria-current={isCurrent ? "page" : undefined}
                        className={`top-pill-menuitem ${isCurrent ? "is-current" : ""}`.trim()}
                        onClick={() => {
                          setOpenMenuId(null)
                          onSelectTab(item.id)
                          triggerRefs.current[section.id]?.focus()
                        }}
                      >
                        <span className="top-pill-menuitem__icon" aria-hidden="true">
                          <ItemIcon size={15} />
                        </span>
                        <span className="top-pill-menuitem__text">
                          <strong>{item.label}</strong>
                          <small>{item.desc}</small>
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </nav>
  )
}
