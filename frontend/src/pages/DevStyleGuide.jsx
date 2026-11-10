import React, { useState } from "react"
import {
  Button,
  Card,
  CheckpointPanel,
  EmptyState,
  ErrorState,
  KpiTile,
  Pill,
  SectionHeader,
  Skeleton,
  StatusDot,
  Tabs,
  useConfirm,
  useToast,
} from "../components/common/ui"
import { DonutChart } from "../components/common/DonutChart"
import { LineChart } from "../components/common/LineChart"
import { Sparkline } from "../components/common/Sparkline"
import { RefreshIcon, SparklesIcon } from "../components/common/Icons"

const SWATCHES = [
  { name: "--bg", value: "#07080c", role: "Base canvas" },
  { name: "--surface-1", value: "#0d1018", role: "Card surface" },
  { name: "--surface-2", value: "#131826", role: "Elevated surface" },
  { name: "--text", value: "#f4f4f8", role: "Primary text (16.1:1+)" },
  { name: "--text-dim", value: "#a5abc2", role: "Secondary text (7.7:1+)" },
  { name: "--text-faint", value: "#8c91aa", role: "Muted label (5.6:1+)" },
  { name: "--violet", value: "#8b5cf6", role: "Decorative accent" },
  { name: "--cyan", value: "#22d3ee", role: "Decorative accent / focus" },
  { name: "--indigo-bright", value: "#6366f1", role: "Decorative accent" },
  { name: "--magenta", value: "#ec4899", role: "Decorative accent" },
  { name: "--success", value: "#22c55e", role: "Status ONLY" },
  { name: "--warning", value: "#f59e0b", role: "Status ONLY" },
  { name: "--danger", value: "#ef4444", role: "Status ONLY" },
]

