import { VISION_MODES, type VisionMode } from '../core/training/vision'
import { broadcast } from './crossTab'
import { db } from './schema'

export function visionBestKey(mode: VisionMode): string {
  return `visionBest:${mode}`
}

export async function getVisionBest(mode: VisionMode): Promise<number> {
  const row = await db.settings.get(visionBestKey(mode))
  return typeof row?.value === 'number' && Number.isFinite(row.value) && row.value > 0
    ? Math.floor(row.value)
    : 0
}

export async function getAllVisionBests(): Promise<Record<VisionMode, number>> {
  const values = await Promise.all(VISION_MODES.map((mode) => getVisionBest(mode)))
  return {
    color: values[0] ?? 0,
    find: values[1] ?? 0,
    moves: values[2] ?? 0,
  }
}

export async function saveVisionBest(mode: VisionMode, score: number): Promise<void> {
  await db.settings.put({ key: visionBestKey(mode), value: Math.max(0, Math.floor(score)) })
  broadcast({ type: 'progress-changed' })
}
