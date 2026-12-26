import { Glasses, type Input, type Page } from './glasses'
import { center, progressBar } from './text'

// Demo app: pick a duration, run it, control it from the temples, the R1 ring or the contextual menu.
// Replace this file; keep glasses.ts and text.ts.

const PRESETS = [
  { label: 'Focus 25 min', minutes: 25 },
  { label: 'Short break 5 min', minutes: 5 },
  { label: 'Long break 15 min', minutes: 15 },
]
const MENU = { restart: 1, addFive: 2 }

interface Timer {
  label: string
  totalMs: number
  /** Wall-clock end while running. Deriving time left from this survives suspended timers and restarts. */
  endsAt: number | null
  leftMs: number
}

const phone = document.querySelector<HTMLElement>('#status')!
let glasses: Glasses
let timer: Timer | null = null

const left = (t: Timer) => Math.max(0, t.endsAt === null ? t.leftMs : t.endsAt - Date.now())
const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function lines(t: Timer) {
  const ms = left(t)
  const state = ms === 0 ? 'Done' : t.endsAt === null ? 'Paused' : 'Running'
  const action = ms === 0 ? 'Tap: restart' : t.endsAt === null ? 'Tap: resume' : 'Tap: pause'
  return {
    title: center(`${t.label} · ${state}`),
    main: `${center(clock(ms))}\n${center(progressBar(1 - ms / t.totalMs))}`,
    hint: center(`${action}   Double tap: back`),
  }
}

const homePage = (): Page => ({
  boxes: [
    { kind: 'text', name: 'title', x: 12, y: 0, w: 564, h: 32, text: 'Focus Timer', brightness: 2 },
    { kind: 'list', name: 'presets', x: 0, y: 40, w: 576, h: 248, items: PRESETS.map(p => p.label), capture: true },
  ],
})

function timerPage(t: Timer): Page {
  const text = lines(t)
  return {
    boxes: [
      { kind: 'text', name: 'title', x: 0, y: 24, w: 576, h: 32, text: text.title, brightness: 2 },
      { kind: 'text', name: 'main', x: 0, y: 104, w: 576, h: 64, text: text.main, capture: true },
      { kind: 'text', name: 'hint', x: 0, y: 240, w: 576, h: 32, text: text.hint, brightness: 2 },
    ],
    menu: [{ id: MENU.restart, label: 'Restart' }, { id: MENU.addFive, label: 'Add 5 minutes' }],
  }
}

const persist = () => glasses.save('timer', timer).catch(report)
const show = () => glasses.show(timer ? timerPage(timer) : homePage()).then(mirror).catch(report)

function refresh() {
  if (!timer) return
  const text = lines(timer)
  glasses.setText('title', text.title)
  glasses.setText('main', text.main)
  glasses.setText('hint', text.hint)
  mirror()
}

function mirror() {
  phone.textContent = timer ? `${timer.label}\n${clock(left(timer))}` : 'Choose a timer on your glasses.'
}

function report(err: unknown) {
  console.error(err)
  phone.textContent = `Something went wrong: ${err instanceof Error ? err.message : String(err)}`
}

function start(label: string, minutes: number) {
  const totalMs = minutes * 60_000
  timer = { label, totalMs, endsAt: Date.now() + totalMs, leftMs: totalMs }
}

function onHomeInput(input: Input) {
  if (input.type === 'tap') {
    const preset = PRESETS[input.index ?? 0]
    start(preset.label, preset.minutes)
    show()
    persist()
  } else if (input.type === 'doubleTap') {
    glasses.requestExit().catch(report)
  }
}

function onTimerInput(t: Timer, input: Input) {
  if (input.type === 'doubleTap') {
    timer = null
    show()
    persist()
    return
  }
  const restart = () => { t.leftMs = t.totalMs; t.endsAt = Date.now() + t.totalMs }
  if (input.type === 'tap') {
    if (left(t) === 0) restart()
    else if (t.endsAt === null) t.endsAt = Date.now() + t.leftMs
    else { t.leftMs = left(t); t.endsAt = null }
  } else if (input.type === 'menu' && input.id === MENU.restart) {
    restart()
  } else if (input.type === 'menu' && input.id === MENU.addFive) {
    const ms = left(t) + 5 * 60_000
    t.totalMs = Math.max(t.totalMs, ms)
    t.leftMs = ms
    if (t.endsAt !== null) t.endsAt = Date.now() + ms
  } else {
    return
  }
  refresh()
  persist()
}

async function main() {
  glasses = await Glasses.connect()
  timer = await glasses.load<Timer | null>('timer', null)

  const ticker = window.setInterval(refresh, 1000)
  const off = glasses.onInput(input => {
    switch (input.type) {
      // These two also fire when the contextual menu opens and closes, so keep them cheap and repeatable.
      case 'foreground': refresh(); return
      case 'background': persist(); return
      case 'exit': window.clearInterval(ticker); off(); return
      default: timer ? onTimerInput(timer, input) : onHomeInput(input)
    }
  })

  await show()
  console.log('APP_READY')
}

main().catch(report)
