// Screen stack. Keeps the rules reviewers check in one place: double tap goes back, double tap on
// the root opens the system exit dialog, and opening the contextual menu never tears anything down.
import type { Glasses, Input, Page } from './glasses'

export interface Screen {
  /** The whole page. Called when the screen appears and on redraw(). */
  page(): Page
  /** Current text by container name. Called on refresh(); unchanged text is not sent. */
  text?(): Record<string, string>
  /** Taps, swipes, presses and menu choices. Double tap is handled by the stack. */
  onInput?(input: Input): void
  /** Double tap on a screen that is not the root. Return true to stay, for example to close a sub-view. */
  onBack?(): boolean
  onEnter?(): void
  onLeave?(): void
  /** Refresh this often while visible. */
  everyMs?: number
}

export interface Hooks {
  onError(err: unknown): void
  /** After every draw or refresh. Mirror state on the phone page here. */
  onChange?(): void
  /** Also runs when the contextual menu opens. Recheck sockets, mic and location. */
  onForeground?(): void
  /** Also runs when the contextual menu closes. Save, but stop nothing. */
  onBackground?(): void
  /** The app is really closing. Stop hardware and close connections. */
  onExit?(): void
}

export class App {
  private stack: Screen[] = []
  private ticker = 0
  private off: () => void = () => undefined

  constructor(readonly glasses: Glasses, private readonly hooks: Hooks) {}

  get screen(): Screen { return this.stack[this.stack.length - 1] }

  /** Pass more than one screen to restore a saved position. The first is the root. */
  async start(root: Screen, ...above: Screen[]): Promise<void> {
    this.stack = [root, ...above]
    this.off = this.glasses.onInput(input => this.handle(input))
    await this.enter()
  }

  push(screen: Screen): void { this.leave(); this.stack.push(screen); void this.enter() }
  replace(screen: Screen): void { this.leave(); this.stack[this.stack.length - 1] = screen; void this.enter() }
  pop(): void {
    if (this.stack.length < 2) return
    this.leave()
    this.stack.pop()
    void this.enter()
  }

  /** Layout, list items or menu changed. Flickers. */
  async redraw(): Promise<void> {
    try {
      await this.glasses.show(this.screen.page())
      this.hooks.onChange?.()
    } catch (err) {
      this.hooks.onError(err)
    }
  }

  /** Only text changed. Does not flicker. */
  refresh(): void {
    try {
      for (const [name, text] of Object.entries(this.screen.text?.() ?? {})) this.glasses.setText(name, text)
      this.hooks.onChange?.()
    } catch (err) {
      this.hooks.onError(err)
    }
  }

  private leave(): void {
    window.clearInterval(this.ticker)
    this.screen.onLeave?.()
  }

  private async enter(): Promise<void> {
    const { screen } = this
    screen.onEnter?.()
    if (screen.everyMs) this.ticker = window.setInterval(() => this.refresh(), screen.everyMs)
    await this.redraw()
  }

  private handle(input: Input): void {
    switch (input.type) {
      case 'foreground': this.refresh(); this.hooks.onForeground?.(); return
      case 'background': this.hooks.onBackground?.(); return
      case 'exit':
        window.clearInterval(this.ticker)
        this.off()
        this.hooks.onExit?.()
        return
      case 'doubleTap':
        if (this.stack.length === 1) this.glasses.requestExit().catch(this.hooks.onError)
        else if (!this.screen.onBack?.()) this.pop()
        return
      default: this.screen.onInput?.(input)
    }
  }
}
