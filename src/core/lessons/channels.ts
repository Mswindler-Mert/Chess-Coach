import { CHANNEL_ID, plainTitle, type CurationConfig } from './videos'

/** A channel as a person points at it: its id, or its @handle. */
export type ChannelLink = { id: string } | { handle: string }

export type ChannelRequest = { action: 'add' | 'remove'; channel: ChannelLink }

// YouTube allows letters of any script in a handle.
const HANDLE = /^@[\p{L}\p{N}._·-]{3,30}$/u
const MAX_NAME = 60
/** Prettier's line length, less a comma. */
const MAX_LINE = 99

/** Title the workflow looks for; see `.github/workflows/video-channels.yml`. */
export const CHANNEL_REQUEST_TITLE = 'Video kanalı:'

/** Channel from a pasted YouTube address, an @handle or a bare id. Null for anything else. */
export function parseChannelLink(input: string): ChannelLink | null {
  const text = input.trim()
  const read = (name: string): ChannelLink | null =>
    CHANNEL_ID.test(name) ? { id: name } : HANDLE.test(name) ? { handle: name } : null
  const bare = read(text)
  if (bare) return bare
  let url: URL
  let parts: string[]
  try {
    url = new URL(text)
    parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  if (url.hostname.replace(/^(www|m)\./, '') !== 'youtube.com') return null
  const channel = read((parts[0] === 'channel' ? parts[1] : parts[0]) ?? '')
  // "/channel/@name" and "/UC…" are not addresses YouTube has.
  return channel && 'id' in channel === (parts[0] === 'channel') ? channel : null
}

const channelText = (channel: ChannelLink) => ('id' in channel ? channel.id : channel.handle)

/** Prefilled GitHub issue that asks to follow a channel, or to stop. The user still has to send it. */
export function channelRequestUrl({ action, channel }: ChannelRequest): string {
  const query = new URLSearchParams({
    title: `${CHANNEL_REQUEST_TITLE} ${channelText(channel)}`,
    body: `${action} ${channelText(channel)}`,
  })
  return `https://github.com/Mswindler-Mert/Chess-Coach/issues/new?${query.toString()}`
}

/** Reads the text of such an issue. Null for anything the app would not have written. */
export function readChannelRequest(body: string): ChannelRequest | null {
  const [, action, name] = body.trim().match(/^(add|remove) (\S+)$/) ?? []
  const channel = name ? parseChannelLink(name) : null
  return channel && action ? { action: action as ChannelRequest['action'], channel } : null
}

/** Address of the page that tells a handle's channel id. */
export const handleUrl = (handle: string): string =>
  `https://www.youtube.com/${encodeURIComponent(handle).replace('%40', '@')}`

/** Channel id in a channel's own page. */
export function channelIdFromPage(html: string): string | null {
  const id = html.match(
    /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/([\w-]+)"/,
  )?.[1]
  return id && CHANNEL_ID.test(id) ? id : null
}

/** Channel name in its feed. */
export function channelNameFromFeed(xml: string): string | null {
  const name = xml.match(/<author>\s*<name>([^<]*)<\/name>/)?.[1]
  return name ? plainTitle(name, MAX_NAME) : null
}

type Channel = CurationConfig['channels'][number]

/** The config file's text with other channels. Everything outside the list stays as it is. */
function writeChannels(text: string, channels: readonly Channel[]): string {
  // The way Prettier writes it, since the pull request is checked for that.
  const line = ({ name, channelId, enabled }: Channel) => {
    const fields = [
      `"name": ${JSON.stringify(name)}`,
      `"channelId": "${channelId}"`,
      `"enabled": ${enabled}`,
    ]
    const short = `    { ${fields.join(', ')} }`
    return short.length <= MAX_LINE ? short : `    {\n      ${fields.join(',\n      ')}\n    }`
  }
  const list = channels.length > 0 ? `[\n${channels.map(line).join(',\n')}\n  ]` : '[]'
  const written = text.replace(/("channels": )\[[^\]]*\]/, (_, key: string) => key + list)
  if (written === text) throw new Error('the config file did not change')
  return written
}

/** Starts following a channel. Throws when it is followed already. */
export function addChannel(text: string, id: string, name: string): string {
  const { channels } = JSON.parse(text) as CurationConfig
  const known = channels.find((c) => c.channelId === id)
  if (known?.enabled) throw new Error(`${known.name} is followed already`)
  return writeChannels(text, [
    ...channels.filter((c) => c !== known),
    { name, channelId: id, enabled: true },
  ])
}

/** Stops following a channel. Throws when it is not on the list. */
export function removeChannel(text: string, id: string): string {
  const { channels } = JSON.parse(text) as CurationConfig
  const kept = channels.filter((c) => c.channelId !== id)
  if (kept.length === channels.length) throw new Error('that channel is not followed')
  return writeChannels(text, kept)
}
