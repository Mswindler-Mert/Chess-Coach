;(function () {
  const bridge = globalThis.ChessCoachBridge
  if (!bridge) return

  const BUTTON_HOST_ID = 'chess-coach-bridge-host'
  const STORAGE_KEYS = ['appBaseUrl', 'customUsername']
  const dismissedGames = new Set()
  let lastUrl = location.href

  function isElementVisible(el) {
    if (!el || !(el instanceof Element)) return false
    const style = window.getComputedStyle(el)
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false
    }
    const rect = el.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
  }

  /**
   * Fair-play guard: returns true if ANY active-game control (Resign / Abort / Draw offer)
   * is visible on the page. When true, the extension strictly refuses all action.
   */
  function hasActiveGameControls() {
    const selectors = [
      'button[data-cy="resign-button"]',
      '.resign-button-component',
      'button[data-cy="abort-button"]',
      '.abort-button-component',
      'button[data-cy="draw-button"]',
      '.draw-button-component',
    ]
    for (const selector of selectors) {
      const nodes = document.querySelectorAll(selector)
      for (const el of nodes) {
        if (isElementVisible(el)) return true
      }
    }

    const buttons = document.querySelectorAll('button')
    for (const btn of buttons) {
      if (!isElementVisible(btn)) continue
      const label =
        `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''} ${btn.textContent || ''}`
          .trim()
          .toLowerCase()
      if (/^(resign|abort|offer draw|terk et|iptal et|beraberlik teklif et)$/.test(label)) {
        return true
      }
    }
    return false
  }

  function hasFinishedGameIndicators() {
    const finishedSelectors = [
      '.game-over-modal-container',
      '.game-over-header-component',
      '.game-over-message-component',
      '[data-cy="game-over-modal"]',
      '.modal-game-over-component',
      '.game-over-banner-component',
      '.game-review-buttons-component',
      '.game-over-buttons-component',
      '[data-cy="game-over-review-button"]',
      '[data-cy="rematch-button"]',
      '[data-cy="new-game-button"]',
      '.game-result-component',
      '[data-cy="move-list-game-result"]',
      '.result-component',
    ]
    for (const selector of finishedSelectors) {
      const nodes = document.querySelectorAll(selector)
      for (const el of nodes) {
        if (isElementVisible(el)) return true
      }
    }

    const moveList = document.querySelector('wc-simple-move-list, .move-list-wrapper')
    if (moveList) {
      const text = (moveList.textContent || '').trim()
      if (/(?:^|\s)(1-0|0-1|1\/2-1\/2)\s*$/.test(text)) return true
    }
    return false
  }

  function getSafetyStatus() {
    return bridge.evaluateGamePageSafety({
      url: location.href,
      hasActiveControls: hasActiveGameControls(),
      hasFinishedIndicator: hasFinishedGameIndicators(),
    })
  }

  function detectLoggedInUsername() {
    const selectors = [
      '[data-user-username]',
      '.home-username-link',
      '#user-popover-trigger [data-username]',
      'a.nav-user-link[href*="/member/"]',
    ]
    for (const sel of selectors) {
      const el = document.querySelector(sel)
      if (!el) continue
      const attr = el.getAttribute('data-user-username') || el.getAttribute('data-username')
      if (attr && attr.trim()) return attr.trim()
      const href = el.getAttribute('href') || ''
      const m = href.match(/\/member\/([^/?#]+)/i)
      if (m && m[1]) return m[1]
      const text = (el.textContent || '').trim()
      if (text && /^[a-z0-9_-]{3,25}$/i.test(text)) return text
    }
    return ''
  }

  function readPlayerFromBar(bar) {
    if (!bar) return null
    const userEl =
      bar.querySelector('.user-username-component') ||
      bar.querySelector('[data-test-element="user-tagline-username"]') ||
      bar.querySelector('a[href*="/member/"]')
    const ratingEl =
      bar.querySelector('.user-tagline-rating') || bar.querySelector('[class*="rating"]')
    const username = (userEl && userEl.textContent ? userEl.textContent : '').trim()
    const ratingText = (ratingEl && ratingEl.textContent ? ratingEl.textContent : '').replace(
      /[^\d]/g,
      '',
    )
    if (!username) return null
    return { username, rating: ratingText ? Number(ratingText) : 0 }
  }

  function detectPlayers() {
    const topBar = document.querySelector('#board-layout-player-top, .player-top')
    const bottomBar = document.querySelector('#board-layout-player-bottom, .player-bottom')
    const top = readPlayerFromBar(topBar)
    const bottom = readPlayerFromBar(bottomBar)
    const board = document.querySelector('wc-chess-board, .board')
    const isFlipped = Boolean(
      board && (board.classList.contains('flipped') || board.getAttribute('flipped') === 'true'),
    )
    if (!top && !bottom) return null
    return {
      white: isFlipped ? top : bottom,
      black: isFlipped ? bottom : top,
    }
  }

  function readDomMoves() {
    const container = document.querySelector('wc-simple-move-list, .move-list-wrapper')
    if (!container) return []
    const root = container.shadowRoot || container
    const nodes = root.querySelectorAll('[data-ply], .node')
    const moves = []
    for (const node of nodes) {
      let text = ''
      for (const child of node.childNodes) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          const fig = child.getAttribute('data-figurine')
          if (fig) text += fig
          else text += child.textContent || ''
        } else if (child.nodeType === Node.TEXT_NODE) {
          text += child.textContent || ''
        }
      }
      const san = text.replace(/\s+/g, '').trim()
      if (san && !/^\d+\.+$/.test(san) && !bridge.FINISHED_RESULTS.has(san)) {
        moves.push(san)
      }
    }
    return moves
  }

  function detectDomResult() {
    const resultEl = document.querySelector(
      '.game-result-component, [data-cy="move-list-game-result"], .result-component',
    )
    const text = (resultEl && resultEl.textContent ? resultEl.textContent : '').trim()
    if (bridge.FINISHED_RESULTS.has(text)) return text
    const moveList = document.querySelector('wc-simple-move-list, .move-list-wrapper')
    const mlText = (moveList && moveList.textContent ? moveList.textContent : '').trim()
    const match = mlText.match(/(1-0|0-1|1\/2-1\/2)\s*$/)
    return match ? match[1] : ''
  }

  function readOpenSharePgn() {
    const ta = document.querySelector(
      '.share-menu-tab-pgn-textarea, textarea[aria-label*="PGN" i], textarea[name="pgn"]',
    )
    const val = ta && 'value' in ta ? String(ta.value || '').trim() : ''
    return val.includes('[Result "') ? val : ''
  }

  async function fetchFinishedCallback(gameInfo) {
    if (!gameInfo || (gameInfo.kind !== 'live' && gameInfo.kind !== 'daily')) return null
    try {
      const res = await fetch(
        `https://www.chess.com/callback/${gameInfo.kind}/game/${gameInfo.gameId}`,
        { credentials: 'include' },
      )
      if (!res.ok) return null
      const data = await res.json()
      if (!bridge.isFinishedCallbackPayload(data)) {
        // Explicit safety signal if Chess.com callback says game is still ongoing.
        if (data && data.game && data.game.isFinished === false) {
          return { liveBlocked: true }
        }
        return null
      }
      return {
        tcn: data.game.moveList || '',
        timestamps: data.game.moveTimestamps || '',
        headers: data.game.pgnHeaders || null,
      }
    } catch {
      return null
    }
  }

  function getSettings() {
    return new Promise((resolve) => {
      if (!chrome || !chrome.storage || !chrome.storage.local) {
        resolve({ appBaseUrl: bridge.DEFAULT_APP_URL, customUsername: '' })
        return
      }
      chrome.storage.local.get(STORAGE_KEYS, (items) => {
        resolve({
          appBaseUrl: items.appBaseUrl || bridge.DEFAULT_APP_URL,
          customUsername: items.customUsername || '',
        })
      })
    })
  }

  async function extractAndBuildImportUrl() {
    const status = getSafetyStatus()
    if (status.state !== 'finished' || !status.gameInfo) {
      return {
        ok: false,
        reason: status.state === 'live-active' ? 'live-game-blocked' : 'not-finished',
      }
    }

    const { gameInfo } = status
    const settings = await getSettings()
    const detectedUser = detectLoggedInUsername()
    const players = detectPlayers()

    const callbackData = await fetchFinishedCallback(gameInfo)
    if (callbackData && callbackData.liveBlocked) {
      return { ok: false, reason: 'live-game-blocked' }
    }

    // Re-check DOM safety after async fetch in case a rematch started.
    if (hasActiveGameControls()) {
      return { ok: false, reason: 'live-game-blocked' }
    }

    const whiteName = callbackData?.headers?.White || players?.white?.username || ''
    const blackName = callbackData?.headers?.Black || players?.black?.username || ''
    let username = settings.customUsername.trim() || detectedUser
    if (
      !username &&
      whiteName &&
      blackName &&
      detectedUser &&
      (whiteName.toLowerCase() === detectedUser.toLowerCase() ||
        blackName.toLowerCase() === detectedUser.toLowerCase())
    ) {
      username = detectedUser
    }

    let pgn = readOpenSharePgn()
    if (!pgn && !callbackData?.tcn) {
      const domMoves = readDomMoves()
      const domResult = detectDomResult()
      if (domMoves.length > 0 && domResult) {
        pgn = bridge.buildDomPgn({
          whiteName,
          blackName,
          whiteRating: players?.white?.rating,
          blackRating: players?.black?.rating,
          result: domResult,
          moves: domMoves,
          url: gameInfo.canonicalUrl,
        })
      }
    }

    const importUrl = bridge.buildChessCoachImportUrl({
      appBaseUrl: settings.appBaseUrl,
      gameId: gameInfo.gameId,
      url: gameInfo.canonicalUrl,
      username,
      pgn,
      tcn: callbackData?.tcn,
      headers: callbackData?.headers,
      timestamps: callbackData?.timestamps,
      analyze: true,
    })

    return { ok: true, importUrl, gameId: gameInfo.gameId }
  }

  function removeFloatingButton() {
    const existing = document.getElementById(BUTTON_HOST_ID)
    if (existing) existing.remove()
  }

  function renderFloatingButton(gameInfo) {
    if (dismissedGames.has(gameInfo.gameId)) return
    let host = document.getElementById(BUTTON_HOST_ID)
    if (host) {
      if (host.dataset.gameId === gameInfo.gameId) return
      host.remove()
    }

    host = document.createElement('div')
    host.id = BUTTON_HOST_ID
    host.dataset.gameId = gameInfo.gameId
    Object.assign(host.style, {
      position: 'fixed',
      right: '18px',
      bottom: '18px',
      zIndex: '2147483640',
      display: 'flex',
      alignItems: 'center',
      gap: '4px',
      background: '#0f172a',
      border: '1px solid #059669',
      borderRadius: '9999px',
      padding: '4px 6px 4px 12px',
      boxShadow: '0 10px 25px rgba(0, 0, 0, 0.45)',
      fontFamily: 'system-ui, -apple-system, sans-serif',
    })

    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = "♞ Chess-Coach'ta Analiz Et"
    Object.assign(btn.style, {
      background: '#059669',
      color: '#ffffff',
      border: 'none',
      borderRadius: '9999px',
      padding: '7px 14px',
      fontSize: '13px',
      fontWeight: '600',
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      lineHeight: '1.2',
    })

    btn.addEventListener('click', async () => {
      const origText = btn.textContent
      btn.disabled = true
      btn.textContent = '♞ Hazırlanıyor…'
      try {
        const res = await extractAndBuildImportUrl()
        if (res.ok && res.importUrl) {
          window.open(res.importUrl, '_blank', 'noopener,noreferrer')
        } else {
          btn.textContent =
            res.reason === 'live-game-blocked' ? '🛡️ Canlı maçta devre dışı' : 'Maç bitmemiş'
          setTimeout(() => {
            btn.textContent = origText
          }, 2200)
        }
      } finally {
        btn.disabled = false
        if (btn.textContent === '♞ Hazırlanıyor…') btn.textContent = origText
      }
    })

    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.title = 'Kapat'
    closeBtn.setAttribute('aria-label', 'Kapat')
    closeBtn.textContent = '×'
    Object.assign(closeBtn.style, {
      background: 'transparent',
      color: '#94a3b8',
      border: 'none',
      borderRadius: '9999px',
      width: '26px',
      height: '26px',
      fontSize: '16px',
      cursor: 'pointer',
      lineHeight: '1',
    })
    closeBtn.addEventListener('click', () => {
      dismissedGames.add(gameInfo.gameId)
      removeFloatingButton()
    })

    host.appendChild(btn)
    host.appendChild(closeBtn)
    document.body.appendChild(host)
  }

  function syncUi() {
    if (location.href !== lastUrl) {
      lastUrl = location.href
      removeFloatingButton()
    }
    const status = getSafetyStatus()
    if (status.state === 'finished' && status.gameInfo) {
      renderFloatingButton(status.gameInfo)
    } else {
      removeFloatingButton()
    }
  }

  if (chrome && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || typeof message !== 'object') return false
      if (message.type === 'GET_STATUS') {
        const status = getSafetyStatus()
        sendResponse({
          state: status.state,
          gameInfo: status.gameInfo,
          players: status.state === 'finished' ? detectPlayers() : null,
          detectedUsername: detectLoggedInUsername(),
        })
        return false
      }
      if (message.type === 'EXTRACT_AND_GET_URL') {
        void extractAndBuildImportUrl().then(sendResponse)
        return true
      }
      return false
    })
  }

  // Lightweight observer + SPA URL watcher; immediately removes button if a live game begins.
  let timer = null
  const scheduleSync = () => {
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      syncUi()
    }, 350)
  }

  const observer = new MutationObserver(scheduleSync)
  observer.observe(document.body, { childList: true, subtree: true })
  window.addEventListener('popstate', syncUi)
  setInterval(syncUi, 1500)
  syncUi()
})()
