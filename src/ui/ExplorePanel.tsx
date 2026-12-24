import { useMemo } from 'react'
import { sideToMove } from '../core/analysis/analyzeGame'
import { formatScore } from '../core/analysis/display'
import { buildLineSteps, type LineStep } from '../core/analysis/explainMove'
import type { PositionEval } from '../core/analysis/types'
import type {
  ActiveVariationLine,
  VariationNode,
  VariationTree,
} from '../core/analysis/variationTree'
import { t } from '../i18n'
import { EXPLORE_MULTI_PV, type LiveExploreState } from './explore'

const EXPLORE_RANK_STYLES = [
  'border-emerald-500/60 bg-emerald-500/20 text-emerald-200',
  'border-sky-500/60 bg-sky-500/20 text-sky-200',
  'border-amber-500/60 bg-amber-500/20 text-amber-200',
] as const

/** Free analysis of a variation: its moves, branches and the engine's best candidates. */
export function ExplorePanel({
  tree,
  line,
  siblingBranches,
  boardFen,
  live,
  terminal,
  onStep,
  onSelectNode,
  onDeleteBranch,
  onPlayLine,
  onExit,
  exitText,
}: {
  tree: VariationTree
  line: ActiveVariationLine
  siblingBranches: readonly VariationNode[]
  boardFen: string
  live: LiveExploreState | null
  terminal: PositionEval | null
  onStep: (nextCursor: number) => void
  onSelectNode: (nodeId: string) => void
  onDeleteBranch: (nodeId: string) => void
  onPlayLine: (steps: readonly LineStep[]) => void
  onExit: () => void
  /** Label of the way back; "back to game" by default. */
  exitText?: string
}) {
  const matching = !terminal && live && live.fen === boardFen ? live : null
  const isEvaluating = !terminal && !matching
  const turnColor = sideToMove(boardFen)
  const topScore = terminal?.score ?? matching?.candidates[0]?.score ?? null
  const currentNode = line.cursor > 0 ? (line.nodes[line.cursor - 1] ?? null) : null
  const subBranches = useMemo(() => {
    if (!currentNode || currentNode.childrenIds.length <= 1) return []
    return currentNode.childrenIds
      .map((id) => tree.nodes[id])
      .filter((n): n is VariationNode => Boolean(n))
  }, [currentNode, tree.nodes])

  const candidateLines = useMemo(() => {
    const list = matching ? matching.candidates : []
    return list.slice(0, EXPLORE_MULTI_PV).map((c) => ({
      evalText: formatScore(c.score, turnColor),
      steps: buildLineSteps(boardFen, c.pv, 5),
    }))
  }, [boardFen, matching, turnColor])

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-emerald-500/50 bg-slate-900 p-3.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold tracking-wider text-emerald-300 uppercase">
            🧭 {t('viewer.explore.title')}
          </span>
          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
            {line.anchorPly > 0
              ? t('viewer.explore.fromMove', { move: Math.ceil(line.anchorPly / 2) })
              : t('viewer.analysis.startPosition')}
          </span>
          {siblingBranches.length > 1 && (
            <span className="rounded-md bg-sky-500/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-200">
              ◆ {t('viewer.explore.branches', { count: siblingBranches.length })}
            </span>
          )}
          {topScore ? (
            <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-xs font-bold text-emerald-200 tabular-nums">
              {formatScore(topScore, turnColor)}
            </span>
          ) : (
            isEvaluating && (
              <span className="animate-pulse font-mono text-[11px] text-slate-400">
                {t('viewer.explore.thinking')}
              </span>
            )
          )}
        </div>
        <button
          type="button"
          onClick={onExit}
          className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-500"
        >
          ↩ {exitText ?? t('viewer.explore.backToGame')}
        </button>
      </div>

      {/* Sibling root branches at this anchor ply */}
      {siblingBranches.length > 0 && (
        <div className="flex flex-col gap-1 rounded-lg border border-slate-800/90 bg-slate-950/60 p-2">
          {siblingBranches.length > 1 && (
            <span className="text-[11px] text-slate-400">{t('viewer.explore.siblingHint')}</span>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {siblingBranches.map((branch, idx) => {
              const isActive = branch.id === line.rootId
              return (
                <div
                  key={branch.id}
                  className={`inline-flex items-center overflow-hidden rounded-lg border text-xs ${
                    isActive
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onSelectNode(branch.id)}
                    className="px-2 py-1 font-mono font-semibold hover:text-white"
                  >
                    {t('viewer.explore.branchLabel', { index: idx + 1 })}: {branch.san}
                  </button>
                  <button
                    type="button"
                    aria-label={`${t('viewer.explore.deleteBranch')}: ${branch.san}`}
                    title={t('viewer.explore.deleteBranch')}
                    onClick={() => onDeleteBranch(branch.id)}
                    className="border-l border-slate-700/70 px-1.5 py-1 text-[11px] text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-200"
                  >
                    ×
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Variation controls + clickable move breadcrumb */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={line.cursor <= 0}
          onClick={() => onStep(line.cursor - 1)}
          aria-label={t('viewer.prev')}
          className="min-h-8 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-40"
        >
          ◀
        </button>
        <button
          type="button"
          disabled={line.cursor >= line.nodes.length}
          onClick={() => onStep(line.cursor + 1)}
          aria-label={t('viewer.next')}
          className="min-h-8 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-40"
        >
          ▶
        </button>
        <button
          type="button"
          disabled={line.cursor === 0}
          onClick={() => onStep(0)}
          className="min-h-8 rounded-lg border border-slate-800 bg-slate-950 px-2.5 text-xs font-medium text-slate-300 hover:border-slate-600 hover:text-white disabled:opacity-40"
        >
          ⟲ {t('viewer.explore.reset')}
        </button>
        <button
          type="button"
          onClick={() => onDeleteBranch(line.rootId)}
          className="ml-auto min-h-8 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 text-xs font-medium text-rose-200 transition-colors hover:border-rose-400 hover:bg-rose-500/20"
        >
          ✕ {t('viewer.explore.deleteBranch')}
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {line.nodes.map((node, idx) => {
          const absPly = line.anchorPly + idx + 1
          const moveNum = Math.ceil(absPly / 2)
          const isWhite = sideToMove(node.fenBefore) === 'white'
          const active = line.cursor === idx + 1
          const hasSubBranches = node.childrenIds.length > 1
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onStep(idx + 1)}
              className={`rounded-md border px-2 py-0.5 font-mono text-xs font-semibold transition-colors ${
                active
                  ? 'border-emerald-300 bg-emerald-500 text-slate-950'
                  : 'border-slate-700 bg-slate-950/80 text-slate-200 hover:border-slate-500'
              }`}
            >
              {moveNum}
              {isWhite ? '.' : '…'} {node.san}
              {hasSubBranches && ' ◆'}
            </button>
          )
        })}
      </div>

      {/* Inline sub-branch switcher when the active variation node forks further */}
      {subBranches.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] text-slate-400">{t('viewer.explore.subBranches')}</span>
          {subBranches.map((child) => (
            <button
              key={child.id}
              type="button"
              onClick={() => onSelectNode(child.id)}
              className="rounded-md border border-sky-500/45 bg-sky-500/15 px-2 py-0.5 font-mono font-semibold text-sky-200 hover:border-sky-400 hover:bg-sky-500/25"
            >
              {child.san}
            </button>
          ))}
        </div>
      )}

      {/* Live Stockfish MultiPV candidate moves */}
      <div className="flex flex-col gap-1.5 border-t border-slate-800 pt-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            {t('viewer.explore.candidates')}
          </span>
          {isEvaluating && (
            <span className="animate-pulse text-[11px] text-emerald-300">
              {t('viewer.explore.thinking')}
            </span>
          )}
        </div>

        {terminal ? (
          <p className="text-xs text-slate-300">{t('viewer.explore.terminal')}</p>
        ) : candidateLines.length === 0 ? (
          <p className="text-xs text-slate-400">{t('viewer.explore.noEval')}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {candidateLines.map((candidate, idx) => (
              <li
                key={idx}
                className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/75 px-2.5 py-1.5 text-xs"
              >
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                    EXPLORE_RANK_STYLES[idx] ?? 'border-slate-700 bg-slate-800 text-slate-200'
                  }`}
                >
                  #{idx + 1} · {candidate.evalText}
                </span>
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  {candidate.steps.map((step, sIdx) => (
                    <button
                      key={`${sIdx}:${step.move.uci}`}
                      type="button"
                      onClick={() => onPlayLine(candidate.steps.slice(0, sIdx + 1))}
                      className={`rounded px-1.5 py-0.5 font-mono transition-colors ${
                        sIdx === 0
                          ? 'bg-slate-800 font-bold text-white hover:bg-emerald-600'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {step.move.san}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[11px] text-slate-500">{t('viewer.explore.hint')}</p>
      </div>
    </div>
  )
}
