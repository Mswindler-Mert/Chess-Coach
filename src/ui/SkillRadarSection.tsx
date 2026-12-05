import type { FourteenDayComparison, SkillRadarReport } from '../core/stats/skills'
import { formatNumber, formatPercent, t } from '../i18n'

const CX = 190
const CY = 160
const RADIUS = 92
const RINGS = [25, 50, 75, 100]

function polarPoint(index: number, value: number, radius = RADIUS): { x: number; y: number } {
  const angle = (-90 + index * 60) * (Math.PI / 180)
  const r = (value / 100) * radius
  return {
    x: CX + r * Math.cos(angle),
    y: CY + r * Math.sin(angle),
  }
}

function polygonPoints(values: readonly number[], radius = RADIUS): string {
  return values
    .map((v, i) => {
      const pt = polarPoint(i, v, radius)
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`
    })
    .join(' ')
}

export function SkillRadarSection({
  skills,
  fourteenDays,
}: {
  skills: SkillRadarReport
  fourteenDays: FourteenDayComparison
}) {
  return (
    <section className="grid gap-4 lg:grid-cols-12">
      {/* Left: 6-Axis Skill Radar */}
      <div className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-slate-800 border-t-[3px] border-t-teal-400 bg-slate-900/95 p-5 lg:col-span-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] font-semibold tracking-wider text-teal-400 uppercase">
              {t('overview.radar.kicker')}
            </p>
            <h2 className="text-base font-bold text-slate-100">{t('overview.radar.title')}</h2>
          </div>
          {skills.overall !== null && (
            <span className="rounded-lg border border-teal-500/40 bg-teal-950/40 px-2.5 py-1 font-mono text-xs font-bold text-teal-200 tabular-nums">
              {t('overview.radar.overall', { score: skills.overall })}
            </span>
          )}
        </div>

        {skills.analyzedGames === 0 ? (
          <p className="py-8 text-sm text-slate-400">{t('overview.radar.empty')}</p>
        ) : (
          <div className="grid items-center gap-4 sm:grid-cols-12">
            <div className="flex justify-center sm:col-span-7">
              <svg
                viewBox="0 0 380 320"
                role="img"
                aria-label={t('overview.radar.title')}
                className="w-full max-w-[340px]"
              >
                <title>{t('overview.radar.title')}</title>
                <defs>
                  <linearGradient id="skill-radar-fill" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.42" />
                    <stop offset="100%" stopColor="#10b981" stopOpacity="0.22" />
                  </linearGradient>
                </defs>

                {/* Hexagonal rings */}
                {RINGS.map((ring) => (
                  <polygon
                    key={ring}
                    points={polygonPoints(Array(6).fill(ring))}
                    fill="none"
                    stroke="rgba(148, 163, 184, 0.22)"
                    strokeWidth={ring === 100 ? 1.4 : 1}
                    strokeDasharray={ring === 100 ? undefined : '3 3'}
                  />
                ))}

                {/* Spokes */}
                {skills.axes.map((_, i) => {
                  const outer = polarPoint(i, 100)
                  return (
                    <line
                      key={i}
                      x1={CX}
                      y1={CY}
                      x2={outer.x}
                      y2={outer.y}
                      stroke="rgba(148, 163, 184, 0.22)"
                      strokeWidth={1}
                    />
                  )
                })}

                {/* Skill polygon */}
                <polygon
                  points={polygonPoints(skills.axes.map((a) => a.score ?? 0))}
                  fill="url(#skill-radar-fill)"
                  stroke="#2dd4bf"
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                />

                {/* Vertex dots and outer labels */}
                {skills.axes.map((axis, i) => {
                  const pt = polarPoint(i, axis.score ?? 0)
                  const labelPt = polarPoint(i, 118)
                  const anchor =
                    i === 0 || i === 3 ? 'middle' : i === 1 || i === 2 ? 'start' : 'end'
                  const dyLabel = i === 0 ? -4 : i === 3 ? 12 : 0
                  const dyScore = i === 0 ? -16 : i === 3 ? 25 : 14
                  return (
                    <g key={axis.key}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={4.2}
                        fill={axis.score !== null ? '#2dd4bf' : '#64748b'}
                        stroke="#0f172a"
                        strokeWidth={1.5}
                      />
                      <text
                        x={labelPt.x}
                        y={labelPt.y + dyLabel}
                        textAnchor={anchor}
                        className="fill-slate-200 text-[11px] font-semibold"
                      >
                        {t(`overview.radar.axis.${axis.key}`)}
                      </text>
                      <text
                        x={labelPt.x}
                        y={labelPt.y + dyScore}
                        textAnchor={anchor}
                        className="fill-teal-300 font-mono text-[11px] font-bold"
                      >
                        {axis.score !== null ? `${axis.score}` : '—'}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>

            <ul className="grid grid-cols-2 gap-2 sm:col-span-5 sm:grid-cols-1">
              {skills.axes.map((axis) => (
                <li
                  key={axis.key}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-slate-300">
                    {t(`overview.radar.axis.${axis.key}`)}
                  </span>
                  <span className="font-mono font-bold text-teal-300 tabular-nums">
                    {axis.score !== null ? `${axis.score}/100` : '—'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Right: Last 14 Days vs Previous 14 Days */}
      <div className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-slate-800 border-t-[3px] border-t-amber-400 bg-slate-900/95 p-5 lg:col-span-5">
        <div className="flex flex-col gap-0.5">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-amber-400 uppercase">
            {t('overview.delta14.kicker')}
          </p>
          <h2 className="text-base font-bold text-slate-100">{t('overview.delta14.title')}</h2>
          <p className="text-xs text-slate-400">
            {t('overview.delta14.games', {
              recent: fourteenDays.recent.games,
              previous: fourteenDays.previous.games,
            })}
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <ComparisonRow
            label={t('overview.delta14.accuracy')}
            recentText={
              fourteenDays.recent.accuracy !== null
                ? formatNumber(fourteenDays.recent.accuracy, 1)
                : '—'
            }
            prevText={
              fourteenDays.previous.accuracy !== null
                ? formatNumber(fourteenDays.previous.accuracy, 1)
                : '—'
            }
            delta={fourteenDays.accuracyDelta}
            higherIsBetter
            formatDelta={(d) => `${d > 0 ? '+' : ''}${formatNumber(d, 1)}`}
          />

          <ComparisonRow
            label={t('overview.delta14.hung')}
            recentText={
              fourteenDays.recent.hungPerGame !== null
                ? formatNumber(fourteenDays.recent.hungPerGame, 2)
                : '—'
            }
            prevText={
              fourteenDays.previous.hungPerGame !== null
                ? formatNumber(fourteenDays.previous.hungPerGame, 2)
                : '—'
            }
            delta={fourteenDays.hungPerGameDelta}
            higherIsBetter={false}
            formatDelta={(d) => `${d > 0 ? '+' : ''}${formatNumber(d, 2)}`}
          />

          <ComparisonRow
            label={t('overview.delta14.winRate')}
            recentText={
              fourteenDays.recent.winRate !== null
                ? formatPercent(fourteenDays.recent.winRate)
                : '—'
            }
            prevText={
              fourteenDays.previous.winRate !== null
                ? formatPercent(fourteenDays.previous.winRate)
                : '—'
            }
            delta={fourteenDays.winRateDelta}
            higherIsBetter
            formatDelta={(d) => `${d > 0 ? '+' : ''}${Math.round(d)}%`}
          />
        </div>

        <p className="text-[11px] text-slate-500">{t('overview.delta14.note')}</p>
      </div>
    </section>
  )
}

function ComparisonRow({
  label,
  recentText,
  prevText,
  delta,
  higherIsBetter,
  formatDelta,
}: {
  label: string
  recentText: string
  prevText: string
  delta: number | null
  higherIsBetter: boolean
  formatDelta: (delta: number) => string
}) {
  const isNeutral = delta === null || Math.abs(delta) < 0.05
  const improved = delta !== null && !isNeutral && (higherIsBetter ? delta > 0 : delta < 0)
  const badgeClass = isNeutral
    ? 'bg-slate-800 text-slate-300'
    : improved
      ? 'bg-emerald-500/20 text-emerald-300'
      : 'bg-rose-500/20 text-rose-300'

  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-slate-800/80 bg-slate-950/65 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-200">{label}</span>
        <span
          className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${badgeClass}`}
        >
          {delta === null ? '—' : formatDelta(delta)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          {t('overview.delta14.recentLabel')}:{' '}
          <strong className="font-mono text-slate-100 tabular-nums">{recentText}</strong>
        </span>
        <span>
          {t('overview.delta14.prevLabel')}:{' '}
          <strong className="font-mono text-slate-300 tabular-nums">{prevText}</strong>
        </span>
      </div>
    </div>
  )
}
