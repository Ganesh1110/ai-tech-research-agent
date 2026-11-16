import React, { useState, useEffect } from "react"
import {
  TrophyIcon,
  SparklesIcon,
  BoltIcon,
  ClockIcon,
  CheckCircleIcon,
  CopyIcon,
  LightbulbIcon,
  RefreshIcon,
  PlayIcon,
} from "../common/Icons"
import {
  getModelArenaPresets,
  compareModelsArena,
  createIdea,
} from "../../services/api"
import {
  Button,
  Card,
  Pill,
  Skeleton,
  useToast,
} from "../common/ui"

const AVAILABLE_MODELS = [
  { id: "llama3.1:8b", name: "Meta LLaMA 3.1 8B", type: "Local Ollama", defaultSpeed: "48.5 tok/s" },
  { id: "deepseek-r1:8b", name: "DeepSeek R1 8B (Reasoning)", type: "Local Ollama", defaultSpeed: "36.2 tok/s" },
  { id: "qwen2.5-coder:7b", name: "Qwen 2.5 Coder 7B", type: "Local Ollama", defaultSpeed: "52.1 tok/s" },
  { id: "mistral:7b", name: "Mistral 7B Instruct", type: "Local Ollama", defaultSpeed: "45.0 tok/s" },
  { id: "hosted-gemma-4", name: "Infospica Cloud (gemma-4)", type: "Hosted Cloud", defaultSpeed: "65.0 tok/s" },
]

