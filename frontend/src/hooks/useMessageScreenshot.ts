import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { copyElementAsPngToClipboard } from '@/lib/messageScreenshot'
import { toast } from '@/lib/toast'

/**
 * "Copy screenshot" behaviour for a message action bar / context menu.
 *
 * `copyScreenshot` takes any element inside the message (the clicked button,
 * or the card root from a context menu) and captures the nearest
 * `[data-message-id]` ancestor. Clipboard writes that the browser refuses
 * fall back to a PNG download inside `copyElementAsPngToClipboard`.
 */
export function useMessageScreenshot() {
  const { t } = useTranslation('chat')
  const [screenshotBusy, setScreenshotBusy] = useState(false)
  const [screenshotDone, setScreenshotDone] = useState(false)
  const busyRef = useRef(false)
  const doneTimerRef = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(doneTimerRef.current), [])

  const copyScreenshot = useCallback(
    async (from: HTMLElement | null) => {
      if (busyRef.current || !from) return
      const target = from.closest('[data-message-id]') as HTMLElement | null
      if (!target) return

      busyRef.current = true
      setScreenshotBusy(true)
      try {
        const result = await copyElementAsPngToClipboard(target)
        if (result === 'clipboard') {
          toast.success(t('messageActions.screenshotCopied'))
        } else {
          toast.warning(t('messageActions.screenshotDownloaded'))
        }
        setScreenshotDone(true)
        window.clearTimeout(doneTimerRef.current)
        doneTimerRef.current = window.setTimeout(() => setScreenshotDone(false), 1500)
      } catch (error) {
        console.error('[Lumiverse] Failed to capture message screenshot:', error)
        toast.error(t('messageActions.screenshotFailed'))
      } finally {
        busyRef.current = false
        setScreenshotBusy(false)
      }
    },
    [t],
  )

  return { screenshotBusy, screenshotDone, copyScreenshot }
}
