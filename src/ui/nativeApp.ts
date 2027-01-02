import { openSharedVideo } from './sharedVideo'

/** True only in the Android build (`vite build --mode capacitor`); the website drops this code. */
export const isNativeApp = import.meta.env.MODE === 'capacitor'

/**
 * The Android back button walks back through the pages and leaves the app from the first one;
 * a link shared to the app opens the lesson request.
 */
export async function initNativeApp(): Promise<void> {
  if (!isNativeApp) return
  const { App } = await import('@capacitor/app')
  await App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back()
    else void App.minimizeApp()
  })
  // Also gets the share that started the app: Capacitor keeps it until someone listens.
  await App.addListener('appUrlOpen', ({ url }) => void openSharedVideo(url))
}

/**
 * Give a file to the user: a download on the website, the share sheet in the Android app
 * (a WebView ignores `<a download>`). Returns false when the user closed the share sheet.
 */
export async function saveFile(blob: Blob, name: string): Promise<boolean> {
  if (isNativeApp) return shareFile(blob, name)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}

async function shareFile(blob: Blob, name: string): Promise<boolean> {
  const [{ Directory, Filesystem }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ])
  const { uri } = await Filesystem.writeFile({
    path: name,
    data: await toBase64(blob),
    directory: Directory.Cache,
  })
  try {
    await Share.share({ files: [uri] })
    return true
  } catch (error) {
    if (error instanceof Error && /cancel/i.test(error.message)) return false
    throw error
  }
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      const text = reader.result as string
      resolve(text.slice(text.indexOf(',') + 1))
    })
    reader.addEventListener('error', () => reject(reader.error ?? new Error('read failed')))
    reader.readAsDataURL(blob)
  })
}
