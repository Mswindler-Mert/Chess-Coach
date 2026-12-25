import { t } from '../i18n'
import { setTheme, useTheme, useThemeChoices } from './theme'

/** Theme picker: a small painted preview tile per theme, the active one's name above. */
export function ThemeSwitch({ showLabel = false }: { showLabel?: boolean }) {
  const active = useTheme()
  const themes = useThemeChoices()
  return (
    <div
      role="group"
      aria-label={t('nav.theme')}
      className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-2.5"
    >
      {showLabel && (
        <div className="flex items-baseline justify-between gap-2 px-0.5">
          <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            {t('nav.theme')}
          </span>
          <span className="truncate text-xs font-semibold text-slate-200">
            {t(`theme.short.${active}`)}
          </span>
        </div>
      )}
      <div
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${themes.length}, minmax(0, 1fr))` }}
      >
        {themes.map((theme) => {
          const selected = active === theme.id
          const label = t(`theme.${theme.id}`)
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => setTheme(theme.id)}
              aria-pressed={selected}
              aria-label={label}
              title={label}
              className={`h-8 min-w-7 rounded-lg border transition-all ${
                selected
                  ? 'border-transparent ring-2 ring-emerald-400 ring-offset-2 ring-offset-slate-950'
                  : 'border-slate-700/80 opacity-80 hover:-translate-y-0.5 hover:opacity-100'
              }`}
              style={{ background: theme.preview }}
            />
          )
        })}
      </div>
    </div>
  )
}
