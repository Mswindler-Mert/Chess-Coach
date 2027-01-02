import { saveFile } from './nativeApp'
import { rivalShareFilename, type RivalShareData } from '../core/rivals/shareCard'
import { formatNumber, t } from '../i18n'

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

/**
 * Renders the head-to-head rivalry share card onto an HTML5 Canvas and triggers a PNG download.
 * Uses pure Canvas 2D (no external screenshot library) so it works offline and with Tailwind v4.
 */
export async function downloadRivalSharePng(data: RivalShareData): Promise<boolean> {
  const width = 960
  const height = 540
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return false

  // Background
  const bgGrad = ctx.createLinearGradient(0, 0, width, height)
  bgGrad.addColorStop(0, '#090d16')
  bgGrad.addColorStop(1, '#111827')
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, width, height)

  // Subtle top accent glow
  const glow = ctx.createRadialGradient(220, 0, 20, 220, 0, 460)
  glow.addColorStop(0, 'rgba(217, 70, 239, 0.22)')
  glow.addColorStop(1, 'rgba(217, 70, 239, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, height)

  // Outer frame
  roundRect(ctx, 24, 24, width - 48, height - 48, 24)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(217, 70, 239, 0.35)'
  ctx.stroke()

  // Brand pill
  ctx.fillStyle = '#34d399'
  ctx.font = 'bold 18px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillText(`♞ ${t('app.title').toUpperCase()}`, 56, 72)

  ctx.fillStyle = '#94a3b8'
  ctx.textAlign = 'right'
  ctx.font = '600 15px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillText(t('rivals.share.kicker'), width - 56, 72)
  ctx.textAlign = 'left'

  // Matchup title
  ctx.fillStyle = '#f8fafc'
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif'
  ctx.fillText(`@${data.myName}  vs  @${data.rivalName}`, 56, 128)

  ctx.fillStyle = '#cbd5e1'
  ctx.font = '500 17px system-ui, -apple-system, sans-serif'
  ctx.fillText(
    `${data.archetypeLabel} · ~${data.rivalRating} · ${t('dashboard.games', { count: data.games })}`,
    56,
    160,
  )

  // 3 stat boxes
  const boxY = 194
  const boxH = 156
  const boxW = 264
  const gap = 28

  // Box 1: Score
  roundRect(ctx, 56, boxY, boxW, boxH, 16)
  ctx.fillStyle = '#0f172a'
  ctx.fill()
  ctx.strokeStyle = '#334155'
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.fillStyle = '#94a3b8'
  ctx.font = 'bold 13px ui-monospace, monospace'
  ctx.fillText(t('rivals.share.scoreLabel').toUpperCase(), 76, boxY + 32)

  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 38px ui-monospace, monospace'
  ctx.fillText(`${data.wins} – ${data.losses}`, 76, boxY + 86)

  ctx.fillStyle = '#a7f3d0'
  ctx.font = '600 15px system-ui, sans-serif'
  ctx.fillText(
    t('rivals.frequent.record', {
      wins: data.wins,
      draws: data.draws,
      losses: data.losses,
      games: data.games,
    }),
    76,
    boxY + 126,
  )

  // Box 2: Accuracy Comparison
  const box2X = 56 + boxW + gap
  roundRect(ctx, box2X, boxY, boxW, boxH, 16)
  ctx.fillStyle = '#0f172a'
  ctx.fill()
  ctx.strokeStyle = '#334155'
  ctx.stroke()

  ctx.fillStyle = '#94a3b8'
  ctx.font = 'bold 13px ui-monospace, monospace'
  ctx.fillText(t('rivals.share.accuracyLabel').toUpperCase(), box2X + 20, boxY + 32)

  const myAccText = data.myAccuracy !== null ? `${formatNumber(data.myAccuracy, 1)}%` : '—'
  const rivalAccText = data.rivalAccuracy !== null ? `${formatNumber(data.rivalAccuracy, 1)}%` : '—'

  ctx.fillStyle = '#34d399'
  ctx.font = 'bold 26px ui-monospace, monospace'
  ctx.fillText(myAccText, box2X + 20, boxY + 78)
  ctx.fillStyle = '#94a3b8'
  ctx.font = '500 14px system-ui, sans-serif'
  ctx.fillText(`@${data.myName}`, box2X + 126, boxY + 76)

  ctx.fillStyle = '#e879f9'
  ctx.font = 'bold 26px ui-monospace, monospace'
  ctx.fillText(rivalAccText, box2X + 20, boxY + 124)
  ctx.fillStyle = '#94a3b8'
  ctx.font = '500 14px system-ui, sans-serif'
  ctx.fillText(`@${data.rivalName}`, box2X + 126, boxY + 122)

  // Box 3: Most Frequent Error
  const box3X = box2X + boxW + gap
  roundRect(ctx, box3X, boxY, boxW, boxH, 16)
  ctx.fillStyle = '#0f172a'
  ctx.fill()
  ctx.strokeStyle = '#334155'
  ctx.stroke()

  ctx.fillStyle = '#94a3b8'
  ctx.font = 'bold 13px ui-monospace, monospace'
  ctx.fillText(t('rivals.share.mistakeLabel').toUpperCase(), box3X + 20, boxY + 32)

  ctx.fillStyle = '#fbbf24'
  ctx.font = 'bold 20px system-ui, sans-serif'
  drawWrappedText(ctx, data.topErrorLabel, box3X + 20, boxY + 72, boxW - 40, 28)

  // Win/draw/loss bar
  const barX = 56
  const barY = 382
  const barW = width - 112
  const barH = 16
  roundRect(ctx, barX, barY, barW, barH, 8)
  ctx.fillStyle = '#1e293b'
  ctx.fill()

  if (data.games > 0) {
    const winW = (data.wins / data.games) * barW
    const drawW = (data.draws / data.games) * barW
    const lossW = barW - winW - drawW
    if (winW > 0) {
      ctx.fillStyle = '#10b981'
      ctx.fillRect(barX, barY, winW, barH)
    }
    if (drawW > 0) {
      ctx.fillStyle = '#64748b'
      ctx.fillRect(barX + winW, barY, drawW, barH)
    }
    if (lossW > 0) {
      ctx.fillStyle = '#f43f5e'
      ctx.fillRect(barX + winW + drawW, barY, lossW, barH)
    }
  }

  // Footer
  ctx.fillStyle = '#64748b'
  ctx.font = '500 14px ui-monospace, monospace'
  ctx.fillText(t('rivals.share.footer'), 56, height - 48)

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png')
  })
  if (!blob) return false
  return saveFile(blob, rivalShareFilename(data.rivalName))
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  const words = text.split(/\s+/)
  let line = ''
  let curY = y
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, curY)
      line = word
      curY += lineHeight
    } else {
      line = test
    }
  }
  if (line) ctx.fillText(line, x, curY)
}
