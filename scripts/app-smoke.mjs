// Drives the installed debug app on a virtual phone (CI only) through the WebView's debug port.
// Checks what the website's tests cannot: the engine, network and storage inside the WebView.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const APP = 'io.github.mert.chesscoach'
const adb = (...args) =>
  execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function open() {
  adb('shell', 'am', 'start', '-W', '-n', `${APP}/.MainActivity`)
  for (let i = 0; i < 40; i++) {
    await sleep(1000)
    try {
      const pid = adb('shell', 'pidof', APP).trim()
      adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`)
      const pages = await (await fetch('http://127.0.0.1:9222/json')).json()
      const page = pages.find((p) => p.type === 'page' && p.url.startsWith('https://localhost'))
      if (page) return connect(page.webSocketDebuggerUrl)
    } catch {
      // The app is still starting.
    }
  }
  throw new Error('WebView did not open')
}

async function connect(url) {
  const socket = new WebSocket(url)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve)
    socket.addEventListener('error', () => reject(new Error('debug socket failed')))
  })
  // The page only sees "Failed to fetch"; the browser's own events say why.
  socket.addEventListener('message', (event) => {
    const { method, params } = JSON.parse(event.data)
    if (method === 'Network.loadingFailed') {
      console.log(
        `     network: ${params.errorText} ${JSON.stringify(params.corsErrorStatus ?? {})}`,
      )
    }
  })
  socket.send(JSON.stringify({ id: 0, method: 'Network.enable' }))
  let id = 0
  return (expression) =>
    new Promise((resolve, reject) => {
      const mine = ++id
      const onMessage = (event) => {
        const reply = JSON.parse(event.data)
        if (reply.id !== mine) return
        socket.removeEventListener('message', onMessage)
        const failure = reply.error ?? reply.result.exceptionDetails
        if (failure) reject(new Error(JSON.stringify(failure).slice(0, 600)))
        else resolve(reply.result.result.value)
      }
      socket.addEventListener('message', onMessage)
      socket.send(
        JSON.stringify({
          id: mine,
          method: 'Runtime.evaluate',
          // Counts as a tap: Android's back button skips history entries made without one.
          params: { expression, awaitPromise: true, returnByValue: true, userGesture: true },
        }),
      )
    })
}

function screenshot(name) {
  writeFileSync(
    name,
    execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 }),
  )
}

const failures = []
async function check(name, run) {
  try {
    console.log(`ok   ${name}: ${JSON.stringify(await run())}`)
  } catch (error) {
    failures.push(name)
    console.log(`FAIL ${name}: ${error.message}`)
  }
}
function must(value, message) {
  if (!value) throw new Error(message)
  return value
}

let page = await open()
await sleep(4000)
screenshot('phone-start.png')
// A fresh virtual phone may still be connecting to its network.
for (let i = 0; i < 15; i++) {
  try {
    adb('shell', 'ping', '-c', '1', '-W', '2', 'lichess.org')
    break
  } catch {
    await sleep(2000)
  }
}

await check('screen', async () =>
  must(await page(`document.getElementById('root').innerText.slice(0, 80)`), 'empty page'),
)
await check('engine', async () =>
  must(
    await page(`new Promise((resolve, reject) => {
      const worker = new Worker('./stockfish/stockfish.js'), start = performance.now()
      setTimeout(() => reject(new Error('engine timeout')), 60000)
      worker.onerror = (e) => reject(new Error(e.message))
      worker.onmessage = (e) => {
        if (e.data === 'uciok') { worker.postMessage('position startpos'); worker.postMessage('go depth 10') }
        if (String(e.data).startsWith('bestmove')) resolve(e.data + ' ' + Math.round(performance.now() - start) + 'ms')
      }
      worker.postMessage('uci')
    })`),
    'no move',
  ),
)
// A blocked cross-origin request rejects; any HTTP status means the WebView may read the answer.
// Chess.com refuses some data-center addresses, GitHub's included. When this computer is refused
// outside the app too, the result says nothing about the app, so it is reported and not failed.
const agent = await page(`navigator.userAgent`)
const direct = await fetch('https://api.chess.com/pub/player/hikaru', {
  headers: { 'User-Agent': agent },
}).then((r) => r.status)
if (direct === 200) {
  await check('chess.com', () =>
    page(`fetch('https://api.chess.com/pub/player/hikaru').then((r) => r.status)`),
  )
} else {
  console.log(`SKIP chess.com: this computer gets ${direct} without the app too`)
}
await check('lichess', () =>
  page(
    `fetch('https://lichess.org/api/games/user/thibault?max=1', { headers: { Accept: 'application/x-ndjson' } }).then((r) => r.status)`,
  ),
)
await check('lessons', async () =>
  must(
    await page(`fetch('./lessons/index.json').then((r) => r.ok && r.json()).then((x) => !!x)`),
    'missing lessons',
  ),
)
await check('back button', async () => {
  const before = await page(`location.hash`)
  await page(`void (location.hash = '#/smoke-back')`)
  await sleep(1500)
  adb('shell', 'input', 'keyevent', '4')
  await sleep(1500)
  const after = await page(`location.hash`)
  must(after === before, `expected ${before}, got ${after}`)
  return after
})
await check('share sheet', async () => {
  await page(`(async () => {
    const { Filesystem, Share } = window.Capacitor.Plugins
    const { uri } = await Filesystem.writeFile({ path: 'smoke.json', data: btoa('{}'), directory: 'CACHE' })
    void Share.share({ files: [uri] }).catch(() => {})
  })()`)
  await sleep(4000)
  const top = adb('shell', 'dumpsys', 'activity', 'activities')
  screenshot('phone-share.png')
  must(/(Chooser|Resolver)Activity/.test(top), 'share sheet did not open')
  adb('shell', 'input', 'keyevent', '4')
  return 'opened'
})
await check('outside links open in the browser', async () => {
  await page(`document.querySelector('a[href*="github.com"]').click()`)
  await sleep(4000)
  const top =
    adb('shell', 'dumpsys', 'activity', 'activities').match(/ResumedActivity.*/)?.[0] ?? ''
  const url = await page(`location.origin`)
  must(url === 'https://localhost' && top && !top.includes(APP), `${url} ${top}`)
  return top.trim()
})
await check('data survives a restart', async () => {
  await page(`new Promise((resolve, reject) => {
    const r = indexedDB.open('smoke', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('s')
    r.onerror = () => reject(r.error)
    r.onsuccess = () => {
      const tx = r.result.transaction('s', 'readwrite')
      tx.objectStore('s').put('kept', 'k')
      tx.oncomplete = () => resolve(true)
    }
  })`)
  await sleep(2000)
  adb('shell', 'am', 'force-stop', APP)
  page = await open()
  const value = await page(`new Promise((resolve) => {
    const r = indexedDB.open('smoke', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('s')
    r.onsuccess = () => {
      const get = r.result.transaction('s').objectStore('s').get('k')
      get.onsuccess = () => resolve(get.result ?? null)
    }
  })`)
  must(value === 'kept', `got ${value}`)
  return value
})

if (failures.length > 0) {
  console.log(`Failed: ${failures.join(', ')}`)
  process.exit(1)
}
process.exit(0)
