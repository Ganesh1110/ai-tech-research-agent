import React from "react"

export function SectionHeader({
  kicker,
  title,
  subtitle,
  icon,
  actions,
  as: HeadingTag = "h2",
  className = "",
}) {
  return (
    <div className={`ui-section-header ${className}`.trim()}>
      <div>
        {kicker ? <div className="ui-section-header__kicker">{kicker}</div> : null}
        <div className="ui-section-header__title-row">
          {icon}
          <HeadingTag className="ui-section-header__title">{title}</HeadingTag>
        </div>
        {subtitle ? <p className="ui-section-header__subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="ui-section-header__actions">{actions}</div> : null}
    </div>
  )
}
