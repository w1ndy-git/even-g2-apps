// Demo: pick a duration, run it, control it from the temples, the R1 ring or the contextual menu.
// Replace this file. Keep app.ts, glasses.ts and text.ts.
import { App, type Screen } from './app'
import { Glasses } from './glasses'
import { center, progressBar } from './text'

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
let app: App
let timer: Timer | null = null

const left = (t: Timer) => Math.max(0, t.endsAt === null ? t.leftMs : t.endsAt - Date.now())
const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const save = () => { glasses.save('timer', timer).catch(report) }

function report(err: unknown) {
  console.error(err)
  phone.textContent = `Something went wrong: ${err instanceof Error ? err.message : String(err)}`
}

const home: Screen = {
  page: () => ({
    boxes: [
      { kind: 'text', name: 'title', x: 12, y: 0, w: 564, h: 32, text: 'Focus Timer', brightness: 2 },
      { kind: 'list', name: 'presets', x: 0, y: 40, w: 576, h: 248, items: PRESETS.map(p => p.label), capture: true },
    ],
  }),
  onInput(input) {
    if (input.type !== 'tap') return
    const { label, minutes } = PRESETS[input.index ?? 0]
    const totalMs = minutes * 60_000
    timer = { label, totalMs, endsAt: Date.now() + totalMs, leftMs: totalMs }
    save()
    app.push(timerScreen(timer))
  },
}

function timerScreen(t: Timer): Screen {
  const text = () => {
    const ms = left(t)
    const state = ms === 0 ? 'Done' : t.endsAt === null ? 'Paused' : 'Running'
    const action = ms === 0 ? 'Tap: restart' : t.endsAt === null ? 'Tap: resume' : 'Tap: pause'
    return {
      title: center(`${t.label} · ${state}`),
      main: `${center(clock(ms))}\n${center(progressBar(1 - ms / t.totalMs))}`,
      hint: center(`${action}   Double tap: back`),
    }
  }
  const restart = () => { t.leftMs = t.totalMs; t.endsAt = Date.now() + t.totalMs }
  const addFive = () => {
    const ms = left(t) + 5 * 60_000
    t.totalMs = Math.max(t.totalMs, ms)
    t.leftMs = ms
    if (t.endsAt !== null) t.endsAt = Date.now() + ms
  }
  const toggle = () => {
    if (left(t) === 0) restart()
    else if (t.endsAt === null) t.endsAt = Date.now() + t.leftMs
    else { t.leftMs = left(t); t.endsAt = null }
  }
  return {
    everyMs: 1000,
    text,
    page: () => {
      const now = text()
      return {
        boxes: [
          { kind: 'text', name: 'title', x: 0, y: 24, w: 576, h: 32, text: now.title, brightness: 2 },
          { kind: 'text', name: 'main', x: 0, y: 104, w: 576, h: 64, text: now.main, capture: true },
          { kind: 'text', name: 'hint', x: 0, y: 240, w: 576, h: 32, text: now.hint, brightness: 2 },
        ],
        menu: [{ id: MENU.restart, label: 'Restart' }, { id: MENU.addFive, label: 'Add 5 minutes' }],
      }
    },
    onInput(input) {
      if (input.type === 'tap') toggle()
      else if (input.type === 'menu' && input.id === MENU.restart) restart()
      else if (input.type === 'menu' && input.id === MENU.addFive) addFive()
      else return
      app.refresh()
      save()
    },
    onLeave() { timer = null; save() },
  }
}

async function main() {
  glasses = await Glasses.connect()
  timer = await glasses.load<Timer | null>('timer', null)
  app = new App(glasses, {
    onError: report,
    onChange: () => { phone.textContent = timer ? `${timer.label}\n${clock(left(timer))}` : 'Choose a timer on your glasses.' },
    onBackground: save,
  })
  await app.start(home, ...(timer ? [timerScreen(timer)] : []))
  console.log('APP_READY')
}

main().catch(report)
