import type { CaptureNode } from 'html-to-image'
import { copyPngBlobToClipboard } from '@/lib/clipboard'
import { triggerBlobDownload } from '@/lib/downloads'

/**
 * Elements that must never appear in a message screenshot: the hover action
 * bars themselves, swipe navigation, and anything else explicitly marked
 * with `data-screenshot-exclude`.
 */
const EXCLUDED_SELECTORS = [
  '[data-screenshot-exclude]',
  '[data-component="BubbleActions"]',
  '[data-component="SwipeControls"]',
] as const

/** A transparent 1x1 GIF used in place of images that fail to load/embed. */
const IMAGE_PLACEHOLDER =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

/**
 * Safari caps canvas backing stores at roughly 16.7M pixels (4096x4096), far
 * below desktop limits. Staying under that cap keeps long messages capturable
 * everywhere, at the cost of a slightly lower resolution on desktop.
 */
const MAX_CAPTURE_PIXELS = 16_777_216
const MAX_CAPTURE_EDGE = 8192

function parseColorAlpha(color: string): number | null {
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = color
  const normalized = ctx.fillStyle
  if (normalized.startsWith('#')) return normalized.length === 9 ? parseInt(normalized.slice(7), 16) / 255 : 1
  const match = normalized.match(/rgba?\(([^)]+)\)/)
  if (!match) return null
  // Canvas serializes fillStyle as comma-style rgb()/rgba() (or hex above).
  const parts = match[1].split(',')
  return parts.length === 4 ? Number.parseFloat(parts[3]) : 1
}

/**
 * Message cards are usually translucent glass over the chat background, so a
 * transparent render would leave light text unreadable once pasted elsewhere.
 * Flatten onto the first non-transparent background found walking up from the
 * element (the card itself, then the message list, then the app shell).
 */
function resolveBackdropColor(element: HTMLElement): string | undefined {
  let node: HTMLElement | null = element
  while (node) {
    const color = window.getComputedStyle(node).backgroundColor
    const alpha = parseColorAlpha(color)
    if (alpha !== null && alpha > 0) return color
    node = node.parentElement
  }
  return undefined
}

function capturePixelRatio(width: number, height: number): number {
  const w = Math.max(1, width)
  const h = Math.max(1, height)
  const deviceRatio = Math.min(window.devicePixelRatio || 1, 2)
  const areaRatio = Math.sqrt(MAX_CAPTURE_PIXELS / (w * h))
  const edgeRatio = MAX_CAPTURE_EDGE / Math.max(w, h)
  return Math.min(deviceRatio, areaRatio, edgeRatio)
}

/**
 * Clone-only layout fixes for elements whose shrink-to-fit/flex sizing
 * resolves too narrow inside the SVG snapshot, wrapping text that fits on
 * one line on screen:
 * - `[data-message-meta-pill]` (`#3 · Dec 30, 5:41 PM · 1.2k tok`) is an
 *   inline-flex with `flex-wrap: wrap` + `max-width: 100%`; its segments
 *   stack onto multiple lines in the clone.
 * - `[data-screenshot-nowrap]` (the reasoning toggle's "Thought for 8s"
 *   label) is a flex item that shrinks to its longest word in the clone at
 *   phone widths, dropping the duration onto a second line. Paired with
 *   `[data-screenshot-overflow-visible]` on its container so a borderline
 *   few pixels paint into the padding instead of clipping the seconds.
 * The live UI is untouched.
 */
function applyScreenshotCloneFixes(node: HTMLElement): void {
  if (node.hasAttribute('data-message-meta-pill')) {
    node.style.flexWrap = 'nowrap'
    node.style.maxWidth = 'none'
    node.style.whiteSpace = 'nowrap'
  }
  if (node.hasAttribute('data-screenshot-nowrap')) {
    node.style.whiteSpace = 'nowrap'
    node.style.flexShrink = '0'
  }
  if (node.hasAttribute('data-screenshot-overflow-visible')) {
    node.style.overflow = 'visible'
  }
}

