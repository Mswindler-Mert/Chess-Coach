// Drives the installed debug app on a virtual phone (CI only) through the WebView's debug port.
// Checks what the website's tests cannot: the engine, network and storage inside the WebView.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const APP = 'app.chesscoach.android'
const adb = (...args) =>
  execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const start = () => adb('shell', 'am', 'start', '-W', '-n', `${APP}/.MainActivity`)

async function open() {
  start()
  return attach()
}

/** Connects to the WebView of the running app. */
async function attach() {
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

// YouTube → Share → Chess-Coach. The link is passed with `-p`, so Android has to match the filter.
const share = (text, ...flags) =>
  adb(
    'shell',
    'am',
    'start',
    '-W',
    '-a',
    'android.intent.action.SEND',
    '-t',
    'text/plain',
    '-p',
    APP,
    '--es',
    'android.intent.extra.TEXT',
    `'${text}'`,
    ...flags,
  )
const USER = 'coachsmoketest'
const input = `document.querySelector('input[placeholder^="https://youtu.be"]')`
const shown = () => page(`[location.hash, ${input}?.value ?? null]`)
// Being in the page is not enough: a screen that is still loading keeps the old one hidden.
const seen = (selector) =>
  `[...document.querySelectorAll('${selector}')].filter((e) => e.checkVisibility()).length`
/** The virtual phone paints a few frames behind the page. */
async function snap(name) {
  await sleep(3000)
  screenshot(name)
}

/** Waits for the page expression to turn truthy; the screens load their data first. */
async function until(expression, what, seconds = 20) {
  for (let i = 0; i < seconds * 2; i++) {
    const value = await page(expression)
    if (value) return value
    await sleep(500)
  }
  throw new Error(
    `no ${what}: ${await page(`location.hash + ' ' + document.body.innerText.slice(0, 200)`)}`,
  )
}
async function go(hash, expression, what) {
  await page(`void (location.hash = ${JSON.stringify(hash)})`)
  return until(expression, what)
}
const board = `${seen('[data-square]')} >= 64`
const lessonCard = `${seen('.ph-lesson-title')} && document.querySelector('.ph-lesson-title').innerText`

await check('only plain text can be shared to the app', async () => {
  const targets = (type) =>
    adb(
      'shell',
      'cmd',
      'package',
      'query-activities',
      '--brief',
      '-a',
      'android.intent.action.SEND',
      '-t',
      type,
    ).includes(APP)
  must(targets('text/plain') && !targets('image/png'), 'wrong share filter')
  return 'ok'
})
start()
// An account, as if the user had entered a name; sharing asks for one first.
await page(`new Promise((resolve, reject) => {
  const r = indexedDB.open('chess-coach')
  r.onerror = () => reject(r.error)
  r.onsuccess = () => {
    const tx = r.result.transaction('settings', 'readwrite')
    tx.objectStore('settings').put({ key: 'lastUsername', value: '${USER}' })
    tx.oncomplete = () => { r.result.close(); resolve(true) }
  }
})`)
await check('a shared video starts the app on the request', async () => {
  adb('shell', 'am', 'force-stop', APP)
  share('A trap in the opening https://youtu.be/smokeTest01?si=abc')
  page = await attach()
  await until(
    `${input}?.checkVisibility() && ${input}.value === 'https://youtu.be/smokeTest01'`,
    'filled request',
  )
  await snap('phone-shared.png')
  return shown()
})
await check('a video shared while the app runs replaces it', async () => {
  share('https://youtube.com/shorts/smokeTest02')
  await until(`${input}?.value === 'https://youtu.be/smokeTest02'`, 'second request')
  return shown()
})
await check('other shared text changes nothing', async () => {
  const before = JSON.stringify(await shown())
  share('just some words, not a link')
  share('https://example.com/watch?v=smokeTest03')
  await sleep(3000)
  const after = JSON.stringify(await shown())
  must(after === before, `expected ${before}, got ${after}`)
  return after
})
await check('the request opens GitHub in the browser', async () => {
  await page(`${input}.form.querySelector('button').click()`)
  await sleep(4000)
  const top =
    adb('shell', 'dumpsys', 'activity', 'activities').match(/ResumedActivity.*/)?.[0] ?? ''
  const url = await page(`location.origin`)
  must(url === 'https://localhost' && top && !top.includes(APP), `${url} ${top}`)
  start()
  return top.trim()
})
await check('an old share reopened from Recents is not asked again', async () => {
  adb('shell', 'am', 'force-stop', APP)
  // FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY
  share('https://youtu.be/smokeTest04', '-f', '0x00100000')
  page = await attach()
  await sleep(4000)
  const [hash, value] = await shown()
  must(!hash.includes('videos') && value === null, `${hash} ${value}`)
  return 'home'
})

// What the website publishes after the APK was built.
await check('newest lesson on the first screen', async () => {
  const title = await go(`#/u/${USER}`, lessonCard, 'lesson card')
  await snap('phone-today.png')
  return title
})
await check('lessons and channels are read from the web', async () => {
  await go(`#/u/${USER}/videos?request=smokeTest05`, `${input}?.value`, 'request box')
  return until(
    `caches.keys().then((names) => caches.open(names.find((n) => n.startsWith('site-data-')) ?? 'site-data')).then((c) => c.keys()).then((keys) => {
      const urls = keys.map((k) => k.url)
      return urls.some((u) => u.endsWith('/Chess-Coach/lessons/index.json')) &&
        urls.some((u) => u.endsWith('/config/video-lessons.json')) && urls.length
    })`,
    'kept copies',
  )
})
const screens = async (prefix) => {
  await go(`#/u/${USER}/videos/club-scotch-plan`, board, 'opening plan lesson')
  await snap(`${prefix}-plan.png`)
  // Leave the lesson first, so the next board cannot be the old one.
  await go(`#/u/${USER}`, lessonCard, 'lesson card')
  await go(`#/u/${USER}/pack`, board, 'Lichess puzzle')
  await snap(`${prefix}-pack.png`)
  return 'opening plan and Lichess puzzle'
}
await check('lesson and puzzle screens', () => screens('phone'))

await check('starts without a network', async () => {
  adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable')
  try {
    adb('shell', 'am', 'force-stop', APP)
    page = await open()
    await sleep(3000)
    must(
      await page(`fetch('https://lichess.org/api').then(() => false, () => true)`),
      'the phone is still online',
    )
    const title = await go(`#/u/${USER}`, lessonCard, 'lesson card')
    await screens('phone-offline')
    return title
  } finally {
    adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable')
  }
})

if (failures.length > 0) {
  console.log(`Failed: ${failures.join(', ')}`)
  process.exit(1)
}
process.exit(0)
