import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'

/** Hands a text to another app, or else copies it. */
export function ShareButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle')
  const area = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (state === 'manual') area.current?.select()
  }, [state])

  async function onShare() {
    // Neither of the two exists on a plain http address.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text })
        return
      } catch (error) {
        // Closed without sending: that was a choice.
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('manual')
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void onShare()}
        className="min-h-11 rounded-xl bg-emerald-600 px-5 font-semibold text-slate-950 transition-colors hover:bg-emerald-500"
      >
        {label}
      </button>
      <p role="status" className="text-sm text-slate-300 empty:hidden">
        {state === 'copied' && t('journey.copied')}
        {state === 'manual' && t('journey.copyYourself')}
      </p>
      {state === 'manual' && (
        <textarea
          ref={area}
          readOnly
          aria-label={label}
          value={text}
          rows={Math.min(12, text.split('\n').length + 1)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200"
        />
      )}
    </>
  )
}