function applyScreenshotCloneFixesOnClone(_original: CaptureNode, copy: CaptureNode): void {
  if (copy instanceof HTMLElement) applyScreenshotCloneFixes(copy)
}

/**
 * Height of the card once excluded chrome (swipe controls, action bars) is
 * removed. The renderer otherwise sizes the canvas to the live card, which
 * leaves an empty band at the bottom where those controls sat — glaring on
 * one-line messages, invisible on long ones. Measured on a detached clone
 * (same width, excluded nodes removed, images decoded first so lazy
 * attachments report their real height); falls back to the live height.
 */
async function measureHeightAfterExclusions(element: HTMLElement): Promise<number> {
  const fallback = element.offsetHeight || element.scrollHeight
  try {
    const clone = element.cloneNode(true) as HTMLElement
    clone.querySelectorAll(EXCLUDED_SELECTORS.join(',')).forEach((node) => node.remove())
    clone
      .querySelectorAll<HTMLElement>('[data-message-meta-pill], [data-screenshot-nowrap], [data-screenshot-overflow-visible]')
      .forEach(applyScreenshotCloneFixes)
    clone.style.width = `${element.offsetWidth}px`
    clone.style.height = 'auto'

    const host = document.createElement('div')
    host.setAttribute('aria-hidden', 'true')
    host.style.cssText =
      `position:fixed;left:-10000px;top:0;width:${element.offsetWidth}px;visibility:hidden;pointer-events:none;`
    host.appendChild(clone)
    document.body.appendChild(host)
    try {
      const pendingImages = Array.from(clone.querySelectorAll('img'))
        .filter((img) => !img.complete)
        .map((img) => img.decode().catch(() => undefined))
      if (pendingImages.length > 0) {
        await Promise.race([
          Promise.allSettled(pendingImages),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ])
      }
      const measured = clone.offsetHeight
      return measured > 0 ? Math.min(measured, fallback || measured) : fallback
    } finally {
      host.remove()
    }
  } catch {
    return fallback
  }
}

/**
 * Renders a message element to a PNG blob with `html-to-image` (loaded lazily
 * so the ~100KB capture code only downloads when the button is first used).
 * Interactive chrome marked for exclusion is left out of the image.
 */
export async function captureElementAsPngBlob(element: HTMLElement): Promise<Blob> {
  const width = element.offsetWidth || element.scrollWidth
  const height = await measureHeightAfterExclusions(element)
  const { toBlob } = await import('html-to-image')
  const blob = await toBlob(element, {
    width,
    height,
    pixelRatio: capturePixelRatio(width, height),
    backgroundColor: resolveBackdropColor(element),
    exclude: [...EXCLUDED_SELECTORS],
    onCloneNode: applyScreenshotCloneFixesOnClone,
    imagePlaceholder: IMAGE_PLACEHOLDER,
    cacheBust: true,
  })
  if (!blob) throw new Error('Screenshot rendering returned no image')
  return blob
}

export type ScreenshotCopyResult = 'clipboard' | 'downloaded'

/**
 * Captures `element` as a PNG and copies it to the clipboard. The capture
 * promise is handed to `ClipboardItem` synchronously (see
 * `copyPngBlobToClipboard`) so Safari keeps the click's user activation.
 * When the clipboard image API is unavailable or rejects the write, falls
 * back to downloading the PNG instead. Capture failures propagate.
 */
export async function copyElementAsPngToClipboard(element: HTMLElement): Promise<ScreenshotCopyResult> {
  const blobPromise = captureElementAsPngBlob(element)
  try {
    await copyPngBlobToClipboard(blobPromise)
    return 'clipboard'
  } catch {
    const blob = await blobPromise
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    await triggerBlobDownload(blob, `lumiverse-message-${stamp}.png`)
    return 'downloaded'
  }
}
