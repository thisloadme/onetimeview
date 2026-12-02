'use client'

import { useId, useState, type ReactNode } from 'react'

export function ShareFilters({
  activeCount,
  hasDateError,
  children
}: {
  activeCount: number
  hasDateError: boolean
  children: ReactNode
}) {
  const formId = useId()
  const [expanded, setExpanded] = useState(hasDateError)

  return (
    <>
      <button
        className="share-filter-toggle"
        type="button"
        aria-controls={formId}
        aria-expanded={expanded}
        onClick={() => setExpanded((previous) => !previous)}
      >
        {expanded ? 'Hide filters' : 'Show filters'}
        {activeCount > 0 && (
          <span className="share-filter-count">{activeCount} active</span>
        )}
      </button>
      <form id={formId} className="share-filters" method="get">
        {children}
      </form>
    </>
  )
}
