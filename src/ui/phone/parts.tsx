import type { ReactNode } from 'react'
import { defaultPieces } from 'react-chessboard'
import { t } from '../../i18n'
import { routeHref } from '../router'

type IconName = 'back' | 'close' | 'more' | 'flame' | 'check'

const ICONS: Record<IconName, ReactNode> = {
  back: <path d="M15 5l-7 7 7 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={4} />,
  flame: (
    <path d="M12 3c.6 3.2 5.5 5.2 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2.2 1-3.7 2.2-4.8.2 1.6 1 2.4 1.8 2.6C10 8.2 10.2 5.4 12 3Z" />
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
}

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </svg>
  )
}

export function PieceIcon({ code }: { code: 'wN' | 'wP' | 'wQ' | 'wK' | 'wR' }) {
  const Piece = defaultPieces[code]
  return Piece ? <Piece /> : null
}

/** Title row; `backHref` adds the back button, `children` go to the right end. */
export function ScreenHeader({
  title,
  backHref,
  children,
}: {
  title: string
  backHref?: string
  children?: ReactNode
}) {
  return (
    <header className="flex min-h-[78px] items-center gap-3.5 px-5 pt-4 pb-2.5">
      {backHref && <BackButton href={backHref} />}
      <h1 className="min-w-0 flex-1 truncate text-[32px] leading-[38px] font-extrabold">{title}</h1>
      {children}
    </header>
  )
}

export function BackButton({ href }: { href: string }) {
  return (
    <a href={href} aria-label={t('phone.back')} className="ph-icon-btn">
      <Icon name="back" />
    </a>
  )
}

/** A short message in the middle of an otherwise empty screen, with one way on. */
export function Notice({
  title,
  text,
  action,
}: {
  title: string
  text?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-6 px-5 py-8 text-center">
      <div role="status">
        <p className="text-[26px] leading-8 font-extrabold">{title}</p>
        {text && <p className="mt-2 text-lg leading-7 font-semibold text-(--ph-muted)">{text}</p>}
      </div>
      {action}
    </div>
  )
}

export type Tab = 'today' | 'solve' | 'games'

export function TabBar({ username, active }: { username: string; active: Tab | null }) {
  const tabs = [
    { id: 'today', label: t('nav.group.today'), href: routeHref({ name: 'overview', username }) },
    { id: 'solve', label: t('phone.tab.solve'), href: routeHref({ name: 'puzzles', username }) },
    { id: 'games', label: t('nav.group.games'), href: routeHref({ name: 'games', username }) },
  ] as const
  return (
    <nav aria-label={t('app.title')} className="ph-tabs ph-font">
      <div className="ph-col grid h-[84px] grid-cols-3 gap-2.5 px-4 pt-2.5 pb-3.5">
        {tabs.map((tab) => (
          <a
            key={tab.id}
            href={tab.href}
            aria-current={active === tab.id ? 'page' : undefined}
            className={`grid place-items-center rounded-[18px] text-lg font-bold ${
              active === tab.id ? 'bg-(--ph-btn) text-(--ph-text)' : 'text-(--ph-tab)'
            }`}
          >
            {tab.label}
          </a>
        ))}
      </div>
    </nav>
  )
}
