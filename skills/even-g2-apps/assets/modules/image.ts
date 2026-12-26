// Pictures for the glasses. Copy into src/. Allow 0.5-2 s per container over Bluetooth.
import { SCREEN, type Glasses, type Page } from './glasses'

export interface PictureOptions {
  /** cover fills and crops, contain fits and leaves unlit bars. */
  fit?: 'cover' | 'contain'
  /** Above 1 separates mid-tones. Try 1.3 for photos. */
  contrast?: number
  /** Gray value (0-255) that white becomes. The simulator shows everything from about 150 up at full
   *  brightness, so use 150 for photos to keep highlight detail. Leave at 255 for icons and line art. */
  white?: number
  /** Floyd-Steinberg to the display's 16 levels. For photos, not for icons or text. */
  dither?: boolean
}

/** From a fetch() blob, a file input, or AppImageAsset.base64 with its mimeType. */
export async function loadPicture(from: Blob | { base64: string; mimeType: string }): Promise<ImageBitmap> {
  if (from instanceof Blob) return createImageBitmap(from)
  return createImageBitmap(new Blob([Uint8Array.from(atob(from.base64), c => c.charCodeAt(0))], { type: from.mimeType }))
}

function render(source: ImageBitmap | HTMLCanvasElement, w: number, h: number, { fit = 'cover', contrast = 1, white = 255, dither = false }: PictureOptions): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#000' // black is unlit
  ctx.fillRect(0, 0, w, h)
  const scale = Math[fit === 'cover' ? 'max' : 'min'](w / source.width, h / source.height)
  const [dw, dh] = [source.width * scale, source.height * scale]
  ctx.drawImage(source, (w - dw) / 2, (h - dh) / 2, dw, dh)
  const image = ctx.getImageData(0, 0, w, h)
  const gray = new Float32Array(w * h)
  for (let i = 0; i < gray.length; i++) {
    const [r, g, b] = image.data.subarray(i * 4, i * 4 + 3)
    gray[i] = Math.min(255, Math.max(0, (0.299 * r + 0.587 * g + 0.114 * b - 128) * contrast + 128)) * (white / 255)
  }
  for (let i = 0; i < gray.length; i++) {
    const level = dither ? Math.min(15, Math.max(0, Math.round(gray[i] / 17))) * 17 : gray[i]
    if (dither) {
      const error = gray[i] - level
      const right = i % w < w - 1
      if (right) gray[i + 1] += (error * 7) / 16
      if (i + w < gray.length) {
        if (i % w) gray[i + w - 1] += (error * 3) / 16
        gray[i + w] += (error * 5) / 16
        if (right) gray[i + w + 1] += error / 16
      }
    }
    image.data.set([level, level, level, 255], i * 4)
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

const toBytes = (canvas: HTMLCanvasElement) => new Promise<Uint8Array>((resolve, reject) => {
  canvas.toBlob(blob => (blob ? blob.arrayBuffer().then(b => resolve(new Uint8Array(b)), reject) : reject(new Error('PNG encoding failed'))), 'image/png')
})

/** PNG bytes for Glasses.setImage. Pass the container's exact size. */
export function toPng(source: ImageBitmap | HTMLCanvasElement, w: number, h: number, options: PictureOptions = {}): Promise<Uint8Array> {
  return toBytes(render(source, w, h, options))
}

// The largest container is 288x144, so four of them cover the display exactly.
const TILE = { w: 288, h: 144 }
const TILES = [0, 1, 2, 3].map(i => ({ kind: 'image' as const, name: `tile${i}`, x: (i % 2) * TILE.w, y: Math.floor(i / 2) * TILE.h, ...TILE }))

/** Images cannot take input, so a blank text box behind them does. */
export function fullScreenPage(menu?: Page['menu']): Page {
  return { boxes: [{ kind: 'text', name: 'input', x: 0, y: 0, w: SCREEN.width, h: SCREEN.height, text: ' ', capture: true }, ...TILES], menu }
}

/** Call after showing fullScreenPage(). Tiles appear one by one. */
export async function sendFullScreen(glasses: Glasses, source: ImageBitmap | HTMLCanvasElement, options: PictureOptions = {}): Promise<void> {
  const whole = render(source, SCREEN.width, SCREEN.height, options)
  for (const { name, x, y, w, h } of TILES) {
    const tile = Object.assign(document.createElement('canvas'), { width: w, height: h })
    tile.getContext('2d')!.drawImage(whole, x, y, w, h, 0, 0, w, h)
    await glasses.setImage(name, await toBytes(tile))
  }
}
