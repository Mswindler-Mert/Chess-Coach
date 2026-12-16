import { useEffect, useState } from 'react'
import { t, type MessageKey } from '../i18n'
import { NAV_GROUPS, type NavGroupId } from './navGroups'
import { SECTION_STYLES } from './sections'

interface OnboardingStep {
  readonly icon: string
  readonly iconClass: string
  readonly title: MessageKey
  readonly body: MessageKey
  readonly showGroups?: boolean
}

const STEPS: readonly [OnboardingStep, ...OnboardingStep[]] = [
  {
    icon: '♞',
    iconClass: 'border-emerald-500/40 bg-emerald-600/20 text-emerald-300',
    title: 'onboarding.step1.title',
    body: 'onboarding.step1.body',
  },
  {
    icon: '⚙',
    iconClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
    title: 'onboarding.step2.title',
    body: 'onboarding.step2.body',
  },
  {
    icon: '⊞',
    iconClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    title: 'onboarding.step3.title',
    body: 'onboarding.step3.body',
    showGroups: true,
  },
  {
    icon: '🎯',
    iconClass: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
    title: 'onboarding.step4.title',
    body: 'onboarding.step4.body',
  },
  {
    icon: '✓',
    iconClass: 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200',
    title: 'onboarding.step5.title',
    body: 'onboarding.step5.body',
  },
]

const GROUP_DESCRIPTIONS: Record<NavGroupId, MessageKey> = {
  today: 'onboarding.step3.today',
  games: 'onboarding.step3.games',
  training: 'onboarding.step3.training',
  lessons: 'onboarding.step3.lessons',
}

/** 5-step welcome modal shown on a device's first visit, and reopenable from the menu. */
export function Onboarding({ onClose }: { onClose: () => void }) {
  const [stepIndex, setStepIndex] = useState(0)
  const total = STEPS.length
  const step = STEPS[stepIndex] ?? STEPS[0]
  const isFirst = stepIndex === 0
  const isLast = stepIndex === total - 1

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      } else if (event.key === 'ArrowRight' && stepIndex < total - 1) {
        setStepIndex((i) => Math.min(total - 1, i + 1))
      } else if (event.key === 'ArrowLeft' && stepIndex > 0) {
        setStepIndex((i) => Math.max(0, i - 1))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, stepIndex, total])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        className="flex max-h-[90dvh] w-full max-w-lg flex-col gap-5 overflow-y-auto rounded-2xl border border-slate-700/90 bg-slate-900 p-5 shadow-2xl shadow-black/60 sm:p-6"
      >
        {/* Top bar: step counter + Skip */}
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
            {t('onboarding.stepCounter', { current: stepIndex + 1, total })}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-8 rounded-lg px-2.5 text-xs font-medium text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
          >
            {t('onboarding.skip')}
          </button>
        </div>

        {/* Step content */}
        <div className="flex flex-col gap-3.5">
          <div
            aria-hidden="true"
            className={`grid size-12 place-items-center rounded-2xl border text-xl ${step.iconClass}`}
          >
            {step.icon}
          </div>
          <h2 id="onboarding-title" className="text-xl font-bold tracking-tight text-slate-100">
            {t(step.title)}
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">{t(step.body)}</p>

          {step.showGroups && (
            <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
              {NAV_GROUPS.map((group) => {
                const style = SECTION_STYLES[group.sections[0]]
                return (
                  <div
                    key={group.id}
                    className={`flex flex-col gap-1 rounded-xl border border-slate-800 border-l-[3px] bg-slate-950/70 p-3 ${style.activeBorder}`}
                  >
                    <span className={`text-sm font-semibold ${style.mobileText}`}>
                      {t(group.label)}
                    </span>
                    <span className="text-xs leading-relaxed text-slate-400">
                      {t(GROUP_DESCRIPTIONS[group.id])}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Step indicator dots */}
        <nav
          aria-label={t('onboarding.dialogLabel')}
          className="flex items-center justify-center gap-2 pt-1"
        >
          {STEPS.map((_, index) => {
            const active = index === stepIndex
            return (
              <button
                key={index}
                type="button"
                onClick={() => setStepIndex(index)}
                aria-label={t('onboarding.stepDot', { step: index + 1 })}
                aria-current={active ? 'step' : undefined}
                className={`h-2 rounded-full transition-all ${
                  active ? 'w-6 bg-emerald-400' : 'w-2 bg-slate-700 hover:bg-slate-500'
                }`}
              />
            )
          })}
        </nav>

        {/* Bottom navigation controls */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
          {isFirst ? (
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-xl border border-slate-800 px-4 text-sm font-medium text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-100"
            >
              {t('onboarding.skip')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="min-h-11 rounded-xl border border-slate-700 bg-slate-950/60 px-4 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500"
            >
              {t('onboarding.back')}
            </button>
          )}

          {isLast ? (
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-xl bg-emerald-600 px-6 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              {t('onboarding.start')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.min(total - 1, i + 1))}
              className="min-h-11 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              {t('onboarding.next')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
