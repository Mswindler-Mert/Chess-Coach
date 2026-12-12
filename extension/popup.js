;(function () {
  const bridge = globalThis.ChessCoachBridge
  if (!bridge) return

  const card = document.getElementById('status-card')
  const statusTitle = document.getElementById('status-title')
  const statusDesc = document.getElementById('status-desc')
  const gameMeta = document.getElementById('game-meta')
  const analyzeBtn = document.getElementById('analyze-btn')
  const presetSelect = document.getElementById('preset-select')
  const customUrlField = document.getElementById('custom-url-field')
  const customUrlInput = document.getElementById('custom-url-input')
  const usernameInput = document.getElementById('username-input')
  const savedHint = document.getElementById('saved-hint')
  const customUrlError = document.getElementById('custom-url-error')

  let activeTabId = null
  let savedTimer = null

  function flashSaved() {
    savedHint.hidden = false
    clearTimeout(savedTimer)
    savedTimer = setTimeout(() => {
      savedHint.hidden = true
    }, 1500)
  }

  function loadSettings() {
    chrome.storage.local.get(['appBaseUrl', 'customUsername'], (items) => {
      const currentUrl = bridge.normalizeAppBaseUrl(items.appBaseUrl)
      if (currentUrl === bridge.DEFAULT_APP_URL || currentUrl === bridge.LOCAL_APP_URL) {
        presetSelect.value = currentUrl
        customUrlField.hidden = true
      } else {
        presetSelect.value = 'custom'
        customUrlField.hidden = false
        customUrlInput.value = currentUrl
      }
      usernameInput.value = items.customUsername || ''
    })
  }

  presetSelect.addEventListener('change', () => {
    if (presetSelect.value === 'custom') {
      customUrlField.hidden = false
      customUrlInput.focus()
      return
    }
    customUrlField.hidden = true
    chrome.storage.local.set({ appBaseUrl: presetSelect.value }, flashSaved)
  })

  customUrlInput.addEventListener('change', () => {
    customUrlError.hidden = bridge.isAllowedAppBaseUrl(customUrlInput.value.trim())
    const val = bridge.normalizeAppBaseUrl(customUrlInput.value)
    customUrlInput.value = val
    chrome.storage.local.set({ appBaseUrl: val }, flashSaved)
  })

  usernameInput.addEventListener('change', () => {
    chrome.storage.local.set({ customUsername: usernameInput.value.trim() }, flashSaved)
  })

  function setStatus({ mode, title, desc, meta, canAnalyze }) {
    card.classList.remove('is-live', 'is-finished')
    if (mode === 'live') card.classList.add('is-live')
    if (mode === 'finished') card.classList.add('is-finished')
    statusTitle.textContent = title
    statusDesc.textContent = desc
    if (meta) {
      gameMeta.textContent = meta
      gameMeta.hidden = false
    } else {
      gameMeta.hidden = true
    }
    analyzeBtn.disabled = !canAnalyze
  }

  function formatMeta(status) {
    const parts = []
    if (status.gameInfo) parts.push(`#${status.gameInfo.gameId}`)
    if (status.players?.white && status.players?.black) {
      parts.push(`${status.players.white.username} vs ${status.players.black.username}`)
    }
    return parts.join(' · ')
  }

  async function inspectCurrentTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab || !tab.id || !tab.url) {
      setStatus({
        mode: 'idle',
        title: 'Aktif sekme okunamadı',
        desc: 'Bitmiş bir Chess.com maçı sekmesinde ikonu açın.',
        canAnalyze: false,
      })
      return
    }
    activeTabId = tab.id

    const urlInfo = bridge.parseChessComGameUrl(tab.url)
    if (!urlInfo) {
      setStatus({
        mode: 'idle',
        title: 'Chess.com maç sayfası değil',
        desc: 'Bitmiş bir Chess.com maçı açın (/game/live/... veya /game/daily/...).',
        canAnalyze: false,
      })
      return
    }

    chrome.tabs.sendMessage(tab.id, { type: 'GET_STATUS' }, (response) => {
      if (chrome.runtime.lastError || !response) {
        setStatus({
          mode: 'idle',
          title: 'Sayfa yenilenmesi gerekiyor',
          desc: 'Eklenti yüklendikten sonra açılan sekmelerde otomatik çalışır. Bu sekmeyi yenileyin.',
          canAnalyze: false,
        })
        return
      }

      if (response.state === 'live-active') {
        setStatus({
          mode: 'live',
          title: '🛡️ Canlı Maç — Fair Play Koruması Aktif',
          desc: 'Aktif maç sırasında eklenti tamamen devre dışıdır. Maç bittiğinde analiz butonu açılır.',
          canAnalyze: false,
        })
        return
      }

      if (response.state === 'finished') {
        setStatus({
          mode: 'finished',
          title: 'Bitmiş Maç Algılandı',
          desc: 'Maç ID ve PGN bilgisi Chess-Coach Stockfish analizine gönderilmeye hazır.',
          meta: formatMeta(response),
          canAnalyze: true,
        })
        return
      }

      setStatus({
        mode: 'idle',
        title: 'Maçın Bitmesi Bekleniyor',
        desc: 'Güvenlik gereği yalnızca sonucu kesinleşmiş bitmiş maçlar aktarılır.',
        canAnalyze: false,
      })
    })
  }

  analyzeBtn.addEventListener('click', () => {
    if (!activeTabId) return
    analyzeBtn.disabled = true
    analyzeBtn.textContent = '♞ Hazırlanıyor…'

    chrome.tabs.sendMessage(activeTabId, { type: 'EXTRACT_AND_GET_URL' }, (res) => {
      if (chrome.runtime.lastError || !res || !res.ok || !res.importUrl) {
        analyzeBtn.textContent = "♟️ Chess-Coach'ta Analiz Et"
        setStatus({
          mode: res && res.reason === 'live-game-blocked' ? 'live' : 'idle',
          title:
            res && res.reason === 'live-game-blocked'
              ? '🛡️ Canlı Maç Engellendi'
              : 'Maç Aktarılamadı',
          desc:
            res && res.reason === 'live-game-blocked'
              ? 'Bu maç hâlâ aktif görünüyor. Fair Play gereği yalnızca bitmiş maçlar açılır.'
              : 'Maç verisi alınamadı. Sayfayı yenileyip tekrar deneyin.',
          canAnalyze: false,
        })
        return
      }

      chrome.tabs.create({ url: res.importUrl })
      window.close()
    })
  })

  loadSettings()
  void inspectCurrentTab()
})()
