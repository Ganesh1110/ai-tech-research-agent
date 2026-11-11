import {
  HomeIcon,
  SearchIcon,
  FlameIcon,
  CubeIcon,
  PaperIcon,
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
} from "../common/Icons"

export const NAV_SECTIONS = [
  {
    id: "overview",
    label: "Overview",
    tabId: "overview",
    icon: HomeIcon,
    items: null,
  },
  {
    id: "discover",
    label: "Discover",
    icon: SearchIcon,
    items: [
      { id: "discoveries", label: "Discoveries", desc: "Scored tech signals", icon: SearchIcon },
      { id: "problem_radar", label: "Problem radar", mobileLabel: "Radar", desc: "Real-world pain points", icon: RadarIcon },
      { id: "trending", label: "Tech & frameworks", desc: "Ecosystem momentum", icon: FlameIcon },
      { id: "graph", label: "Knowledge graph", desc: "Connected entities & KB", icon: GraphIcon },
    ],
  },
  {
    id: "think",
    label: "Think",
    icon: ChatIcon,
    items: [
      { id: "brainstorming", label: "Brainstorm", desc: "Agent & specialist lab", icon: ChatIcon },
      { id: "feasibility", label: "Feasibility", desc: "Technical viability check", icon: CheckReportIcon },
      { id: "idea_vault", label: "Idea vault", desc: "Validate & promote ideas", icon: LightbulbIcon },
    ],
  },
  {
    id: "build",
    label: "Build",
    icon: RocketIcon,
    items: [
      { id: "startup_studio", label: "Startup studio", desc: "Opportunities & briefings", icon: RocketIcon },
      { id: "product_lab", label: "Product lab", desc: "Blueprints & MVP sprints", icon: BlueprintIcon },
    ],
  },
  {
    id: "learn",
    label: "Learn",
    icon: PaperIcon,
    items: [
      { id: "papers", label: "Research papers", desc: "arXiv & academic index", icon: PaperIcon },
      { id: "models", label: "Models & datasets", desc: "Open weights & benchmarks", icon: CubeIcon },
      { id: "metrics", label: "Activity", desc: "Cycles & worker telemetry", icon: MetricsIcon },
    ],
  },
  {
    id: "grow",
    label: "Grow",
    icon: TrophyIcon,
    items: [
      { id: "growth_center", label: "Growth center", desc: "Founder profile & skills", icon: TrophyIcon },
      { id: "skills", label: "Skills & MCP", desc: "Agent capabilities & tools", icon: PuzzleIcon },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    tabId: "settings",
    icon: SettingsIcon,
    items: null,
  },
]

export const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap((section) =>
  section.items ? section.items : [{ id: section.tabId, label: section.label, icon: section.icon }]
)

export function getActiveSectionId(currentTab) {
  for (const section of NAV_SECTIONS) {
    if (section.tabId === currentTab) return section.id
    if (section.items?.some((item) => item.id === currentTab)) return section.id
  }
  return "overview"
}

export function getSectionKicker(currentTab, detail = "") {
  for (const section of NAV_SECTIONS) {
    if (section.tabId === currentTab) {
      return detail ? `${section.label} / ${detail}` : section.label
    }
    const item = section.items?.find((entry) => entry.id === currentTab)
    if (item) {
      return `${section.label} / ${detail || item.label}`
    }
  }
  return detail || "Workspace"
}
