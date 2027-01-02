import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  ALL_TIME_CLASSES,
  DATE_RANGES,
  toggleTimeClass,
  type GameFilter,
} from '../../core/games/filter'
import {
  DEPTH_OPTIONS,
  getAnalysisDepth,
  getAutoAnalyze,
  setAnalysisDepth,
  setAutoAnalyze,
} from '../../db/analyses'
import { getGameFilter, setDateRange, setTimeClasses } from '../../db/games'
import { analysisRunner } from '../../engine/runner'
import { getLanguage, LANGUAGES, setLanguage, t } from '../../i18n'
import { autoAnalyzeAfterSync } from '../background'
import { BackupPanel } from '../BackupPanel'
import { SourceLink } from '../SourceLink'
import { timeClassLabel } from '../format'
import { routeHref } from '../router'
import { isSoundEnabled, playSound, setSoundEnabled, subscribeSound } from '../sound'
import { setTheme, useTheme, useThemeChoices } from '../theme'
import { ScreenHeader } from './parts'

export function SettingsScreen({ username }: { username: string }) {
  const theme = useTheme()
  const themes = useThemeChoices()
  const sound = useSyncExternalStore(subscribeSound, isSoundEnabled, isSoundEnabled)
  const [filter, setFilter] = useState<GameFilter | null>(null)
  const [auto, setAuto] = useState<boolean | null>(null)
  const [depth, setDepth] = useState<number | null>(null)

  useEffect(() => {
    void getGameFilter().then(setFilter)
    void getAutoAnalyze().then(setAuto)
    void getAnalysisDepth().then(setDepth)
  }, [])

  return (
    <>
      <ScreenHeader title={t('nav.settings')} backHref={routeHref({ name: 'more', username })} />
      <main className="flex flex-col gap-6 px-5 pt-1 pb-6">
        <Group label={t('phone.settings.color')}>
          {themes.map(({ id }) => (
            <Choice key={id} on={theme === id} onClick={() => setTheme(id)}>
              {t(`theme.short.${id}`)}
            </Choice>
          ))}
        </Group>

        <Group label={t('phone.settings.sound')}>
          {[true, false].map((on) => (
            <Choice
              key={String(on)}
              on={sound === on}
              onClick={() => {
                setSoundEnabled(on)
                if (on) playSound('move')
              }}
            >
              {on ? t('phone.settings.on') : t('phone.settings.off')}
            </Choice>
          ))}
        </Group>

        <Group label={t('nav.language')}>
          {LANGUAGES.map((language) => (
            <Choice
              key={language}
              on={getLanguage() === language}
              onClick={() => {
                if (getLanguage() === language) return
                setLanguage(language)
                window.location.reload()
              }}
            >
              {language === 'tr' ? 'Türkçe' : 'English'}
            </Choice>
          ))}
        </Group>

        {filter && (
          <>
            <Group label={t('games.filter.label')}>
              {ALL_TIME_CLASSES.map((tc) => (
                <Choice
                  key={tc}
                  on={filter.timeClasses.includes(tc)}
                  onClick={() => {
                    const timeClasses = toggleTimeClass(filter.timeClasses, tc)
                    setFilter({ ...filter, timeClasses })
                    void setTimeClasses(timeClasses).then(() => autoAnalyzeAfterSync(username))
                  }}
                >
                  {timeClassLabel(tc)}
                </Choice>
              ))}
            </Group>
            <Group label={t('games.range.label')} columns={3}>
              {DATE_RANGES.map((dateRange) => (
                <Choice
                  key={dateRange}
                  on={filter.dateRange === dateRange}
                  onClick={() => {
                    setFilter({ ...filter, dateRange })
                    void setDateRange(dateRange).then(() => autoAnalyzeAfterSync(username))
                  }}
                >
                  {t(`games.range.${dateRange}`)}
                </Choice>
              ))}
            </Group>
          </>
        )}

        {auto !== null && (
          <Group label={t('analysis.auto')}>
            {[true, false].map((on) => (
              <Choice
                key={String(on)}
                on={auto === on}
                onClick={() => {
                  setAuto(on)
                  void setAutoAnalyze(on)
                  if (on) analysisRunner.start(username)
                }}
              >
                {on ? t('phone.settings.on') : t('phone.settings.off')}
              </Choice>
            ))}
          </Group>
        )}

        {depth !== null && (
          <Group label={t('phone.settings.depth')} columns={4}>
            {DEPTH_OPTIONS.map((value) => (
              <Choice
                key={value}
                on={depth === value}
                onClick={() => {
                  setDepth(value)
                  void setAnalysisDepth(value)
                }}
              >
                {value}
              </Choice>
            ))}
          </Group>
        )}

        <a href={routeHref({ name: 'journey' })} className="ph-btn min-h-14!">
          {t('journey.title')}
        </a>

        <BackupPanel onImported={() => window.location.reload()} />

        <a href={routeHref({ name: 'home' })} className="ph-btn min-h-14!">
          {t('nav.changeUser')}
        </a>
        <p className="text-center text-sm font-semibold text-(--ph-muted)">
          <SourceLink />
        </p>
      </main>
    </>
  )
}

function Group({
  label,
  columns = 2,
  children,
}: {
  label: string
  columns?: 2 | 3 | 4
  children: ReactNode
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-lg font-bold text-(--ph-muted)">{label}</legend>
      <div
        className="grid gap-2.5"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {children}
      </div>
    </fieldset>
  )
}

function Choice({
  on,
  onClick,
  children,
}: {
  on: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-[52px] rounded-2xl px-2 text-lg leading-6 font-bold ${
        on ? 'bg-(--ph-main) text-(--ph-main-text)' : 'bg-(--ph-card) text-(--ph-text)'
      }`}
    >
      {children}
    </button>
  )
}