export function ModelArena({ defaultPrompt = "" }) {
  const toast = useToast()
  const [modelA, setModelA] = useState("llama3.1:8b")
  const [modelB, setModelB] = useState("deepseek-r1:8b")
  const [prompt, setPrompt] = useState(defaultPrompt || "")
  const [presets, setPresets] = useState([])
  const [isLoadingPresets, setIsLoadingPresets] = useState(false)
  const [isComparing, setIsComparing] = useState(false)
  const [comparisonResult, setComparisonResult] = useState(null)
  const [winnerVote, setWinnerVote] = useState(null)
  const [copiedSide, setCopiedSide] = useState(null)
  const [savingIdea, setSavingIdea] = useState(null)

  useEffect(() => {
    async function loadPresets() {
      setIsLoadingPresets(true)
      try {
        const res = await getModelArenaPresets()
        setPresets(res.presets || [])
      } catch (err) {
        console.debug("Failed to load arena presets:", err)
      } finally {
        setIsLoadingPresets(false)
      }
    }
    loadPresets()
  }, [])

  useEffect(() => {
    if (defaultPrompt && !prompt) {
      setPrompt(defaultPrompt)
    }
  }, [defaultPrompt, prompt])

  const handleRunComparison = async () => {
    if (!prompt.trim()) {
      toast.error("Please enter a research question or architectural prompt.", {
        title: "Prompt Required",
      })
      return
    }

    setIsComparing(true)
    setWinnerVote(null)
    try {
      const res = await compareModelsArena({
        prompt: prompt.trim(),
        model_a: modelA,
        model_b: modelB,
      })
      setComparisonResult(res)
      toast.success("Comparison completed successfully across both models!", {
        title: "Arena Benchmark Finished",
      })
    } catch (err) {
      toast.error(err.message || "Failed to execute side-by-side comparison", {
        title: "Arena Execution Error",
      })
    } finally {
      setIsComparing(false)
    }
  }

  const handleCopy = (side, text) => {
    navigator.clipboard.writeText(text)
    setCopiedSide(side)
    setTimeout(() => setCopiedSide(null), 2000)
    toast.success("Model response copied to clipboard.")
  }

  const handlePromoteToIdea = async (side, modelName, content) => {
    setSavingIdea(side)
    try {
      const title = `Architectural Spec: ${prompt.slice(0, 50)}...`
      await createIdea({
        title,
        problem_statement: prompt,
        proposed_solution: content.slice(0, 500),
        validation_status: "validated",
        feasibility_score: 85,
        impact_score: 90,
      })
      toast.success(`Promoted ${modelName} analysis to Idea Vault!`, {
        title: "Idea Created",
      })
    } catch (err) {
      toast.error(err.message || "Failed to create idea from response", {
        title: "Promotion Failed",
      })
    } finally {
      setSavingIdea(null)
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", padding: "1.25rem", height: "100%", overflowY: "auto" }}>
      {/* Header Banner */}
      <Card variant="glass" style={{ padding: "1rem 1.25rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
              <TrophyIcon size={18} color="var(--amber)" />
              <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 700 }}>Side-by-Side Model Arena</h2>
              <Pill tone="amber">Odysseus Benchmark</Pill>
            </div>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-muted)", maxWidth: "700px" }}>
              Dispatch prompts concurrently to two different LLMs to evaluate architectural reasoning depth, token throughput (tok/s), latency, and response precision side-by-side.
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Button
              variant="primary"
              size="sm"
              loading={isComparing}
              onClick={handleRunComparison}
            >
              <PlayIcon size={13} />
              <span>{isComparing ? "Benchmarking..." : "⚔️ Run Arena Benchmark"}</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Model Selection & Prompt Bar */}
      <Card variant="glass" style={{ padding: "1.25rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
          <div>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, textTransform: "uppercase", color: "var(--cyan)", marginBottom: "0.35rem" }}>
              🔵 Model A (Left Contender)
            </label>
            <select
              className="ui-input"
              value={modelA}
              onChange={(e) => setModelA(e.target.value)}
              style={{ width: "100%", fontSize: "0.85rem" }}
            >
              {AVAILABLE_MODELS.map((m) => (
                <option key={`a-${m.id}`} value={m.id}>
                  {m.name} ({m.type} · {m.defaultSpeed})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, textTransform: "uppercase", color: "var(--violet-soft)", marginBottom: "0.35rem" }}>
              🟣 Model B (Right Contender)
            </label>
            <select
              className="ui-input"
              value={modelB}
              onChange={(e) => setModelB(e.target.value)}
              style={{ width: "100%", fontSize: "0.85rem" }}
            >
              {AVAILABLE_MODELS.map((m) => (
                <option key={`b-${m.id}`} value={m.id}>
                  {m.name} ({m.type} · {m.defaultSpeed})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Preset Prompt Pills */}
        {presets.length > 0 && (
          <div style={{ marginBottom: "0.75rem" }}>
            <span style={{ fontSize: "0.75rem", color: "var(--text-subtle)", fontWeight: 600, marginRight: "0.5rem" }}>
              Benchmark Presets:
            </span>
            <div style={{ display: "inline-flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.25rem" }}>
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPrompt(p.prompt)}
                  style={{
                    background: "rgba(255, 255, 255, 0.05)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "9999px",
                    padding: "0.2rem 0.65rem",
                    fontSize: "0.75rem",
                    color: "var(--text-muted)",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.color = "var(--text-primary)"
                    e.currentTarget.style.borderColor = "var(--border-strong)"
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.color = "var(--text-muted)"
                    e.currentTarget.style.borderColor = "var(--border-subtle)"
                  }}
                >
                  {p.title}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input Textarea */}
        <div>
          <textarea
            className="ui-input"
            rows={3}
            placeholder="Type an architectural question, technical dilemma, or system design challenge to evaluate both models simultaneously..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            style={{ width: "100%", resize: "vertical", fontSize: "0.9rem", lineHeight: 1.5 }}
          />
        </div>
      </Card>

      {/* Loading state */}
      {isComparing && (
        <Card variant="glass" style={{ padding: "2rem", textAlign: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.75rem" }}>
            <RefreshIcon size={28} spinning color="var(--amber)" />
            <div style={{ fontSize: "1rem", fontWeight: 700 }}>Executing Concurrent Model Benchmark...</div>
            <div style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
              Dispatching prompt to <strong>{modelA}</strong> and <strong>{modelB}</strong> simultaneously. Measuring latency, token generation count, and compute throughput.
            </div>
          </div>
        </Card>
      )}

      {/* Comparison Results */}
      {comparisonResult && !isComparing && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {/* Comparison Stats Bar */}
          <Card
            variant="glass"
            style={{
              padding: "0.85rem 1.25rem",
              background: "linear-gradient(90deg, rgba(6, 182, 212, 0.08) 0%, rgba(168, 85, 247, 0.08) 100%)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <TrophyIcon size={16} color="var(--amber)" />
                <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>Speed Benchmark:</span>
                <Pill tone={comparisonResult.metrics.speed_winner === "model_a" ? "cyan" : "violet"}>
                  {comparisonResult.metrics.speed_winner === "model_a"
                    ? `${comparisonResult.model_a.model} (+${comparisonResult.metrics.tps_delta} tok/s faster)`
                    : comparisonResult.metrics.speed_winner === "model_b"
                    ? `${comparisonResult.model_b.model} (+${comparisonResult.metrics.tps_delta} tok/s faster)`
                    : "Dead Heat / Tie"}
                </Pill>
              </div>

              <div style={{ display: "flex", gap: "1.25rem", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                <span>
                  Wall-Clock Latency: <strong>{comparisonResult.total_wall_time_ms}ms</strong>
                </span>
                <span>
                  Model A: <strong>{comparisonResult.model_a.tokens_per_second} tok/s</strong>
                </span>
                <span>
                  Model B: <strong>{comparisonResult.model_b.tokens_per_second} tok/s</strong>
                </span>
              </div>
            </div>
          </Card>

          {/* Dual Contenders Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
            {/* Model A Card */}
            <Card
              variant="glass"
              style={{
                padding: "1.25rem",
                display: "flex",
                flexDirection: "column",
                borderTop: winnerVote === "a" ? "3px solid var(--emerald)" : "3px solid var(--cyan)",
              }}
            >
              {/* Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.75rem" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                    <span style={{ fontSize: "0.95rem", fontWeight: 700 }}>{comparisonResult.model_a.model}</span>
                    {winnerVote === "a" && <Pill tone="emerald">🏆 Selected Winner</Pill>}
                  </div>
                  <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.35rem" }}>
                    <Pill tone="neutral">{comparisonResult.model_a.latency_ms} ms</Pill>
                    <Pill tone="cyan">{comparisonResult.model_a.tokens_per_second} tok/s</Pill>
                    <Pill tone="neutral">{comparisonResult.model_a.tokens_generated} tokens</Pill>
                  </div>
                </div>

                <div style={{ display: "flex", gap: "0.35rem" }}>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleCopy("a", comparisonResult.model_a.content)}
                    title="Copy response"
                  >
                    {copiedSide === "a" ? <CheckCircleIcon size={13} color="var(--success-text)" /> : <CopyIcon size={13} />}
                  </Button>
                </div>
              </div>

              {/* Response Body */}
              <div
                style={{
                  flex: 1,
                  background: "rgba(0,0,0,0.25)",
                  borderRadius: "8px",
                  padding: "1rem",
                  fontSize: "0.85rem",
                  lineHeight: 1.6,
                  color: "var(--text-primary)",
                  whiteSpace: "pre-wrap",
                  fontFamily: "var(--font-sans, inherit)",
                  maxHeight: "480px",
                  overflowY: "auto",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                {comparisonResult.model_a.content}
              </div>

              {/* Actions Footer */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "1rem" }}>
                <Button
                  variant={winnerVote === "a" ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => {
                    setWinnerVote("a")
                    toast.success(`Voted for ${comparisonResult.model_a.model} as superior response!`)
                  }}
                >
                  <TrophyIcon size={13} />
                  <span>{winnerVote === "a" ? "Winner Chosen" : "Vote Model A"}</span>
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  loading={savingIdea === "a"}
                  onClick={() => handlePromoteToIdea("a", comparisonResult.model_a.model, comparisonResult.model_a.content)}
                >
                  <LightbulbIcon size={13} />
                  <span>Promote to Idea</span>
                </Button>
              </div>
            </Card>

            {/* Model B Card */}
            <Card
              variant="glass"
              style={{
                padding: "1.25rem",
                display: "flex",
                flexDirection: "column",
                borderTop: winnerVote === "b" ? "3px solid var(--emerald)" : "3px solid var(--violet-soft)",
              }}
            >
              {/* Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.75rem" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                    <span style={{ fontSize: "0.95rem", fontWeight: 700 }}>{comparisonResult.model_b.model}</span>
                    {winnerVote === "b" && <Pill tone="emerald">🏆 Selected Winner</Pill>}
                  </div>
                  <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.35rem" }}>
                    <Pill tone="neutral">{comparisonResult.model_b.latency_ms} ms</Pill>
                    <Pill tone="violet">{comparisonResult.model_b.tokens_per_second} tok/s</Pill>
                    <Pill tone="neutral">{comparisonResult.model_b.tokens_generated} tokens</Pill>
                  </div>
                </div>

                <div style={{ display: "flex", gap: "0.35rem" }}>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleCopy("b", comparisonResult.model_b.content)}
                    title="Copy response"
                  >
                    {copiedSide === "b" ? <CheckCircleIcon size={13} color="var(--success-text)" /> : <CopyIcon size={13} />}
                  </Button>
                </div>
              </div>

              {/* Response Body */}
              <div
                style={{
                  flex: 1,
                  background: "rgba(0,0,0,0.25)",
                  borderRadius: "8px",
                  padding: "1rem",
                  fontSize: "0.85rem",
                  lineHeight: 1.6,
                  color: "var(--text-primary)",
                  whiteSpace: "pre-wrap",
                  fontFamily: "var(--font-sans, inherit)",
                  maxHeight: "480px",
                  overflowY: "auto",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                {comparisonResult.model_b.content}
              </div>

              {/* Actions Footer */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "1rem" }}>
                <Button
                  variant={winnerVote === "b" ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => {
                    setWinnerVote("b")
                    toast.success(`Voted for ${comparisonResult.model_b.model} as superior response!`)
                  }}
                >
                  <TrophyIcon size={13} />
                  <span>{winnerVote === "b" ? "Winner Chosen" : "Vote Model B"}</span>
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  loading={savingIdea === "b"}
                  onClick={() => handlePromoteToIdea("b", comparisonResult.model_b.model, comparisonResult.model_b.content)}
                >
                  <LightbulbIcon size={13} />
                  <span>Promote to Idea</span>
                </Button>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
