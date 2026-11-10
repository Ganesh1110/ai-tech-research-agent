import React, { useEffect, useRef, useState } from "react"
import { NAV_SECTIONS, getActiveSectionId } from "./navigation"

export function TopPillNav({ currentTab, onSelectTab }) {
  const [openDisclosureId, setOpenDisclosureId] = useState(null)
  const navRef = useRef(null)
  const triggerRefs = useRef({})
  const panelRefs = useRef({})
  const activeSectionId = getActiveSectionId(currentTab)

  useEffect(() => {
    if (!openDisclosureId) return undefined
    const handlePointerDown = (event) => {
      if (navRef.current && !navRef.current.contains(event.target)) {
        setOpenDisclosureId(null)
      }
    }
    const handleFocusIn = (event) => {
      if (navRef.current && !navRef.current.contains(event.target)) {
        setOpenDisclosureId(null)
      }
    }
    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("focusin", handleFocusIn)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("focusin", handleFocusIn)
    }
  }, [openDisclosureId])

  const openAndFocusLink = (sectionId, focusPosition = "active") => {
    setOpenDisclosureId(sectionId)
    requestAnimationFrame(() => {
      const panelEl = panelRefs.current[sectionId]
      if (!panelEl) return
      const links = Array.from(panelEl.querySelectorAll("a[href]"))
      if (links.length === 0) return
      let target = links[0]
      if (focusPosition === "last") {
        target = links[links.length - 1]
      } else if (focusPosition === "active") {
        const current = links.find((el) => el.getAttribute("aria-current") === "page")
        if (current) target = current
      }
      target.focus()
    })
  }

  const moveTriggerFocus = (currentIndex, delta) => {
    const nextIndex = (currentIndex + delta + NAV_SECTIONS.length) % NAV_SECTIONS.length
    const nextSection = NAV_SECTIONS[nextIndex]
    triggerRefs.current[nextSection.id]?.focus()
    if (openDisclosureId) {
      if (nextSection.items) {
        openAndFocusLink(nextSection.id, "first")
      } else {
        setOpenDisclosureId(null)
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
    } else if (section.items && event.key === "ArrowDown") {
      event.preventDefault()
      openAndFocusLink(section.id, "active")
    } else if (section.items && event.key === "ArrowUp") {
      event.preventDefault()
      openAndFocusLink(section.id, "last")
    } else if (event.key === "Escape" && openDisclosureId) {
      event.preventDefault()
      setOpenDisclosureId(null)
    }
  }

  const handlePanelKeyDown = (event, section, sectionIndex) => {
    const panelEl = panelRefs.current[section.id]
    const links = panelEl ? Array.from(panelEl.querySelectorAll("a[href]")) : []
    const currentIndex = links.indexOf(document.activeElement)

    if (event.key === "Escape") {
      event.preventDefault()
      setOpenDisclosureId(null)
      triggerRefs.current[section.id]?.focus()
    } else if (event.key === "ArrowDown") {
      event.preventDefault()
      if (links.length > 0) links[(currentIndex + 1) % links.length].focus()
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      if (links.length > 0) links[(currentIndex - 1 + links.length) % links.length].focus()
    } else if (event.key === "Home") {
      event.preventDefault()
      links[0]?.focus()
    } else if (event.key === "End") {
      event.preventDefault()
      links[links.length - 1]?.focus()
    } else if (event.key === "ArrowRight") {
      event.preventDefault()
      moveTriggerFocus(sectionIndex, 1)
    } else if (event.key === "ArrowLeft") {
      event.preventDefault()
      moveTriggerFocus(sectionIndex, -1)
    }
  }

  return (
    <nav ref={navRef} className="top-pill-nav" aria-label="Primary">
      <div className="top-pill-track">
        {NAV_SECTIONS.map((section, index) => {
          const Icon = section.icon
          const isActiveGroup = activeSectionId === section.id
          const isOpen = openDisclosureId === section.id

          if (!section.items) {
            const href = section.tabId === "overview" ? "/" : `/?tab=${section.tabId}`
            return (
              <a
                key={section.id}
                ref={(el) => {
                  triggerRefs.current[section.id] = el
                }}
                href={href}
                className={`top-pill-item ${isActiveGroup ? "is-active" : ""}`.trim()}
                aria-current={currentTab === section.tabId ? "page" : undefined}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                  event.preventDefault()
                  setOpenDisclosureId(null)
                  onSelectTab(section.tabId)
                }}
                onKeyDown={(e) => handleTriggerKeyDown(e, section, index)}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{section.label}</span>
              </a>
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
                aria-expanded={isOpen}
                aria-controls={`nav-panel-${section.id}`}
                onClick={() => {
                  if (isOpen) setOpenDisclosureId(null)
                  else setOpenDisclosureId(section.id)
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
                  id={`nav-panel-${section.id}`}
                  ref={(el) => {
                    panelRefs.current[section.id] = el
                  }}
                  className="top-pill-popover"
                  onKeyDown={(e) => handlePanelKeyDown(e, section, index)}
                >
                  <ul className="top-pill-list" aria-label={`${section.label} pages`}>
                    {section.items.map((item) => {
                      const ItemIcon = item.icon
                      const isCurrent = currentTab === item.id
                      return (
                        <li key={item.id}>
                          <a
                            href={`/?tab=${item.id}`}
                            aria-current={isCurrent ? "page" : undefined}
                            className={`top-pill-menuitem ${isCurrent ? "is-current" : ""}`.trim()}
                            onClick={(event) => {
                              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                              event.preventDefault()
                              setOpenDisclosureId(null)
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
                          </a>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </nav>
  )
}
