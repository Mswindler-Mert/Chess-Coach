import { useState, type CSSProperties } from 'react'
import { t } from '../../i18n'
import { navigate } from '../router'
import { FOX } from './art'
import { useKidLayout } from './layout'
import { KidButton, SceneImage } from './parts'
import { rememberKids } from './profile'
import { u } from './units'
import { setVoice, useVoice } from './voice'

export function TitleScreen({ introDone }: { introDone: boolean }) {
  const { wide } = useKidLayout()
  const [leaving, setLeaving] = useState(false)
  const voice = useVoice()
  const pill: CSSProperties = {
    position: 'absolute',
    top: u(16),
    zIndex: 1,
    minHeight: u(44),
    padding: `0 ${u(18)}`,
    border: 0,
    color: '#dbe7f7',
    fontSize: u(wide ? 18 : 16),
    cursor: 'pointer',
  }
  return (
    <>
      <SceneImage scene="title" />
      <button
        type="button"
        onClick={() => setLeaving(true)}
        className="kid-pill"
        style={{ ...pill, right: u(16) }}
      >
        {t('kids.exit')}
      </button>
      {/* Without recordings there is nothing to switch off. */}
      {voice.files.size > 0 && (
        <button
          type="button"
          onClick={() => setVoice(!voice.on)}
          className="kid-pill"
          style={{ ...pill, left: u(16) }}
        >
          {t(voice.on ? 'kids.sound.on' : 'kids.sound.off')}
        </button>
      )}
      <h1
        style={{
          position: 'absolute',
          top: wide ? '17%' : '18%',
          width: '100%',
          fontSize: u(wide ? 76 : 44),
          fontWeight: 800,
          lineHeight: 1.1,
          textAlign: 'center',
          textShadow: `0 ${u(4)} 0 #0b2244`,
        }}
      >
        {t('kids.title')}
      </h1>
      <img
        src={FOX.show}
        alt={t('kids.fox')}
        style={{
          position: 'absolute',
          left: wide ? '9%' : '50%',
          bottom: wide ? u(60) : u(130),
          width: u(wide ? 340 : 230),
          translate: wide ? undefined : '-50% 0',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: '50%',
          bottom: u(40),
          width: u(wide ? 360 : 300),
          translate: '-50% 0',
        }}
      >
        <KidButton
          main
          onClick={() => navigate({ name: 'kids', view: introDone ? 'map' : 'start' })}
        >
          {t('kids.go')}
        </KidButton>
      </div>
      {leaving && (
        <div className="kid-dialog" role="dialog" aria-modal="true" aria-label={t('kids.exit')}>
          <div>
            <p>{t('kids.exit.ask')}</p>
            <KidButton main onClick={() => setLeaving(false)}>
              {t('kids.exit.no')}
            </KidButton>
            <KidButton
              onClick={() => {
                rememberKids(false)
                navigate({ name: 'home' })
              }}
            >
              {t('kids.exit.yes')}
            </KidButton>
          </div>
        </div>
      )}
    </>
  )
}
