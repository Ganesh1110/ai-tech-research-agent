import React from "react"
import { Button } from "./Button"
import { Pill } from "./Pill"

export function CheckpointPanel({
  kicker = "Human Checkpoint",
  title,
  description,
  statusLabel,
  statusTone = "warning",
  primaryAction,
  secondaryAction,
  dangerAction,
  className = "",
}) {
  const hasSafeActions = Boolean(secondaryAction || primaryAction)

  return (
    <section className={`ui-checkpoint ${className}`.trim()} aria-label={title || kicker}>
      <div className="ui-checkpoint__body">
        <div className="ui-checkpoint__kicker">{kicker}</div>
        <div className="panel-title-group">
          <h3 className="ui-checkpoint__title">{title}</h3>
          {statusLabel ? <Pill tone={statusTone}>{statusLabel}</Pill> : null}
        </div>
        {description ? <p className="ui-checkpoint__desc">{description}</p> : null}
      </div>

      <div className="ui-checkpoint__actions">
        {dangerAction ? (
          <span className={hasSafeActions ? "ui-checkpoint__danger-slot" : undefined}>
            <Button
              variant="danger"
              size="sm"
              onClick={dangerAction.onClick}
              disabled={dangerAction.disabled}
              loading={dangerAction.loading}
            >
              {dangerAction.label}
            </Button>
          </span>
        ) : null}
        {secondaryAction ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={secondaryAction.onClick}
            disabled={secondaryAction.disabled}
            loading={secondaryAction.loading}
          >
            {secondaryAction.label}
          </Button>
        ) : null}
        {primaryAction ? (
          <Button
            variant="primary"
            size="sm"
            onClick={primaryAction.onClick}
            disabled={primaryAction.disabled}
            loading={primaryAction.loading}
          >
            {primaryAction.label}
          </Button>
        ) : null}
      </div>
    </section>
  )
}
