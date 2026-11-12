import React from "react"

export function Pagination({
  total,
  page,
  pageSize,
  onPageChange,
  showPageNumbers = true,
  showSummary = true,
}) {
  const totalPages = Math.max(1, Math.ceil((total || 0) / (pageSize || 10)))
  const currentPage = Math.max(1, Math.min(page || 1, totalPages))

  const paginate = (newPage) => {
    const target = Math.max(1, Math.min(newPage, totalPages))
    if (target !== currentPage) {
      onPageChange(target)
    }
  }

  if (!total || totalPages <= 1) {
    return null
  }

  const startItem = total === 0 ? 0 : (currentPage - 1) * pageSize + 1
  const endItem = Math.min(currentPage * pageSize, total)

  // Calculate windowed page numbers
  const getPageNumbers = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1)
    }

    if (currentPage <= 4) {
      return [1, 2, 3, 4, 5, "...", totalPages]
    }

    if (currentPage >= totalPages - 3) {
      return [
        1,
        "...",
        totalPages - 4,
        totalPages - 3,
        totalPages - 2,
        totalPages - 1,
        totalPages,
      ]
    }

    return [
      1,
      "...",
      currentPage - 1,
      currentPage,
      currentPage + 1,
      "...",
      totalPages,
    ]
  }

  const pages = getPageNumbers()

  return (
    <div className="ui-pagination">
      {/* Item Range Summary */}
      {showSummary && (
        <div className="ui-pagination__summary">
          <span>Showing</span>
          <span className="ui-pagination__num">{startItem}–{endItem}</span>
          <span>of</span>
          <span className="ui-pagination__num">{total}</span>
          <span>items</span>
        </div>
      )}

      {/* Navigation Controls */}
      <div className="ui-pagination__controls">
        {/* First Button */}
        <button
          type="button"
          onClick={() => paginate(1)}
          disabled={currentPage === 1}
          className="ui-pagination__btn"
          title="First Page"
          aria-label="First Page"
        >
          «
        </button>

        {/* Prev Button */}
        <button
          type="button"
          onClick={() => paginate(currentPage - 1)}
          disabled={currentPage === 1}
          className="ui-pagination__btn"
          title="Previous Page"
          aria-label="Previous Page"
        >
          ‹ Prev
        </button>

        {/* Page Numbers */}
        {showPageNumbers &&
          pages.map((p, idx) => {
            if (p === "...") {
              return (
                <span key={`ellipsis-${idx}`} className="ui-pagination__ellipsis">
                  …
                </span>
              )
            }
            const isCurrent = currentPage === p
            return (
              <button
                key={p}
                type="button"
                onClick={() => paginate(p)}
                className={`ui-pagination__btn ${isCurrent ? "is-active" : ""}`.trim()}
                aria-current={isCurrent ? "page" : undefined}
              >
                {p}
              </button>
            )
          })}

        {/* Next Button */}
        <button
          type="button"
          onClick={() => paginate(currentPage + 1)}
          disabled={currentPage === totalPages}
          className="ui-pagination__btn"
          title="Next Page"
          aria-label="Next Page"
        >
          Next ›
        </button>

        {/* Last Button */}
        <button
          type="button"
          onClick={() => paginate(totalPages)}
          disabled={currentPage === totalPages}
          className="ui-pagination__btn"
          title="Last Page"
          aria-label="Last Page"
        >
          »
        </button>
      </div>
    </div>
  )
}
