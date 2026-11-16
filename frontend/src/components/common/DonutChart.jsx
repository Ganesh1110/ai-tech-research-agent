import React, { useId } from "react"

export function DonutChart({
  data = [
    { label: "GitHub Repositories", value: 45, color: "var(--cyan)" },
    { label: "Trending & Releases", value: 30, color: "var(--violet)" },
    { label: "Tools & Skills", value: 15, color: "var(--indigo-bright)" },
    { label: "Models & Weights", value: 10, color: "var(--magenta)" },
  ],
  centerText = "3.2K",
  centerSubtext = "Sources",
  size = 148,
}) {
  const uid = useId().replace(/:/g, "")
  const positiveSegments = data.filter((d) => Number(d.value) > 0)
  const total = positiveSegments.reduce((sum, d) => sum + Number(d.value), 0) || 1
  const radius = 54
  const strokeWidth = 13
  const circumference = 2 * Math.PI * radius
  let accumulatedPercent = 0

  const formatLegendPercent = (item) => {
    if (item.displayPercent) return item.displayPercent
    const count = item.count != null ? Number(item.count) : null
    if (count !== null && count > 0 && Number(item.value) === 0) return "<1%"
    return `${item.value}%`
  }

  const summaryLabel = data.map((d) => `${d.label}: ${formatLegendPercent(d)}`).join(", ")

  return (
    <div className="ui-donut">
      <div className="ui-donut__ring" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox="0 0 140 140"
          className="ui-donut__svg"
          role="img"
          aria-label={`${centerSubtext}: ${centerText}. ${summaryLabel}`}
        >
          <title>{`${centerSubtext}: ${centerText} (${summaryLabel})`}</title>
          <defs>
            {positiveSegments.map((item, idx) => (
              <linearGradient
                key={idx}
                id={`donut-grad-${uid}-${idx}`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor={item.color} stopOpacity="1" />
                <stop offset="100%" stopColor={item.color} stopOpacity="0.65" />
              </linearGradient>
            ))}
          </defs>
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="transparent"
            stroke="rgba(255, 255, 255, 0.06)"
            strokeWidth={strokeWidth}
          />
          {positiveSegments.map((item, idx) => {
            const fraction = Number(item.value) / total
            const strokeDasharray = `${fraction * circumference} ${circumference}`
            const strokeDashoffset = -accumulatedPercent * circumference
            accumulatedPercent += fraction

            return (
              <circle
                key={idx}
                cx="70"
                cy="70"
                r={radius}
                fill="transparent"
                stroke={`url(#donut-grad-${uid}-${idx})`}
                strokeWidth={strokeWidth}
                strokeDasharray={strokeDasharray}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                style={{
                  transition: "stroke-dasharray 0.6s ease, stroke-dashoffset 0.6s ease",
                }}
              />
            )
          })}
        </svg>

        <div className="ui-donut__center">
          <span className="ui-donut__value">{centerText}</span>
          <span className="ui-donut__subtext">{centerSubtext}</span>
        </div>
      </div>

      <div className="ui-donut__legend">
        {data.map((item, idx) => (
          <div key={idx} className="ui-donut__legend-row">
            <div className="ui-donut__legend-label">
              <span
                className="ui-donut__swatch"
                style={{ background: item.color }}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </div>
            <span className="ui-donut__legend-val">{formatLegendPercent(item)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
