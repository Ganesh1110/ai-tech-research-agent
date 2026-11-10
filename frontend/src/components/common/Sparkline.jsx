import React, { useId } from "react"

export function Sparkline({
  data = [12, 14, 11, 16, 18, 15, 22, 26],
  color = "var(--violet)",
  width = 96,
  height = 34,
  label = "Trend sparkline",
}) {
  const uid = useId().replace(/:/g, "")
  if (!data || data.length < 2) return null

  const min = Math.min(...data)
  const max = Math.max(...data)
  const range = max - min || 1

  const coords = data.map((val, idx) => {
    const x = (idx / (data.length - 1)) * (width - 6) + 3
    const y = height - 4 - ((val - min) / range) * (height - 8)
    return { x, y }
  })

  const points = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
  const pathD = `M ${points.join(" L ")}`
  const areaD = `M ${points[0]} L ${points.join(" L ")} L ${width - 3},${height} L 3,${height} Z`
  const last = coords[coords.length - 1]

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${label}: ${data[0]} to ${data[data.length - 1]}`}
    >
      <defs>
        <linearGradient id={`spark-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#spark-grad-${uid})`} />
      <path
        d={pathD}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r="3" fill="var(--text)" stroke={color} strokeWidth="1.5" />
    </svg>
  )
}
