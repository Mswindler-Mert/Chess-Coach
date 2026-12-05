export interface RivalShareData {
  myName: string
  rivalName: string
  rivalRating: number
  archetypeLabel: string
  wins: number
  draws: number
  losses: number
  games: number
  myAccuracy: number | null
  rivalAccuracy: number | null
  topErrorLabel: string
}

export interface RivalShareLabels {
  header: string
  scoreLine: string
  accuracyLine: string
  mistakeLine: string
  footer: string
}

/** Builds a clean, copy-ready text summary of the head-to-head rivalry card. */
export function buildRivalShareText(_data: RivalShareData, labels: RivalShareLabels): string {
  const lines = [labels.header, labels.scoreLine]
  if (labels.accuracyLine) lines.push(labels.accuracyLine)
  if (labels.mistakeLine) lines.push(labels.mistakeLine)
  lines.push(labels.footer)
  return lines.join('\n')
}

/** Safe lowercase filename for the downloaded PNG share card. */
export function rivalShareFilename(rivalName: string): string {
  const slug = rivalName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `chess-coach-vs-${slug || 'rival'}.png`
}
