import React, { useState, useEffect, useRef, useMemo } from "react"
import {
  SearchIcon,
  CommandIcon,
  SparklesIcon,
  GraphIcon,
  RocketIcon,
  LightbulbIcon,
  SettingsIcon,
  PlayIcon,
  SquareIcon,
  BrainIcon,
  TrophyIcon,
  RadarIcon,
  CubeIcon,
  FlameIcon,
  PuzzleIcon,
  CheckReportIcon,
} from "../common/Icons"
import { VAULT_NAV_SECTIONS } from "../layout/navigation"

export function CommandPalette({
  isOpen,
  onClose,
  onNavigate,
  onToggleScheduler,
  isSchedulerRunning,
}) {
  const [query, setQuery] = useState("")
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery("")
      setSelectedIndex(0)
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [isOpen])

  // Build command items
  const allCommands = useMemo(() => {
    const navItems = VAULT_NAV_SECTIONS.flatMap((sec) =>
      sec.items.map((it) => ({
        id: `nav_${it.tabId}`,
        category: sec.label,
        title: it.label,
        subtitle: it.desc,
        icon: it.icon,
        action: () => onNavigate(it.tabId),
      }))
    )

    const actionItems = [
      {
        id: "act_deep_agent",
        category: "ACTIONS",
        title: "Start Deep Agent Research",
        subtitle: "Launch autonomous multi-step investigation",
        icon: SparklesIcon,
        action: () => onNavigate("brainstorming"),
      },
      {
        id: "act_toggle_scheduler",
        category: "ACTIONS",
        title: isSchedulerRunning ? "Pause Autonomous Discovery Engine" : "Resume Autonomous Discovery Engine",
        subtitle: isSchedulerRunning ? "Stop background 5-minute discovery loop" : "Start background 5-minute discovery loop",
        icon: isSchedulerRunning ? SquareIcon : PlayIcon,
        action: () => onToggleScheduler(),
      },
      {
        id: "act_validate_idea",
        category: "ACTIONS",
        title: "Create & Validate Startup Idea",
        subtitle: "Add new concept to Idea Vault",
        icon: LightbulbIcon,
        action: () => onNavigate("idea_vault"),
      },
      {
        id: "act_open_graph",
        category: "ACTIONS",
        title: "Explore Knowledge Graph",
        subtitle: "Inspect node connections and traversable edges",
        icon: GraphIcon,
        action: () => onNavigate("graph"),
      },
    ]

    return [...actionItems, ...navItems]
  }, [isSchedulerRunning, onNavigate, onToggleScheduler])

  const filteredCommands = useMemo(() => {
    if (!query.trim()) return allCommands
    const q = query.toLowerCase()
    return allCommands.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.subtitle && c.subtitle.toLowerCase().includes(q)) ||
        c.category.toLowerCase().includes(q)
    )
  }, [allCommands, query])

  // Reset selected index if out of bounds
  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  // Keyboard navigation
  const handleKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredCommands.length))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setSelectedIndex((prev) => (prev - 1 + filteredCommands.length) % Math.max(1, filteredCommands.length))
    } else if (e.key === "Enter") {
      e.preventDefault()
      if (filteredCommands[selectedIndex]) {
        filteredCommands[selectedIndex].action()
        onClose()
      }
    } else if (e.key === "Escape") {
      e.preventDefault()
      onClose()
    }
  }

  // Scroll selected item into view
  useEffect(() => {
    if (!listRef.current) return
    const activeEl = listRef.current.querySelector(".obsidian-palette__item.is-selected")
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: "smooth", block: "nearest" })
    }
  }, [selectedIndex])

  if (!isOpen) return null

  return (
    <div className="obsidian-palette-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="obsidian-palette" onClick={(e) => e.stopPropagation()}>
        <div className="obsidian-palette__input-wrap">
          <SearchIcon size={18} color="var(--obsidian-accent, #A78BFA)" />
          <input
            ref={inputRef}
            type="text"
            className="obsidian-palette__input"
            placeholder="Type a command or search workspace... (↑↓ to navigate, ↵ to select)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <kbd className="obsidian-kbd">ESC</kbd>
        </div>

        <div className="obsidian-palette__list" ref={listRef}>
          {filteredCommands.length === 0 ? (
            <div className="obsidian-palette__empty">No matching commands or notes found.</div>
          ) : (
            filteredCommands.map((cmd, idx) => {
              const Icon = cmd.icon
              const isSelected = idx === selectedIndex
              return (
                <div
                  key={cmd.id}
                  className={`obsidian-palette__item ${isSelected ? "is-selected" : ""}`}
                  onClick={() => {
                    cmd.action()
                    onClose()
                  }}
                  onMouseEnter={() => setSelectedIndex(idx)}
                >
                  <span className="obsidian-palette__item-icon">
                    <Icon size={16} />
                  </span>
                  <div className="obsidian-palette__item-text">
                    <span className="obsidian-palette__item-title">{cmd.title}</span>
                    {cmd.subtitle && (
                      <span className="obsidian-palette__item-sub">{cmd.subtitle}</span>
                    )}
                  </div>
                  <span className="obsidian-palette__item-badge">{cmd.category}</span>
                </div>
              )
            })
          )}
        </div>

        <div className="obsidian-palette__footer">
          <span>Navigation: <kbd>↑</kbd> <kbd>↓</kbd></span>
          <span>Select: <kbd>↵</kbd></span>
          <span>Close: <kbd>ESC</kbd></span>
        </div>
      </div>
    </div>
  )
}