export function DevStyleGuide({ onExit }) {
  const toast = useToast()
  const confirmDialog = useConfirm()
  const [activeTab, setActiveTab] = useState("overview")
  const [checkpointLoading, setCheckpointLoading] = useState(false)

  return (
    <div className="style-guide-stack">
      <SectionHeader
        as="h1"
        kicker="DEV ONLY / PHASE 1 FOUNDATION"
        title="Design System Style Guide"
        subtitle="Token system and shared primitives across default, hover, focus, disabled, loading, and error states."
        actions={
          <Button variant="secondary" size="sm" onClick={onExit}>
            ← Return to Overview
          </Button>
        }
      />

      {/* 1. Tokens */}
      <Card variant="glass">
        <SectionHeader
          title="Color Tokens & Contrast"
          subtitle="Status colors are strictly reserved for status; violet/cyan/indigo/magenta are decorative."
        />
        <div className="style-guide-grid" style={{ marginTop: 14 }}>
          {SWATCHES.map((s) => (
            <div key={s.name} className="style-guide-swatch">
              <div className="style-guide-row">
                <span
                  className="style-guide-swatch__chip"
                  style={{ background: s.value }}
                  aria-hidden="true"
                />
                <div>
                  <div className="activity-row__title">{s.name}</div>
                  <div className="style-guide-meta">{s.role}</div>
                </div>
              </div>
              <span className="style-guide-meta">{s.value}</span>
            </div>
          ))}
        </div>
      </Card>

      {/* 2. Buttons across all states */}
      <Card variant="glass">
        <SectionHeader
          title="Button States"
          subtitle="Primary, secondary, ghost, and danger variants in default, hover, focus, disabled, and loading."
        />
        <div className="style-guide-stack" style={{ marginTop: 14 }}>
          {["primary", "secondary", "ghost", "danger"].map((variant) => (
            <div key={variant} className="style-guide-row">
              <Pill tone="neutral">{variant}</Pill>
              <Button variant={variant}>Default</Button>
              <Button variant={variant} className="is-hover">
                Hover
              </Button>
              <Button variant={variant} className="is-focus-preview">
                Focus
              </Button>
              <Button variant={variant} disabled>
                Disabled
              </Button>
              <Button variant={variant} loading>
                <RefreshIcon size={13} spinning />
                <span>Loading</span>
              </Button>
            </div>
          ))}
        </div>
      </Card>

      {/* 3. Cards, Pills, StatusDots, Tabs */}
      <div className="style-guide-grid">
        <Card variant="glass">
          <SectionHeader title="Card Variants" />
          <div className="style-guide-stack" style={{ marginTop: 14 }}>
            <Card variant="glass" compact interactive>
              <strong>Glass Interactive</strong>
              <p className="panel-subcopy">Hover lifts and brightens border.</p>
            </Card>
            <Card variant="solid" compact>
              <strong>Solid Surface</strong>
              <p className="panel-subcopy">Dense inner panels and forms.</p>
            </Card>
            <Card variant="elevated" compact>
              <strong>Elevated Hero</strong>
              <p className="panel-subcopy">Primary focal surface with subtle glow.</p>
            </Card>
          </div>
        </Card>

        <Card variant="glass">
          <SectionHeader title="Pills & StatusDots" />
          <div className="style-guide-stack" style={{ marginTop: 14 }}>
            <div className="style-guide-row">
              <Pill tone="neutral">Neutral</Pill>
              <Pill tone="violet">Violet</Pill>
              <Pill tone="cyan">Cyan</Pill>
              <Pill tone="indigo">Indigo</Pill>
              <Pill tone="magenta">Magenta</Pill>
            </div>
            <div className="style-guide-row">
              <Pill tone="success">Status: Active</Pill>
              <Pill tone="warning">Status: Pending</Pill>
              <Pill tone="danger">Status: Error</Pill>
            </div>
            <div className="style-guide-row">
              <StatusDot status="active" pulse label="Active" />
              <StatusDot status="warning" label="Warning" />
              <StatusDot status="paused" label="Paused" />
              <StatusDot status="error" label="Error" />
              <StatusDot status="idle" label="Idle" />
            </div>
            <div>
              <Tabs
                idPrefix="sg"
                ariaLabel="Style guide tabs"
                value={activeTab}
                onChange={setActiveTab}
                tabs={[
                  { id: "overview", label: "Default" },
                  { id: "active", label: "Second" },
                  { id: "locked", label: "Disabled", disabled: true },
                ]}
              />
              <div
                id={`sg-panel-${activeTab}`}
                role="tabpanel"
                aria-labelledby={`sg-tab-${activeTab}`}
                tabIndex={0}
                className="ui-tabpanel"
              >
                Active tab panel: <strong>{activeTab}</strong>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* 4. KPI Tiles (loaded & loading) */}
      <Card variant="glass">
        <SectionHeader title="KpiTile States" subtitle="Tabular Space Grotesk numerals, sparkline slot, and loading skeleton." />
        <div className="kpi-grid" style={{ marginTop: 14 }}>
          <KpiTile
            label="Discoveries"
            value={128}
            note="Default animated count-up"
            accent="violet"
            sparkline={<Sparkline data={[12, 18, 15, 24, 21, 30, 36]} color="var(--violet)" />}
          />
          <KpiTile
            label="High Potential"
            value={32}
            note="Cyan accent"
            accent="cyan"
            badge={<Pill tone="cyan">85+</Pill>}
          />
          <KpiTile
            label="Active Cycles"
            value={90}
            note="Indigo accent"
            accent="indigo"
          />
          <KpiTile label="Loading KPI" value={0} loading />
        </div>
      </Card>

      {/* 5. CheckpointPanel + Toast triggers */}
      <CheckpointPanel
        title="Promote Validated Idea to Startup Studio"
        description="Human-in-the-loop gate: approve promotion, keep for further validation, or reject."
        statusLabel="Awaiting Approval"
        statusTone="warning"
        primaryAction={{
          label: checkpointLoading ? "Promoting..." : "Approve & Promote",
          loading: checkpointLoading,
          onClick: () => {
            setCheckpointLoading(true)
            setTimeout(() => {
              setCheckpointLoading(false)
              toast.success("Checkpoint approved (demo).")
            }, 600)
          },
        }}
        secondaryAction={{
          label: "Request Revision",
          onClick: () => toast.warning("Marked for revision (demo)."),
        }}
        dangerAction={{
          label: "Reject",
          onClick: () => toast.error("Checkpoint rejected (demo)."),
        }}
      />

      <Card variant="glass">
        <SectionHeader title="Toast & ConfirmDialog" subtitle="ARIA live notifications (max 3, pause on hover/focus) and focus-trapped ConfirmDialog." />
        <div className="style-guide-row" style={{ marginTop: 14 }}>
          <Button variant="primary" size="sm" onClick={() => toast.success("Saved to Idea Vault.", { title: "Success" })}>
            Trigger Success Toast
          </Button>
          <Button variant="secondary" size="sm" onClick={() => toast.info("Background worker queued.", { title: "Info" })}>
            Trigger Info Toast
          </Button>
          <Button variant="secondary" size="sm" onClick={() => toast.warning("Rate limit approaching.", { title: "Warning" })}>
            Trigger Warning Toast
          </Button>
          <Button variant="danger" size="sm" onClick={() => toast.error("Failed to reach runtime endpoint.", { title: "Error" })}>
            Trigger Error Toast
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              const ok = await confirmDialog({
                title: "Confirm action",
                description: "Proceed with this operation?",
                confirmLabel: "Proceed",
              })
              toast.info(ok ? "Confirmed" : "Cancelled")
            }}
          >
            Open ConfirmDialog
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={async () => {
              const ok = await confirmDialog({
                title: "Delete record",
                description: "This permanent action cannot be undone.",
                confirmLabel: "Delete",
                variant: "danger",
              })
              toast.info(ok ? "Deleted" : "Kept")
            }}
          >
            Open Danger ConfirmDialog
          </Button>
        </div>
      </Card>

      {/* 6. Loading, Empty, Error States */}
      <div className="style-guide-grid">
        <Card variant="glass">
          <SectionHeader title="Skeleton (Loading)" />
          <div className="style-guide-stack" style={{ marginTop: 14 }}>
            <Skeleton variant="title" />
            <Skeleton variant="text" lines={3} />
          </div>
        </Card>

        <EmptyState
          icon={<SparklesIcon size={20} />}
          title="EmptyState Primitive"
          description="Displayed when a view or query has no records yet."
          action={<Button variant="secondary" size="sm">Run Discovery Scan</Button>}
        />

        <ErrorState
          title="ErrorState Primitive"
          message="Could not connect to https://chatbot.infospica.in within timeout."
          onRetry={() => toast.info("Retry triggered.")}
        />
      </div>

      {/* 7. Charts */}
      <div id="charts" className="style-guide-grid">
        <Card variant="glass">
          <SectionHeader title="DonutChart" subtitle="Gradient arcs with decorative neon palette." />
          <div style={{ marginTop: 14 }}>
            <DonutChart />
          </div>
        </Card>
        <Card variant="glass">
          <SectionHeader title="LineChart & Sparkline" subtitle="Gradient stroke and accessible summary labels." />
          <div style={{ marginTop: 14 }}>
            <LineChart ariaLabel="Weekly discovery signal trend" />
          </div>
        </Card>
      </div>
    </div>
  )
}
