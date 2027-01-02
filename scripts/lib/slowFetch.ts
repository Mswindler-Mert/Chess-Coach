import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'

const KEEP_ALIVE_MS = 30_000

/**
 * A small `fetch` for answers that take minutes. Node's own `fetch` gives up when the headers have not
 * come after 300 seconds, and that limit cannot be changed without adding the `undici` package.
 * `node:https` has no such limit: the caller's `signal` decides. Takes a string body and plain headers.
 */
export const slowFetch: typeof fetch = (input, init = {}) =>
  new Promise((resolve, reject) => {
    const url = new URL(input instanceof Request ? input.url : input)
    const send = url.protocol === 'http:' ? httpRequest : httpsRequest
    const request = send(
      url,
      {
        method: init.method,
        headers: Object.fromEntries(new Headers(init.headers)),
        signal: init.signal ?? undefined,
        // A connection of its own: the shared agent is tuned for quick requests.
        agent: false,
      },
      (answer) => {
        const chunks: Buffer[] = []
        answer.on('data', (chunk: Buffer) => chunks.push(chunk))
        answer.on('error', reject)
        answer.on('end', () =>
          resolve(
            new Response(chunks.length > 0 ? Buffer.concat(chunks) : null, {
              status: answer.statusCode,
            }),
          ),
        )
      },
    )
    // Nothing is sent while the model works; without this a router on the way may forget the connection.
    request.on('socket', (socket) => socket.setKeepAlive(true, KEEP_ALIVE_MS))
    request.on('error', reject)
    request.end(init.body as string | undefined)
  })
