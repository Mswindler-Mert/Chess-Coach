import { describe, expect, it } from 'vitest'
import {
  addChannel,
  channelIdFromPage,
  channelNameFromFeed,
  channelRequestUrl,
  handleUrl,
  parseChannelLink,
  readChannelRequest,
  removeChannel,
} from './channels'

const ID = `UC${'x'.repeat(22)}`

describe('channel requests', () => {
  it('reads channels only from YouTube addresses, handles and ids', () => {
    for (const link of [ID, ` https://www.youtube.com/channel/${ID}/videos `]) {
      expect(parseChannelLink(link)).toEqual({ id: ID })
    }
    for (const link of ['@Ünlü.Kanal', 'https://m.youtube.com/@%C3%9Cnl%C3%BC.Kanal?si=x']) {
      expect(parseChannelLink(link)).toEqual({ handle: '@Ünlü.Kanal' })
    }
    for (const link of [
      'https://youtube.com.evil.example/@name',
      'http://youtube.com/@name',
      'https://www.youtube.com/watch?v=abcdefghijk',
      `https://www.youtube.com/${ID}`,
      'https://www.youtube.com/channel/@name',
      'https://www.youtube.com/%E0%A4%A',
      '@a b',
      '',
    ]) {
      expect(parseChannelLink(link)).toBeNull()
    }
  })

  it('survives the way through a GitHub issue', () => {
    for (const request of [
      { action: 'add', channel: { handle: '@Ünlü.Kanal' } },
      { action: 'remove', channel: { id: ID } },
    ] as const) {
      const body = new URL(channelRequestUrl(request)).searchParams.get('body')!
      expect(readChannelRequest(body)).toEqual(request)
    }
    for (const body of ['', `delete ${ID}`, `add ${ID} and more`, `add ${ID}\nadd @other`]) {
      expect(readChannelRequest(body)).toBeNull()
    }
  })

  it('finds the id and the name in what YouTube answers', () => {
    expect(handleUrl('@Ünlü')).toBe('https://www.youtube.com/@%C3%9Cnl%C3%BC')
    const page = `<link rel="canonical" href="https://www.youtube.com/channel/${ID}">`
    expect(channelIdFromPage(page)).toBe(ID)
    expect(channelIdFromPage('<html></html>')).toBeNull()
    expect(channelNameFromFeed('<author>\n  <name>Chess &lt;b&gt;</name>')).toBe('Chess &lt;b&gt;')
    expect(channelNameFromFeed('<feed/>')).toBeNull()
  })

  it('changes only the list of channels', () => {
    const config =
      '{\n  "a": [1],\n  "channels": [\n    { "name": "A", "channelId": "TODO", "enabled": false }\n  ]\n}\n'
    const added = addChannel(config, ID, 'B')
    expect(added).toContain(
      `"enabled": false },\n    { "name": "B", "channelId": "${ID}", "enabled": true }\n  ]`,
    )
    expect(() => addChannel(added, ID, 'B')).toThrow('followed already')
    expect(removeChannel(added, ID)).toBe(config)
    expect(() => removeChannel(config, ID)).toThrow('not followed')
  })
})
