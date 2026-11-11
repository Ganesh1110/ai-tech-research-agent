import React, { useId } from "react"

export function LineChart({
  data = [
    { label: "Mon", value: 15 },
    { label: "Tue", value: 45 },
    { label: "Wed", value: 38 },
    { label: "Thu", value: 72 },
    { label: "Fri", value: 50 },
    { label: "Sat", value: 65 },
    { label: "Sun", value: 85 },
  ],
  height = 140,
  lineColor = "var(--cyan)",
  accentColor = "var(--violet)",
  ariaLabel = "Trend chart",
}) {
  const uid = useId().replace(/:/g, "")
  if (!data || data.length === 0) return null

  const maxVal = Math.max(...data.map((d) => d.value), 100)
  const minVal = 0

  const width = 360
  const padX = 24
  const padY = 20

  const points = data.map((d, i) => {
    const x =
      data.length === 1
        ? width / 2
        : padX + (i / (data.length - 1)) * (width - 2 * padX)
    const y =
      height - padY - ((d.value - minVal) / (maxVal - minVal || 1)) * (height - 2 * padY)
    return { x, y, ...d }
  })

  let pathD = `M ${points[0].x},${points[0].y}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i]
    const p1 = points[i + 1]
    const cpX1 = p0.x + (p1.x - p0.x) / 2
    pathD += ` C ${cpX1},${p0.y} ${cpX1},${p1.y} ${p1.x},${p1.y}`
  }

  const areaD = `${pathD} L ${points[points.length - 1].x},${height - padY} L ${points[0].x},${height - padY} Z`
  const summary = data.map((d) => `${d.label}: ${d.value}`).join(", ")
  const lastPoint = points[points.length - 1]
  const labelStep = points.length <= 6 ? 1 : Math.ceil((points.length - 1) / 5)
  const shouldShowLabel = (idx) => {
    if (points.length <= 6) return true
    if (idx === points.length - 1) return true
    if (idx % labelStep !== 0) return false
    return points.length - 1 - idx >= Math.ceil(labelStep / 2)
  }

  return (
    <div className="ui-line-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="ui-line-chart__svg"
        role="img"
        aria-label={`${ariaLabel}. ${summary}`}
      >
        <title>{`${ariaLabel}: ${summary}`}</title>
        <defs>
          <linearGradient id={`line-stroke-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={accentColor} />
            <stop offset="100%" stopColor={lineColor} />
          </linearGradient>
          <linearGradient id={`area-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lineColor} stopOpacity="0.28" />
            <stop offset="65%" stopColor={accentColor} stopOpacity="0.1" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((pct, i) => {
          const y = padY + pct * (height - 2 * padY)
          return (
            <line
              key={i}
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke="rgba(255, 255, 255, 0.06)"
              strokeDasharray="4 4"
            />
          )
        })}

        <path d={areaD} fill={`url(#area-grad-${uid})`} />

        <path
          d={pathD}
          fill="none"
          stroke={`url(#line-stroke-${uid})`}
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {points.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="4.5" fill="var(--bg)" stroke={lineColor} strokeWidth="2" />
            <circle cx={p.x} cy={p.y} r="2" fill="var(--text)" />
            {shouldShowLabel(i) ? (
              <text
                x={p.x}
                y={height - 4}
                fontSize="9"
                fill="var(--text-dim)"
                textAnchor="middle"
              >
                {p.label}
              </text>
            ) : null}
          </g>
        ))}

        {lastPoint ? (
          <circle
            cx={lastPoint.x}
            cy={lastPoint.y}
            r="7"
            fill="none"
            stroke={lineColor}
            strokeOpacity="0.4"
            strokeWidth="1.5"
          />
        ) : null}
      </svg>
    </div>
  )
}
