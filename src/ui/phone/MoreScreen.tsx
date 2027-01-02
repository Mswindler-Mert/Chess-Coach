import { t, type MessageKey } from '../../i18n'
import { routeHref, type Route } from '../router'
import { ScreenHeader } from './parts'

type Target = Extract<
  Route['name'],
  | 'dashboard'
  | 'rivals'
  | 'pack'
  | 'hanging'
  | 'mates'
  | 'vision'
  | 'openings'
  | 'tactics'
  | 'endgames'
  | 'videos'
  | 'settings'
>

const TILES: readonly { name: Target; label: MessageKey }[] = [
  { name: 'dashboard', label: 'nav.dashboard' },
  { name: 'rivals', label: 'nav.rivals' },
  { name: 'pack', label: 'nav.pack' },
  { name: 'hanging', label: 'phone.step.hanging' },
  { name: 'mates', label: 'nav.mates' },
  { name: 'vision', label: 'nav.vision' },
  { name: 'openings', label: 'nav.openings' },
  { name: 'tactics', label: 'phone.more.tactics' },
  { name: 'endgames', label: 'phone.more.endgames' },
  { name: 'videos', label: 'phone.more.videos' },
  { name: 'settings', label: 'nav.settings' },
]

export function MoreScreen({ username }: { username: string }) {
  return (
    <>
      <ScreenHeader title={t('phone.more')} backHref={routeHref({ name: 'overview', username })} />
      <main className="px-5 pt-1 pb-6">
        <ul className="grid grid-cols-2 gap-x-3.5 gap-y-[18px]">
          {TILES.map(({ name, label }) => (
            <li key={name}>
              <a
                href={routeHref({ name, username })}
                className="grid h-[104px] place-items-center rounded-[22px] bg-(--ph-card) px-2 text-center text-xl leading-[26px] font-bold shadow-[0_6px_0_var(--ph-shadow)]"
              >
                {t(label)}
              </a>
            </li>
          ))}
          <li>
            <a
              href={routeHref({ name: 'kids' })}
              className="grid h-[104px] place-items-center rounded-[22px] bg-(--ph-card) px-2 text-center text-xl leading-[26px] font-bold shadow-[0_6px_0_var(--ph-shadow)]"
            >
              {t('kids.entry')}
            </a>
          </li>
        </ul>
      </main>
    </>
  )
}
