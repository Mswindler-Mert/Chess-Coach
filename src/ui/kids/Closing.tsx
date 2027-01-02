import type { ReactNode } from 'react'
import { FOX } from './art'
import { useKidLayout } from './layout'
import { SceneImage } from './parts'
import { u } from './units'

/** A short last screen: words in the sky, the fox on the stone table, buttons below. */
export function Closing({
  pose,
  words,
  buttons,
}: {
  pose: 'stand' | 'jump'
  words: ReactNode
  buttons: ReactNode
}) {
  const { wide } = useKidLayout()
  const fox = <img src={FOX[pose]} alt="" style={{ width: u(wide ? 250 : 170) }} />
  const foot = (
    <div className="kid-foot" style={{ width: '100%', maxWidth: u(460) }}>
      {buttons}
    </div>
  )
  return (
    <>
      <SceneImage scene="end" />
      {wide ? (
        <div className="kid-play kid-closing" style={{ padding: `${u(40)} ${u(60)}` }}>
          <div style={{ alignSelf: 'flex-end' }}>{fox}</div>
          <div>
            {words}
            {foot}
          </div>
        </div>
      ) : (
        <div className="kid-play kid-closing" style={{ padding: `${u(56)} ${u(22)} ${u(28)}` }}>
          <div>{words}</div>
          {fox}
          {foot}
        </div>
      )}
    </>
  )
}
