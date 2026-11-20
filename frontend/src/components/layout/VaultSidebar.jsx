import React, { useState, useMemo } from "react"
import {
  BrainIcon,
  SearchIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  XIcon,
  SidebarIcon,
  SparklesIcon,
  FolderIcon,
} from "../common/Icons"
import { VAULT_NAV_SECTIONS } from "./navigation"

export function VaultSidebar({
  currentTab,
  onSelectTab,
  collapsed = false,
  onToggleCollapse,
  vaultStats = null,
  healthData = null,
}) {
  const [filterQuery, setFilterQuery] = useState("")
  const [collapsedSections, setCollapsedSections] = useState({})

  const toggleSection = (sectionId) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [sectionId]: !prev[sectionId],
    }))
  }

  const filteredSections = useMemo(() => {
    if (!filterQuery.trim()) return VAULT_NAV_SECTIONS
    const q = filterQuery.toLowerCase()
    return VAULT_NAV_SECTIONS.map((section) => {
      const matchingItems = section.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          (item.desc && item.desc.toLowerCase().includes(q))
      )
      return {
        ...section,
        items: matchingItems,
      }
    }).filter((section) => section.items.length > 0)
  }, [filterQuery])

  if (collapsed) {
    return (
      <aside className="obsidian-sidebar obsidian-sidebar--collapsed" aria-label="Collapsed vault navigation">
        <div className="obsidian-sidebar__collapsed-strip">
          <button
            type="button"
            className="obsidian-icon-btn"
            onClick={onToggleCollapse}
            title="Expand sidebar (⌘\)"
            aria-label="Expand sidebar"
          >
            <SidebarIcon size={18} />
          </button>
          <div className="obsidian-sidebar__collapsed-divider" />
          {VAULT_NAV_SECTIONS.flatMap((s) => s.items).slice(0, 8).map((item) => {
            const Icon = item.icon
            const isActive = currentTab === item.tabId
            return (
              <button
                key={item.id}
                type="button"
                className={`obsidian-sidebar__collapsed-item ${isActive ? "is-active" : ""}`}
                onClick={() => onSelectTab(item.tabId)}
                title={item.label}
              >
                <Icon size={18} />
              </button>
            )
          })}
        </div>
      </aside>
    )
  }

  return (
    <aside className="obsidian-sidebar" aria-label="Vault navigation">
      {/* Vault Brand / Switcher */}
      <div className="obsidian-sidebar__header">
        <div className="obsidian-sidebar__vault-info">
          <div className="obsidian-sidebar__vault-icon">
            <BrainIcon size={20} color="var(--obsidian-accent, #A78BFA)" />
          </div>
          <div className="obsidian-sidebar__vault-meta">
            <span className="obsidian-sidebar__vault-name">AGENT OS</span>
            <span className="obsidian-sidebar__vault-tag">VAULT // ACTIVE</span>
          </div>
        </div>
        <button
          type="button"
          className="obsidian-icon-btn"
          onClick={onToggleCollapse}
          title="Collapse sidebar (⌘\)"
          aria-label="Collapse sidebar"
        >
          <SidebarIcon size={16} />
        </button>
      </div>

      {/* Vault Search Filter */}
      <div className="obsidian-sidebar__filter">
        <div className="obsidian-sidebar__filter-input-wrap">
          <SearchIcon size={13} color="var(--obsidian-text-faint, #727681)" />
          <input
            type="text"
            className="obsidian-sidebar__filter-input"
            placeholder="Filter vault..."
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
          />
          {filterQuery && (
            <button
              type="button"
              className="obsidian-sidebar__filter-clear"
              onClick={() => setFilterQuery("")}
            >
              <XIcon size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tree */}
      <nav className="obsidian-sidebar__nav">
        {filteredSections.map((section) => {
          const isCollapsed = Boolean(collapsedSections[section.id])
          return (
            <div key={section.id} className="obsidian-nav-group">
              <button
                type="button"
                className="obsidian-nav-group__header"
                onClick={() => toggleSection(section.id)}
                aria-expanded={!isCollapsed}
              >
                <span className="obsidian-nav-group__chevron">
                  {isCollapsed ? <ChevronRightIcon size={12} /> : <ChevronDownIcon size={12} />}
                </span>
                <span className="obsidian-nav-group__title">{section.label}</span>
                <span className="obsidian-nav-group__count">{section.items.length}</span>
              </button>

              {!isCollapsed && (
                <div className="obsidian-nav-group__items">
                  {section.items.map((item) => {
                    const Icon = item.icon
                    const isActive = currentTab === item.tabId
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`obsidian-nav-item ${isActive ? "is-active" : ""}`}
                        onClick={() => onSelectTab(item.tabId)}
                        title={item.desc}
                      >
                        <span className="obsidian-nav-item__icon">
                          <Icon size={15} />
                        </span>
                        <span className="obsidian-nav-item__label">{item.label}</span>
                        {item.badge && (
                          <span className="obsidian-nav-item__badge">{item.badge}</span>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </nav>

      {/* Footer Vault Stats */}
      <div className="obsidian-sidebar__footer">
        <div className="obsidian-sidebar__stat-row">
          <span className="obsidian-sidebar__stat-label">DOCS IN VAULT</span>
          <span className="obsidian-sidebar__stat-value">
            {vaultStats?.total_documents ?? vaultStats?.total_items ?? "—"}
          </span>
        </div>
        <div className="obsidian-sidebar__stat-row">
          <span className="obsidian-sidebar__stat-label">RUNTIME</span>
          <span className="obsidian-sidebar__stat-value">
            {healthData?.llm_provider === "local" ? "Ollama Local" : "Infospica Cloud"}
          </span>
        </div>
      </div>
    </aside>
  )
}
