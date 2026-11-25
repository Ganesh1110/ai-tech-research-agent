export const CATEGORY_LABELS = {
  github: "GitHub",
  ai_models: "AI Models",
  mcp_skills: "MCP & Skills",
  developer_tools: "Developer Tools",
  ai_llm: "AI / LLM",
  agentic_ai: "Agentic AI",
  ai_llm_apps: "AI & LLM Applications",
  agentic_ai_systems: "Agentic AI & Multi-Agent",
  deep_agents: "Deep Agents",
  mcp_ecosystem: "MCP Ecosystem",
  ai_automation: "AI Automation",
  local_llm_inference: "Local LLM Inference",
  rag_knowledge_graphs: "RAG & Knowledge Graphs",
  ai_coding_devtools: "AI Coding & DevTools",
  ai_memory_orchestration: "AI Memory & Planning",
  voice_ai: "Voice AI",
  computer_use_browser: "Computer Use & Browser",
  mobile_react_native: "React Native & Mobile",
  react_native: "React Native & Mobile",
  innovative_apps: "Innovative Apps",
  emerging_experimental: "Emerging & Experimental",
  web_application_tools: "Web Applications & SaaS",
  ui_ux_tools: "UI / UX & Design Systems",
  frameworks_runtimes: "Frameworks (JS, TS, PHP)",
  qa_testing_tools: "QA & Testing Tools",
  applications: "Websites & Apps",
  ethical_hacking: "Ethical Hacking",
  open_source: "Open Source",
  trending_open_source: "Trending Open Source",
};

export const CATEGORY_CONSOLIDATION_MAP = {
  emerging_experimental: "open_source",
  deep_agents: "agentic_ai_systems",
  ai_memory_orchestration: "agentic_ai_systems",
  rag_knowledge_graphs: "ai_llm_apps",
  ai_coding_devtools: "developer_tools",
  computer_use_browser: "ai_automation",
  mobile_react_native: "react_native",
  voice_ai: "ai_llm_apps",
};

export function normalizeCategory(raw) {
  if (!raw) return "ai_llm_apps";
  const key = String(raw).trim().toLowerCase();
  return CATEGORY_CONSOLIDATION_MAP[key] || key;
}

export function formatCategoryLabel(raw) {
  if (!raw) return "General";
  const key = String(raw).trim().toLowerCase();
  if (CATEGORY_LABELS[key]) return CATEGORY_LABELS[key];
  return String(raw)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getTechnologyTags(item) {
  if (!item) return [];
  const tags = [];
  const text = `${item.title || ""} ${item.description || ""} ${(item.topics || []).join(" ")} ${item.language || ""} ${item.category || ""}`.toLowerCase();

  if (
    text.includes("react-native") ||
    text.includes("react native") ||
    text.includes("expo") ||
    text.includes("mobile_react_native") ||
    text.includes("react_native")
  ) {
    tags.push({ label: "React Native", techKey: "react_native", tone: "cyan" });
  }
  if (
    text.includes("qa") ||
    text.includes("playwright") ||
    text.includes("cypress") ||
    text.includes("selenium") ||
    text.includes("vitest") ||
    text.includes("jest") ||
    text.includes("pytest") ||
    text.includes("testing") ||
    text.includes("bruno") ||
    text.includes("e2e") ||
    text.includes("moli") ||
    text.includes("qa_testing")
  ) {
    tags.push({ label: "QA & Testing", techKey: "qa_testing", tone: "success" });
  }
  if (
    text.includes("php") ||
    text.includes("laravel") ||
    text.includes("symfony") ||
    String(item.language).toLowerCase() === "php"
  ) {
    tags.push({ label: "PHP", techKey: "php", tone: "indigo" });
  }
  if (
    text.includes("typescript") ||
    text.includes(".ts") ||
    text.includes("tsx") ||
    String(item.language).toLowerCase() === "typescript"
  ) {
    tags.push({ label: "TypeScript", techKey: "typescript", tone: "cyan" });
  }
  if (
    text.includes("javascript") ||
    text.includes(".js") ||
    text.includes("jsx") ||
    String(item.language).toLowerCase() === "javascript"
  ) {
    tags.push({ label: "JavaScript", techKey: "javascript", tone: "warning" });
  }
  if (
    text.includes("python") ||
    String(item.language).toLowerCase() === "python" ||
    text.includes("fastapi") ||
    text.includes("django")
  ) {
    tags.push({ label: "Python", techKey: "python", tone: "magenta" });
  }
  if (
    text.includes("ui") ||
    text.includes("tailwind") ||
    text.includes("shadcn") ||
    text.includes("design system") ||
    text.includes("css") ||
    text.includes("ui_ux")
  ) {
    tags.push({ label: "UI / UX", techKey: "ui_ux", tone: "magenta" });
  }
  if (
    text.includes("mcp") ||
    text.includes("model-context-protocol") ||
    text.includes("mcp_server")
  ) {
    tags.push({ label: "MCP", techKey: "mcp", tone: "warning" });
  }
  if (
    text.includes("agent") ||
    text.includes("crewai") ||
    text.includes("autogen") ||
    text.includes("langgraph")
  ) {
    tags.push({ label: "AI Agent", techKey: "ai_agents", tone: "violet" });
  }

  const seen = new Set();
  return tags.filter((t) => {
    if (seen.has(t.label)) return false;
    seen.add(t.label);
    return true;
  }).slice(0, 3);
}
