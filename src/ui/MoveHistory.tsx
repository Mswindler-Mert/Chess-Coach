import { memo, useEffect, useMemo, useRef } from 'react'
import { t } from '../i18n'

export interface MoveHistoryItem {
  ply: number
  san: string
  symbol?: string | null
  symbolClass?: string
}

const MoveCellButton = memo(function MoveCellButton({
  cell,
  isWhite,
  active,
  onSelectPly,
}: {
  cell: MoveHistoryItem
  isWhite: boolean
  active: boolean
  onSelectPly: (ply: number) => void
}) {
  return (
    <button
      type="button"
      data-ply={cell.ply}
      onClick={() => onSelectPly(cell.ply)}
      className={`flex min-h-9 items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-left font-mono text-sm transition-colors ${
        active
          ? 'border-emerald-300 bg-emerald-500 font-bold text-slate-950 shadow-sm ring-2 ring-emerald-400/40'
          : isWhite
            ? 'border-slate-700/60 bg-slate-800/75 text-slate-100 hover:border-slate-500 hover:bg-slate-800'
            : 'border-slate-800 bg-slate-950/90 text-slate-300 hover:border-slate-600 hover:bg-slate-900'
      }`}
    >
      <span>{cell.san}</span>
      {cell.symbol && (
        <span className={`font-bold ${active ? 'text-slate-950' : (cell.symbolClass ?? '')}`}>
          {cell.symbol}
        </span>
      )}
    </button>
  )
})

/**
 * Shared interactive move list with large move cells, amber move numbers, clear White/Black contrast,
 * clickable plies, optional ⏮ ◀ ▶ ⏭ buttons, and optional keyboard arrow support.
 * Memoized at list and cell levels so rapid stepping causes zero layout thrashing.
 */
export const MoveHistory = memo(function MoveHistory({
  moves,
  activePly,
  onSelectPly,
  blackStarts = false,
  startMoveNumber = 1,
  showControls = true,
  enableKeyboard = false,
  maxHeightClass = 'max-h-60 lg:max-h-80',
}: {
  moves: readonly MoveHistoryItem[]
  activePly: number
  onSelectPly: (ply: number) => void
  blackStarts?: boolean
  startMoveNumber?: number
  showControls?: boolean
  enableKeyboard?: boolean
  maxHeightClass?: string
}) {
  const listRef = useRef<HTMLOListElement>(null)
  const total = moves.length

  const rows = useMemo(() => {
    const cells: (MoveHistoryItem | null)[] = [...(blackStarts ? [null] : []), ...moves]
    const grouped: (typeof cells)[] = []
    for (let i = 0; i < cells.length; i += 2) grouped.push(cells.slice(i, i + 2))
    return grouped
  }, [blackStarts, moves])

  // Keep active cell visible asynchronously via rAF so rapid arrow repeats never thrash layout.
  useEffect(() => {
    const list = listRef.current
    if (!list || activePly <= 0) return
    const raf = window.requestAnimationFrame(() => {
      const el = list.querySelector<HTMLButtonElement>(`[data-ply="${activePly}"]`)
      if (!el) return
      const top = el.offsetTop
      const bottom = top + el.offsetHeight
      if (top < list.scrollTop) list.scrollTop = top
      else if (bottom > list.scrollTop + list.clientHeight) {
        list.scrollTop = bottom - list.clientHeight
      }
    })
    return () => window.cancelAnimationFrame(raf)
  }, [activePly])

  useEffect(() => {
    if (!enableKeyboard || total === 0) return
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      ) {
        return
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        onSelectPly(Math.max(0, activePly - 1))
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        onSelectPly(Math.min(total, activePly + 1))
      } else if (e.key === 'Home') {
        e.preventDefault()
        onSelectPly(0)
      } else if (e.key === 'End') {
        e.preventDefault()
        onSelectPly(total)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enableKeyboard, total, activePly, onSelectPly])

  if (total === 0) return null

  const controls = [
    { label: t('viewer.first'), icon: '⏮', target: 0, disabled: activePly <= 0 },
    { label: t('viewer.prev'), icon: '◀', target: activePly - 1, disabled: activePly <= 0 },
    { label: t('viewer.next'), icon: '▶', target: activePly + 1, disabled: activePly >= total },
    { label: t('viewer.last'), icon: '⏭', target: total, disabled: activePly >= total },
  ]

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 p-3">
      <div className="flex items-center justify-between px-1">
        <span className="font-mono text-[11px] font-bold tracking-wider text-slate-400 uppercase">
          {t('moves.title')}
        </span>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          {activePly}/{total}
        </span>
      </div>

      <ol
        ref={listRef}
        className={`relative grid ${maxHeightClass} grid-cols-[2.75rem_1fr_1fr] gap-1.5 overflow-y-auto pr-1`}
      >
        {rows.map((row, r) => (
          <li key={r} className="contents">
            <span className="flex items-center justify-end pr-2 font-mono text-xs font-bold text-amber-400/90 tabular-nums">
              {startMoveNumber + r}.
            </span>
            {row.map((cell, c) =>
              cell ? (
                <MoveCellButton
                  key={cell.ply}
                  cell={cell}
                  isWhite={c === 0}
                  active={cell.ply === activePly}
                  onSelectPly={onSelectPly}
                />
              ) : (
                <span
                  key={c}
                  className="flex min-h-9 items-center px-2.5 font-mono text-sm text-slate-600"
                >
                  …
                </span>
              ),
            )}
          </li>
        ))}
      </ol>

      {showControls && (
        <div className="grid grid-cols-4 gap-1.5 border-t border-slate-800/80 pt-2">
          {controls.map((b) => (
            <button
              key={b.label}
              type="button"
              aria-label={b.label}
              title={b.label}
              disabled={b.disabled}
              onClick={() => onSelectPly(Math.max(0, Math.min(total, b.target)))}
              className="min-h-9 rounded-lg border border-slate-800 bg-slate-950/90 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-600 hover:text-white disabled:opacity-35"
            >
              {b.icon}
            </button>
          ))}
        </div>
      )}
    </div>
  )
})

/** Banner shown above an active board whenever the user is inspecting a past move instead of live play. */
export function LiveReviewBanner({ onReturnToLive }: { onReturnToLive: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/60 bg-amber-950/45 px-3.5 py-2.5 text-xs font-semibold text-amber-100"
    >
      <span>⏮ {t('moves.reviewingPast')}</span>
      <button
        type="button"
        onClick={onReturnToLive}
        className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300"
      >
        {t('moves.returnToLive')} →
      </button>
    </div>
  )
}
