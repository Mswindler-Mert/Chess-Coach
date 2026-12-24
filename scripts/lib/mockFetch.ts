import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * A `fetch` that answers from files, for trying the pipeline without any network:
 *   feed-<list or channel id>.xml, oembed-<video id>.json, gemini-<video id>-<model>.json
 * Anything without a file is a 404; any other address is an error.
 */
export function mockFetch(dir: string, calls: string[] = []): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input)
    calls.push(url.href)
    let file: string
    if (url.host === 'www.youtube.com' && url.pathname === '/feeds/videos.xml') {
      file = `feed-${url.searchParams.get('playlist_id') ?? url.searchParams.get('channel_id')}.xml`
    } else if (url.host === 'www.youtube.com' && url.pathname === '/oembed') {
      file = `oembed-${new URL(url.searchParams.get('url')!).searchParams.get('v')}.json`
    } else if (url.host === 'generativelanguage.googleapis.com') {
      const model = url.pathname.match(/models\/([\w.-]+):generateContent$/)?.[1]
      const video = String(init?.body).match(/watch\?v=([\w-]{11})/)?.[1]
      file = `gemini-${video}-${model}.json`
    } else {
      throw new Error(`mock: unexpected request to ${url.host}`)
    }
    try {
      return new Response(await readFile(join(dir, file), 'utf8'))
    } catch {
      return new Response('', { status: 404 })
    }
  }
}
