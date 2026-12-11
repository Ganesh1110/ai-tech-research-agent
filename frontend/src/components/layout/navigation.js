import {
  HomeIcon,
  SearchIcon,
  FlameIcon,
  CubeIcon,
  PuzzleIcon,
  ChatIcon,
  CheckReportIcon,
  GraphIcon,
  MetricsIcon,
  SettingsIcon,
  RocketIcon,
  TrophyIcon,
  BlueprintIcon,
  LightbulbIcon,
  RadarIcon,
  FolderIcon,
  BookOpenIcon,
  BookmarkIcon,
  TerminalIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "../common/Icons"

export const PUBLIC_MODE = false

const ALL_VAULT_NAV_SECTIONS = [
  {
    id: "workspace",
    label: "WORKSPACE",
    items: [
      { id: "overview", label: "Home", tabId: "overview", desc: "Intelligence briefing & active focus", icon: HomeIcon },
      { id: "knowledge_vault", label: "Knowledge Vault", tabId: "knowledge_vault", desc: "Connected markdown documents & vault", icon: FolderIcon, badge: "KB" },
      { id: "graph", label: "Graph Explorer", tabId: "graph", desc: "Interactive 2D knowledge network", icon: GraphIcon },
    ],
  },
  {
    id: "agents",
    label: "AI AGENTS",
    items: [
      { id: "brainstorming", label: "Agent Command Center", tabId: "brainstorming", desc: "Autonomous Deep Agent & live research", icon: TerminalIcon, badge: "Deep" },
      { id: "feasibility", label: "Technical Feasibility", tabId: "feasibility", desc: "Specialist agent architecture check", icon: CheckReportIcon },
    ],
  },
  {
    id: "research",
    label: "RESEARCH",
    items: [
      { id: "discoveries", label: "Discoveries", tabId: "discoveries", desc: "Scored intelligence signals", icon: SearchIcon },
      { id: "problem_radar", label: "Problem Radar", tabId: "problem_radar", desc: "Developer pain points & market gaps", icon: RadarIcon },
      { id: "trending", label: "Tech & Frameworks", tabId: "trending", desc: "GitHub momentum & open source", icon: FlameIcon },
      { id: "models", label: "AI Models", tabId: "models", desc: "Foundation models & architectures", icon: CubeIcon },
      { id: "skills", label: "Skills & MCP", tabId: "skills", desc: "Model Context Protocol & capabilities", icon: PuzzleIcon },
    ],
  },
  {
    id: "founder",
    label: "FOUNDER OS",
    items: [
      { id: "idea_vault", label: "Idea Vault", tabId: "idea_vault", desc: "Validate & score startup concepts", icon: LightbulbIcon },
      { id: "startup_studio", label: "Startup Studio", tabId: "startup_studio", desc: "Opportunities & weekly briefings", icon: RocketIcon },
      { id: "product_lab", label: "Product Lab", tabId: "product_lab", desc: "Blueprints & MVP sprints", icon: BlueprintIcon },
    ],
  },
  {
    id: "development",
    label: "PERSONAL DEVELOPMENT",
    items: [
      { id: "growth_center", label: "Growth Center", tabId: "growth_center", desc: "Founder skill matrix & roadmap", icon: TrophyIcon },
      { id: "metrics", label: "Activity & Analytics", tabId: "metrics", desc: "Cycles, worker status & telemetry", icon: MetricsIcon },
    ],
  },
  {
    id: "system",
    label: "SYSTEM",
    items: [
      { id: "settings", label: "Settings", tabId: "settings", desc: "AI runtime & autonomous engine config", icon: SettingsIcon },
    ],
  },
]

export const VAULT_NAV_SECTIONS = PUBLIC_MODE
  ? ALL_VAULT_NAV_SECTIONS.filter((section) => section.id === "research")
  : ALL_VAULT_NAV_SECTIONS

// Backward compatibility with previous NAV_SECTIONS format
export const NAV_SECTIONS = VAULT_NAV_SECTIONS.map((section) => ({
  id: section.id,
  label: section.label,
  tabId: section.items[0]?.tabId || "overview",
  icon: section.items[0]?.icon || HomeIcon,
  items: section.items.map((item) => ({
    id: item.tabId,
    label: item.label,
    desc: item.desc,
    icon: item.icon,
  })),
}))

export const ALL_NAV_ITEMS = VAULT_NAV_SECTIONS.flatMap((s) => s.items)

export function getActiveSectionId(currentTab) {
  for (const section of VAULT_NAV_SECTIONS) {
    if (section.items.some((item) => item.tabId === currentTab)) return section.id
  }
  return "workspace"
}

export function getSectionKicker(currentTab, detail = "") {
  for (const section of VAULT_NAV_SECTIONS) {
    const item = section.items.find((entry) => entry.tabId === currentTab)
    if (item) {
      return `${section.label} / ${detail || item.label}`
    }
  }
  return detail || "WORKSPACE"
}

export function getTabMeta(tabId) {
  for (const section of VAULT_NAV_SECTIONS) {
    const item = section.items.find((i) => i.tabId === tabId)
    if (item) {
      return { ...item, sectionLabel: section.label }
    }
  }
  return {
    id: tabId,
    tabId,
    label: tabId.charAt(0).toUpperCase() + tabId.slice(1).replace("_", " "),
    desc: "Active document",
    icon: BookOpenIcon,
    sectionLabel: "WORKSPACE",
  }
}
