import type { KidLine, RegionId } from './types'

/** One place on the map: a stop with lessons, or a small game at the end of a region. */
export interface PathNode {
  id: string
  /** Stop number; null for the small games. */
  no: number | null
  region: RegionId
  /** The piece on the map button. */
  icon: string | null
  name: KidLine
  goal: KidLine
}

export const REGIONS: readonly RegionId[] = ['meadow', 'river', 'forest', 'mountain', 'castle']

const node = <Id extends string>(
  id: Id,
  no: number | null,
  region: RegionId,
  icon: string | null,
) => ({ id, no, region, icon })

const NODES = [
  node('rook-bishop', 1, 'meadow', 'wR'),
  node('queen-king', 2, 'meadow', 'wQ'),
  node('knight', 3, 'meadow', 'wN'),
  node('pawn', 4, 'meadow', 'wP'),
  node('pawn-war', null, 'meadow', null),
  node('who-sees-whom', 5, 'river', 'wB'),
  node('free-or-trap', 6, 'river', 'wQ'),
  node('run-or-take', 7, 'river', 'wN'),
  node('guard-or-block', 8, 'river', 'wR'),
  node('good-trade', 9, 'river', 'wB'),
  node('collect', null, 'river', null),
  node('give-check', 10, 'forest', 'wR'),
  node('escape-check', 11, 'forest', 'wK'),
  node('safe-check', 12, 'forest', 'wQ'),
  node('check-hunt', null, 'forest', null),
  node('check-or-mate', 13, 'mountain', 'bK'),
  node('give-mate', 14, 'mountain', 'wR'),
  node('stalemate', 15, 'mountain', 'bK'),
  node('last-chase', null, 'mountain', null),
  node('set-up', 16, 'castle', 'wK'),
  node('first-game', 17, 'castle', 'wP'),
] as const

export type NodeId = (typeof NODES)[number]['id']

export const KID_PATH: readonly (PathNode & { id: NodeId })[] = NODES.map((n) => ({
  ...n,
  name: `kids.stop.${n.id}`,
  goal: `kids.goal.${n.id}`,
}))

export const nodeOf = (id: string): (PathNode & { id: NodeId }) | undefined =>
  KID_PATH.find((n) => n.id === id)
