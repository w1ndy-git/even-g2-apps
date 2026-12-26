// Microphone capture. Copy into src/. Needs g2-microphone or phone-microphone in app.json.
import { AudioInputSource } from '@evenrealities/even_hub_sdk'
import type { Glasses } from './glasses'

/** 16 kHz, signed 16-bit little-endian, mono. */
export class Mic {
  private wanted = false
  private lastChunk = 0
  private off: () => void

  constructor(
    private readonly glasses: Glasses,
    private readonly onPcm: (pcm: Uint8Array) => void,
    private readonly source: AudioInputSource = AudioInputSource.Glasses,
  ) {
    this.off = glasses.bridge.onEvenHubEvent(event => {
      if (!event.audioEvent) return
      this.lastChunk = Date.now()
      if (this.wanted) this.onPcm(event.audioEvent.audioPcm)
    })
  }

  get on(): boolean { return this.wanted }

  /** False when permission is denied, no input exists, or the first glasses page is not up yet. Tell the wearer. */
  async start(): Promise<boolean> {
    this.wanted = await this.glasses.run('mic on', () => this.glasses.bridge.audioControl(true, this.source)).catch(() => false)
    this.lastChunk = Date.now()
    return this.wanted
  }

  async stop(): Promise<void> {
    this.wanted = false
    await this.glasses.run('mic off', () => this.glasses.bridge.audioControl(false)).catch(err => console.warn(err))
  }

  /** Call from onForeground. Capture can stop silently in the background; reopen only if it did. */
  async resume(): Promise<boolean> {
    return this.wanted && Date.now() - this.lastChunk > 1500 ? this.start() : this.wanted
  }

  /** Call from onExit. */
  async dispose(): Promise<void> { await this.stop(); this.off() }
}

/** 0 to 1, for a level meter. */
export function level(pcm: Uint8Array): number {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength - (pcm.byteLength % 2))
  let sum = 0
  for (let i = 0; i < view.byteLength; i += 2) sum += (view.getInt16(i, true) / 32768) ** 2
  return Math.sqrt(sum / Math.max(1, view.byteLength / 2))
}
