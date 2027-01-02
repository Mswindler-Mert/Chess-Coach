import { createContext } from 'react'
import castleTall from './assets/kid-castle-tall.webp'
import castleWide from './assets/kid-castle-wide.webp'
import endTall from './assets/kid-end-tall.webp'
import endWide from './assets/kid-end-wide.webp'
import faceJump from './assets/kid-face-jump.webp'
import faceStand from './assets/kid-face-stand.webp'
import faceThink from './assets/kid-face-think.webp'
import foxJump from './assets/kid-fox-jump.webp'
import foxShow from './assets/kid-fox-show.webp'
import foxStand from './assets/kid-fox-stand.webp'
import foxThink from './assets/kid-fox-think.webp'
import lynx from './assets/kid-lynx.webp'
import mapTall from './assets/kid-map-tall.webp'
import mapWide from './assets/kid-map-wide.webp'
import taskTall from './assets/kid-task-tall.webp'
import taskWide from './assets/kid-task-wide.webp'
import titleTall from './assets/kid-title-tall.webp'
import titleWide from './assets/kid-title-wide.webp'

export type FoxPose = 'stand' | 'think' | 'show' | 'jump'

export const FOX: Record<FoxPose, string> = {
  stand: foxStand,
  think: foxThink,
  show: foxShow,
  jump: foxJump,
}

/** Close-ups for the small round picture on phones. */
export const FOX_FACE: Record<FoxPose, string> = {
  stand: faceStand,
  think: faceThink,
  show: faceStand,
  jump: faceJump,
}

export const LYNX = lynx

export type Scene = 'title' | 'map' | 'task' | 'castle' | 'end'

/** What is behind the board: the forest, or the hall of the castle in the last region. */
export const PlaySceneContext = createContext<Scene>('task')

export const SCENES: Record<Scene, { wide: string; tall: string }> = {
  title: { wide: titleWide, tall: titleTall },
  map: { wide: mapWide, tall: mapTall },
  task: { wide: taskWide, tall: taskTall },
  castle: { wide: castleWide, tall: castleTall },
  end: { wide: endWide, tall: endTall },
}
