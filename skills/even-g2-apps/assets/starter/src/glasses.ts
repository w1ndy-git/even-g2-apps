// Thin, app-agnostic layer over the Even Hub SDK. Keep app logic out of this file.
//
// It exists because the SDK leaves these to you:
//  - bridge calls must be serialized, and one stuck Bluetooth call must not wedge the app
//  - createStartUpPageContainer works once; later pages need rebuildPageContainer
//  - the SDK does not check capture count, IDs, bounds or text size (see checkPage)
//  - zero-valued event fields arrive as undefined
import {
  CreateStartUpPageContainer,
  EventSourceType,
  ImageContainerProperty,
  ImageRawDataUpdate,
  ImageRawDataUpdateResult,
  ListContainerProperty,
  ListItemContainerProperty,
  MenuContainerProperty,
  MenuItemProperty,
  OsEventTypeList,
  RebuildPageContainer,
  StartUpPageCreateResult,
  TextContainerProperty,
  TextContainerUpgrade,
  waitForEvenAppBridge,
  type EvenAppBridge,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk'

export const SCREEN = { width: 576, height: 288, lineHeight: 27 } as const
/** UTF-8 bytes, not characters. The tightest value any official source or tool enforces. */
export const LIMITS = {
  textBytes: 999, nameBytes: 15, texts: 8, lists: 4, images: 4,
  items: 20, itemBytes: 63, menuItems: 10, menuBytes: 31,
} as const

// ---------------------------------------------------------------- page model

interface Box { name: string; x: number; y: number; w: number; h: number }
interface Framed { border?: number; borderColor?: number; radius?: number; padding?: number; capture?: boolean }
export interface TextBox extends Box, Framed { kind: 'text'; text: string; /** 0 dim .. 4 bright */ brightness?: number }
export interface ListBox extends Box, Framed { kind: 'list'; items: string[] }
export interface ImageBox extends Box { kind: 'image' }
export interface Page {
  /** Back to front. Exactly one text or list box sets capture: true. */
  boxes: Array<TextBox | ListBox | ImageBox>
  /** Contextual-menu actions. IDs are non-zero. Omitting this on a later page clears the menu. */
  menu?: Array<{ id: number; label: string }>
}

const bytes = (s: string) => new TextEncoder().encode(s).length

/** Cut to a UTF-8 byte budget without splitting a character. */
export function clampBytes(text: string, max: number = LIMITS.textBytes): string {
  if (bytes(text) <= max) return text
  let out = ''
  let used = bytes('…')
  for (const ch of text) {
    used += bytes(ch)
    if (used > max) break
    out += ch
  }
  return out + '…'
}

/** Everything the SDK would silently pass to the glasses. Throws so mistakes surface in development. */
export function checkPage(page: Page): void {
  const fail = (why: string): never => { throw new Error(`Invalid glasses page: ${why}`) }
  const { boxes, menu = [] } = page
  const count = (kind: string) => boxes.filter(b => b.kind === kind).length
  if (!boxes.length) fail('no containers')
  if (count('image') > LIMITS.images) fail(`${count('image')} image containers (max ${LIMITS.images})`)
  if (count('list') > LIMITS.lists) fail(`${count('list')} list containers (max ${LIMITS.lists})`)
  if (count('text') + count('list') > LIMITS.texts) fail(`${count('text') + count('list')} text and list containers (max ${LIMITS.texts})`)
  const captures = boxes.filter(b => b.kind !== 'image' && b.capture).length
  if (captures !== 1) fail(`${captures} capturing containers (need exactly 1)`)
  if (new Set(boxes.map(b => b.name)).size !== boxes.length) fail('duplicate container name')
  for (const b of boxes) {
    if (!b.name || bytes(b.name) > LIMITS.nameBytes) fail(`name "${b.name}" must be 1-${LIMITS.nameBytes} bytes`)
    if (![b.x, b.y, b.w, b.h].every(Number.isInteger)) fail(`${b.name}: coordinates must be integers`)
    if (b.x < 0 || b.y < 0 || b.w < 1 || b.h < 1 || b.x + b.w > SCREEN.width || b.y + b.h > SCREEN.height) fail(`${b.name}: outside 576x288`)
    if (b.kind === 'image' && (b.w < 20 || b.w > 288 || b.h < 20 || b.h > 144)) fail(`${b.name}: image must be 20-288 x 20-144`)
    if (b.kind === 'text' && bytes(b.text) > LIMITS.textBytes) fail(`${b.name}: text over ${LIMITS.textBytes} bytes`)
    if (b.kind === 'list') {
      if (!b.items.length || b.items.length > LIMITS.items) fail(`${b.name}: needs 1-${LIMITS.items} items`)
      const long = b.items.find(i => bytes(i) > LIMITS.itemBytes)
      if (long) fail(`${b.name}: item over ${LIMITS.itemBytes} bytes: ${long}`)
    }
  }
  if (menu.length > LIMITS.menuItems) fail(`${menu.length} menu items (max ${LIMITS.menuItems})`)
  if (new Set(menu.map(m => m.id)).size !== menu.length || menu.some(m => m.id < 1)) fail('menu ids must be unique and non-zero')
  if (menu.some(m => bytes(m.label) > LIMITS.menuBytes)) fail(`menu label over ${LIMITS.menuBytes} bytes`)
}

function toContainers(page: Page) {
  const base = (b: Box, i: number) => ({
    xPosition: b.x, yPosition: b.y, width: b.w, height: b.h,
    containerID: i + 1, containerName: b.name, zOrderIndex: i + 1,
  })
  const frame = (b: Framed) => ({
    borderWidth: b.border ?? 0, borderColor: b.borderColor ?? 0, borderRadius: b.radius ?? 0,
    paddingLength: b.padding ?? 0, isEventCapture: b.capture ? 1 : 0,
  })
  const textObject: TextContainerProperty[] = []
  const listObject: ListContainerProperty[] = []
  const imageObject: ImageContainerProperty[] = []
  page.boxes.forEach((b, i) => {
    if (b.kind === 'text') {
      textObject.push(new TextContainerProperty({ ...base(b, i), ...frame(b), content: b.text || ' ', textColor: b.brightness ?? 4 }))
    } else if (b.kind === 'list') {
      listObject.push(new ListContainerProperty({
        ...base(b, i), ...frame(b),
        itemContainer: new ListItemContainerProperty({ itemCount: b.items.length, itemWidth: 0, isItemSelectBorderEn: 1, itemName: b.items }),
      }))
    } else {
      imageObject.push(new ImageContainerProperty(base(b, i)))
    }
  })
  return {
    containerTotalNum: page.boxes.length,
    ...(textObject.length && { textObject }),
    ...(listObject.length && { listObject }),
    ...(imageObject.length && { imageObject }),
    ...(page.menu?.length && {
      menuObject: new MenuContainerProperty({ menuItems: page.menu.map(m => new MenuItemProperty({ itemID: m.id, itemName: m.label })) }),
    }),
  }
}

// -------------------------------------------------------------- input model

export type Source = 'left' | 'right' | 'ring' | 'unknown'
export type Input =
  | { type: 'tap' | 'doubleTap' | 'pressStart' | 'pressEnd'; source: Source; index?: number }
  | { type: 'swipeUp' | 'swipeDown'; source: Source }
  | { type: 'menu'; id: number }
  | { type: 'foreground' | 'background' | 'exit' }

const SOURCES: Record<number, Source> = {
  [EventSourceType.TOUCH_EVENT_FROM_GLASSES_R]: 'right',
  [EventSourceType.TOUCH_EVENT_FROM_RING]: 'ring',
  [EventSourceType.TOUCH_EVENT_FROM_GLASSES_L]: 'left',
}

/** SDK event -> app input. Returns null for audio, IMU and anything unrecognized. */
export function toInput(e: EvenHubEvent): Input | null {
  if (e.menuItemClickEvent) return { type: 'menu', id: e.menuItemClickEvent.itemID ?? 0 }
  const envelope = e.listEvent ?? e.textEvent ?? e.sysEvent
  if (!envelope) return null
  // CLICK_EVENT is 0 and zero fields are dropped, so a missing type inside an envelope is a tap.
  const type = envelope.eventType ?? OsEventTypeList.CLICK_EVENT
  // Only sysEvent carries a source: swipes and list taps cannot be told apart by device.
  const source = SOURCES[e.sysEvent?.eventSource ?? -1] ?? 'unknown'
  switch (type) {
    case OsEventTypeList.CLICK_EVENT:
      return { type: 'tap', source, ...(e.listEvent && { index: e.listEvent.currentSelectItemIndex ?? 0 }) }
    case OsEventTypeList.DOUBLE_CLICK_EVENT: return { type: 'doubleTap', source }
    case OsEventTypeList.SCROLL_TOP_EVENT: return { type: 'swipeUp', source }
    case OsEventTypeList.SCROLL_BOTTOM_EVENT: return { type: 'swipeDown', source }
    case OsEventTypeList.LONG_PRESS_EVENT: return { type: 'pressStart', source }
    case OsEventTypeList.LONG_PRESS_RELEASE_EVENT: return { type: 'pressEnd', source }
    case OsEventTypeList.FOREGROUND_ENTER_EVENT: return { type: 'foreground' }
    case OsEventTypeList.FOREGROUND_EXIT_EVENT: return { type: 'background' }
    case OsEventTypeList.ABNORMAL_EXIT_EVENT:
    case OsEventTypeList.SYSTEM_EXIT_EVENT: return { type: 'exit' }
    default: return null
  }
}

// ------------------------------------------------------------------- driver

export class Glasses {
  private tail: Promise<unknown> = Promise.resolve()
  private page: Page | null = null
  private started = false
  private pending = new Map<string, { text: string; brightness?: number }>()

  private constructor(readonly bridge: EvenAppBridge) {}

  static async connect(): Promise<Glasses> {
    return new Glasses(await waitForEvenAppBridge())
  }

  /** Run bridge calls one at a time. Route every bridge call through here, including storage. */
  run<T>(label: string, call: () => Promise<T>, timeoutMs = 5000): Promise<T> {
    const next = this.tail.then(() => {
      let timer = 0
      const timeout = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs)
      })
      return Promise.race([call(), timeout]).finally(() => window.clearTimeout(timer))
    })
    this.tail = next.catch(() => undefined)
    return next
  }

  /** Replace the whole page. Flickers on hardware, so use setText for content changes. */
  show(page: Page): Promise<void> {
    checkPage(page)
    this.page = page
    this.pending.clear()
    return this.run('show', async () => {
      const body = toContainers(page)
      if (!this.started) {
        const result = await this.bridge.createStartUpPageContainer(new CreateStartUpPageContainer(body))
        this.started = true
        if (result === StartUpPageCreateResult.success) return
        // "invalid" also means a page already exists, e.g. after a WebView reload. Rebuild covers that.
        if (result !== StartUpPageCreateResult.invalid) throw new Error(`Page rejected: ${StartUpPageCreateResult[result]}`)
      }
      if (!(await this.bridge.rebuildPageContainer(new RebuildPageContainer(body)))) throw new Error('Page rebuild rejected')
    })
  }

  /** Flicker-free text update. Bursts collapse to the newest value so Bluetooth never backs up. */
  setText(name: string, text: string, brightness?: number): void {
    const page = this.page
    const index = page?.boxes.findIndex(b => b.name === name && b.kind === 'text') ?? -1
    const box = page?.boxes[index]
    // The host reports success for unknown names, so check here.
    if (!page || box?.kind !== 'text') throw new Error(`No text container "${name}" on this page`)
    const next = clampBytes(text) || ' '
    if (box.text === next && (brightness ?? box.brightness) === box.brightness) return
    box.text = next
    if (brightness !== undefined) box.brightness = brightness
    const queued = this.pending.has(name)
    this.pending.set(name, { text: next, brightness: box.brightness })
    if (queued) return
    this.run('setText', async () => {
      const update = this.pending.get(name)
      if (!update || this.page !== page) return
      this.pending.delete(name)
      await this.bridge.textContainerUpgrade(new TextContainerUpgrade({
        containerID: index + 1, containerName: name, content: update.text,
        ...(update.brightness !== undefined && { textColor: update.brightness }),
      }))
    }).catch(err => console.error(err))
  }

  /** PNG/JPEG file bytes sized to the container. Allow 0.5-2 s per frame over Bluetooth. */
  async setImage(name: string, data: Uint8Array): Promise<void> {
    const page = this.page
    const index = page?.boxes.findIndex(b => b.name === name && b.kind === 'image') ?? -1
    if (index < 0) throw new Error(`No image container "${name}" on this page`)
    await this.run('setImage', async () => {
      if (this.page !== page) return
      const result = await this.bridge.updateImageRawData(new ImageRawDataUpdate({ containerID: index + 1, containerName: name, imageData: data }))
      if (!ImageRawDataUpdateResult.isSuccess(result)) throw new Error(`Image "${name}": ${result}`)
    }, 10_000)
  }

  /** System exit dialog. Required for double tap on the root page; do not clean up until 'exit' arrives. */
  requestExit(): Promise<boolean> {
    return this.run('exit', () => this.bridge.shutDownPageContainer(1))
  }

  onInput(handler: (input: Input) => void): () => void {
    return this.bridge.onEvenHubEvent(event => {
      const input = toInput(event)
      if (input) handler(input)
    })
  }

  // Host-backed storage. Browser localStorage is tied to the WebView origin, so it is less dependable.
  async load<T>(key: string, fallback: T): Promise<T> {
    try {
      const raw = await this.run('load', () => this.bridge.getLocalStorage(key))
      return raw ? (JSON.parse(raw) as T) : fallback
    } catch {
      return fallback
    }
  }

  async save(key: string, value: unknown): Promise<void> {
    if (!(await this.run('save', () => this.bridge.setLocalStorage(key, JSON.stringify(value))))) throw new Error(`Could not save ${key}`)
  }
}
