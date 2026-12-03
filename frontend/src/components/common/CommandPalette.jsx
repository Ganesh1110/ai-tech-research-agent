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
  FileTextIcon,
  PlusIcon,
  CalendarIcon,
  ShieldCheckIcon,
  TerminalIcon,
} from "../common/Icons"
import { PUBLIC_MODE, VAULT_NAV_SECTIONS } from "../layout/navigation"
import { kbDocuments } from "../../services/api"

export function CommandPalette({
  isOpen,
  onClose,
  onNavigate,
  onToggleScheduler,
  isSchedulerRunning,
}) {
  const [query, setQuery] = useState("")
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [vaultDocs, setVaultDocs] = useState([])
  const [loadingDocs, setLoadingDocs] = useState(false)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  // Focus input and pre-fetch Vault documents when opened
  useEffect(() => {
    if (isOpen) {
      setQuery("")
      setSelectedIndex(0)
      setTimeout(() => inputRef.current?.focus(), 50)

      if (!PUBLIC_MODE) {
        setLoadingDocs(true)
        kbDocuments(100)
          .then((res) => {
            if (Array.isArray(res)) {
              setVaultDocs(res)
            } else if (res && Array.isArray(res.documents)) {
              setVaultDocs(res.documents)
            }
          })
          .catch(() => {})
          .finally(() => setLoadingDocs(false))
      }
    }
  }, [isOpen])

  // Build command and document items
  const allCommands = useMemo(() => {
    const actionItems = PUBLIC_MODE ? [] : [
      {
        id: "act_new_note",
        category: "VAULT ACTIONS",
        title: "Create New Markdown Note",
        subtitle: "Initialize a new document in the Knowledge Vault",
        icon: PlusIcon,
        action: () => {
          window.dispatchEvent(
            new CustomEvent("ag-open-vault-doc", {
              detail: { isNew: true, folder: "Research" },
            })
          )
          onNavigate("knowledge_vault")
        },
      },
      {
        id: "act_daily_note",
        category: "VAULT ACTIONS",
        title: "Open Today's Daily Note",
        subtitle: "Capture daily focus, learnings, and [[WikiLinks]]",
        icon: CalendarIcon,
        action: () => {
          window.dispatchEvent(
            new CustomEvent("ag-open-vault-doc", {
              detail: { openDailyNote: true },
            })
          )
          onNavigate("knowledge_vault")
        },
      },
      {
        id: "act_open_graph",
        category: "GRAPH",
        title: "Explore Knowledge Graph",
        subtitle: "Interactive network visualization of concepts & connections",
        icon: GraphIcon,
        action: () => onNavigate("graph"),
      },
      {
        id: "act_deep_agent",
        category: "AGENT OS",
        title: "Start Deep Agent Research",
        subtitle: "Launch autonomous multi-step investigation",
        icon: SparklesIcon,
        action: () => onNavigate("brainstorming"),
      },
      {
        id: "act_agent_approvals",
        category: "AGENT OS",
        title: "Review Agent Governance Approvals",
        subtitle: "Inspect tool calls requiring human approval & safety audit",
        icon: ShieldCheckIcon,
        action: () => onNavigate("brainstorming"),
      },
      {
        id: "act_agent_history",
        category: "AGENT OS",
        title: "Browse Agent Execution History",
        subtitle: "Search past multi-step autonomous runs & telemetry",
        icon: TerminalIcon,
        action: () => onNavigate("brainstorming"),
      },
      {
        id: "act_validate_idea",
        category: "FOUNDER OS",
        title: "Create & Validate Startup Idea",
        subtitle: "Add new concept to Idea Vault with scoring",
        icon: LightbulbIcon,
        action: () => onNavigate("idea_vault"),
      },
      {
        id: "act_toggle_scheduler",
        category: "SYSTEM",
        title: isSchedulerRunning
          ? "Pause Autonomous Discovery Engine"
          : "Resume Autonomous Discovery Engine",
        subtitle: isSchedulerRunning
          ? "Stop background 5-minute discovery loop"
          : "Start background 5-minute discovery loop",
        icon: isSchedulerRunning ? SquareIcon : PlayIcon,
        action: () => onToggleScheduler(),
      },
    ]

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

    const docItems = vaultDocs.map((doc) => {
      const folder = doc.category || "Research"
      const tagsStr = Array.isArray(doc.tags) && doc.tags.length ? ` · ${doc.tags.slice(0, 3).join(", ")}` : ""
      const snippet = doc.content ? ` · ${doc.content.slice(0, 60).replace(/[#*`\n]/g, " ").trim()}` : ""
      return {
        id: `doc_${doc.id}`,
        category: "KNOWLEDGE VAULT",
        title: doc.title,
        subtitle: `[${folder}]${tagsStr}${snippet}`,
        icon: FileTextIcon,
        action: () => {
          window.dispatchEvent(
            new CustomEvent("ag-open-vault-doc", {
              detail: { docId: doc.id, title: doc.title },
            })
          )
          onNavigate("knowledge_vault")
        },
      }
    })

    return [...actionItems, ...docItems, ...navItems]
  }, [isSchedulerRunning, onNavigate, onToggleScheduler, vaultDocs])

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
            placeholder="Search notes, commands, agents, or graph... (↑↓ to navigate, ↵ to select)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <kbd className="obsidian-kbd">ESC</kbd>
        </div>

        <div className="obsidian-palette__list" ref={listRef}>
          {filteredCommands.length === 0 ? (
            <div className="obsidian-palette__empty">
              {loadingDocs ? "Searching knowledge vault..." : "No matching commands or notes found."}
            </div>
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
