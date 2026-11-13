# System Prompts & Agent Personas

This directory contains the canonical system prompts and persona definitions for the AI Tech Research Agent & Founder OS.

## Files

1. **`system_prompt.txt`** (Canonical / Production)
   - Lightweight, high-density system prompt (~600 tokens).
   - Enforces core identity, principles (`DISCOVER → THINK → VALIDATE → BUILD → LEARN → GROW`), security guardrails, evidence-driven anti-hallucination rules, and structured JSON outputs.
   - Fits safely within any standard LLM context window (including 4096-token cloud models like Infospica `gemma-4`).

2. **`system_prompt_reference.md`** (Architecture Reference)
   - Exhaustive 1,270-line full operating specification.
   - Comprehensive handbook describing every mode, subagent persona, citation rule, and scoring rubric for human and documentation reference.
