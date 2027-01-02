import { useState } from 'react'
import { t } from '../../i18n'
import { navigate } from '../router'
import { FOX } from './art'
import { useKidLayout } from './layout'
import { KidButton, SceneImage } from './parts'
import { rememberKids } from './profile'
import { playKid, setKidSounds, useKidSounds } from './sounds'
import { u } from './units'
import { setVoice, useVoice } from './voice'

export function TitleScreen({ introDone }: { introDone: boolean }) {
  const { wide } = useKidLayout()
  const [leaving, setLeaving] = useState(false)
  const voice = useVoice()
  const sounds = useKidSounds()
  const pill = {
    minHeight: u(44),
    padding: `0 ${u(wide ? 18 : 14)}`,
    border: 0,
    color: '#dbe7f7',
    fontSize: u(wide ? 18 : 15),
    cursor: 'pointer',
  }
  const state = (on: boolean) => ({ state: t(on ? 'kids.sound.on' : 'kids.sound.off') })
  return (
    <>
      <SceneImage scene="title" />
      <button
        type="button"
        onClick={() => setLeaving(true)}
        className="kid-pill"
        style={{ ...pill, position: 'absolute', top: u(16), right: u(16), zIndex: 1 }}
      >
        {t('kids.exit')}
      </button>
      <div
        style={{
          position: 'absolute',
          top: u(16),
          left: u(16),
          zIndex: 1,
          display: 'flex',
          flexDirection: wide ? 'row' : 'column',
          alignItems: 'flex-start',
          gap: u(8),
        }}
      >
        <button
          type="button"
          aria-pressed={sounds}
          onClick={() => {
            setKidSounds(!sounds)
            playKid('move')
          }}
          className="kid-pill"
          style={pill}
        >
          {t('kids.sound.effects', state(sounds))}
        </button>
        {/* Without recordings there is nothing to switch off. */}
        {voice.files.size > 0 && (
          <button
            type="button"
            aria-pressed={voice.on}
            onClick={() => setVoice(!voice.on)}
            className="kid-pill"
            style={pill}
          >
            {t('kids.sound.voice', state(voice.on))}
          </button>
        )}
      </div>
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
