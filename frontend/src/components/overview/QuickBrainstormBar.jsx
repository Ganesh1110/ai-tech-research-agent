import React, { useState } from "react"
import { SendIcon, SparklesIcon } from "../common/Icons"
import { Button, Card } from "../common/ui"

const PROMPT_CHIPS = [
  "Compare LangGraph vs CrewAI",
  "FastMCP server setup",
  "Ollama vs vLLM for local agent hosting",
  "React Native AI audio streaming",
]

export function QuickBrainstormBar({ onQuickBrainstorm }) {
  const [input, setInput] = useState("")

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!input.trim()) return
    onQuickBrainstorm(input.trim())
    setInput("")
  }

  return (
    <Card variant="glass">
      <div className="panel-title-group">
        <SparklesIcon size={16} color="var(--violet-soft)" />
        <h3 className="panel-title">Quick Brainstorming</h3>
      </div>
      <p className="panel-subcopy">
        Ask our AI specialist team to evaluate any framework or idea
      </p>

      <form onSubmit={handleSubmit}>
        <div className="brainstorm-input-row">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type your question or architecture objective..."
            aria-label="Quick brainstorm prompt input"
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            aria-label="Send brainstorm question"
          >
            <SendIcon size={14} />
          </Button>
        </div>
      </form>

      <div className="brainstorm-chips">
        {PROMPT_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            className="brainstorm-chip"
            onClick={() => onQuickBrainstorm(chip)}
            aria-label={`Brainstorm ${chip}`}
          >
            {chip}
          </button>
        ))}
      </div>
    </Card>
  )
}
