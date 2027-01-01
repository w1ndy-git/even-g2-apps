// Exercises app.ts, net.ts and mic.ts inside the simulator. Copied over the starter's main.ts by ../e2e.mjs.
import { App, type Screen } from './app'
import { Glasses, checkPage, clampBytes, type Page } from './glasses'
import { fullScreenPage, loadPicture, sendFullScreen, toPng } from './image'
import { Mic, level } from './mic'
import { NetError, cached, getJson } from './net'
import { missingGlyphs, paginate } from './text'

declare const __API__: string
const eq = (id: string, actual: unknown, expected: unknown) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'WRONG'} ${id}${ok ? '' : ` got ${JSON.stringify(actual)} wanted ${JSON.stringify(expected)}`}`)
}
const size = (s: string) => new TextEncoder().encode(s).length
const kind = (p: Promise<unknown>) => p.then(() => 'ok', e => (e instanceof NetError ? e.kind : String(e)))

async function main() {
  const glasses = await Glasses.connect()

  // text
  const source = `${'The quick brown fox jumps over the lazy dog. '.repeat(40)}\n\n${'日本語の長い文章です。'.repeat(80)}\n\n${'W'.repeat(400)}`
  const pages = paginate(source, 568, 243)
  eq('paginate keeps all text', pages.join('').replace(/\s/g, ''), source.replace(/\s/g, ''))
  eq('paginate respects bytes', pages.every(p => size(p) <= 999), true)
  eq('clamp cuts by bytes', size(clampBytes('日'.repeat(900))) <= 999, true)
  eq('missing glyphs found', missingGlyphs('✓ Done → 日本'), ['✓'])

  // page checks the SDK does not do
  const box = (o = {}) => ({ kind: 'text' as const, name: 'a', x: 0, y: 0, w: 10, h: 10, text: 'x', capture: true, ...o })
  const list = (i: number) => ({ kind: 'list' as const, name: `l${i}`, x: 0, y: 0, w: 10, h: 10, items: ['x'] })
  const bad: Record<string, Page> = {
    'two captures': { boxes: [box(), box({ name: 'b' })] }, 'no capture': { boxes: [box({ capture: false })] }, 'off screen': { boxes: [box({ x: 570 })] },
    fraction: { boxes: [box({ x: 0.5 })] }, 'same name': { boxes: [box(), box({ capture: false })] }, 'long name': { boxes: [box({ name: 'x'.repeat(16) })] },
    'long text': { boxes: [box({ text: 'x'.repeat(1000) })] }, 'five lists': { boxes: [box(), ...[1, 2, 3, 4, 5].map(list)] }, 'long menu': { boxes: [box()], menu: [{ id: 1, label: 'x'.repeat(32) }] },
  }
  for (const [name, page] of Object.entries(bad)) {
    let threw = false
    try { checkPage(page) } catch { threw = true }
    eq(`rejects ${name}`, threw, true)
  }

  // screens
  const log: string[] = []
  let count = 0
  let block = true
  const second: Screen = {
    page: () => ({ boxes: [box({ name: 'two', w: 300, h: 40 })], menu: [{ id: 7, label: 'Go' }] }),
    text: () => ({ two: `n${count}` }),
    onInput: input => { log.push(input.type === 'menu' ? `menu${input.id}` : input.type); count++; app.refresh() },
    onBack: () => { log.push('back'); const stay = block; block = false; return stay },
    onLeave: () => log.push('left'),
  }
  const root: Screen = {
    page: () => ({ boxes: [box({ name: 'one', w: 300, h: 40 })] }),
    onInput: input => { if (input.type === 'tap') app.push(second) },
    onEnter: () => log.push('root'),
  }
  const app = new App(glasses, { onError: e => console.log(`WRONG app error ${e}`), onForeground: () => log.push('fg'), onBackground: () => log.push('bg'), onExit: () => log.push('exit') })
  await app.start(root)

  // bridge queue
  for (let i = 0; i < 200; i++) glasses.setText('one', `burst ${i}`)
  await glasses.run('sync', async () => 0)
  eq('stuck call times out', await glasses.run('slow', () => new Promise(() => undefined), 200).catch(e => (e as Error).message), 'slow timed out')
  eq('queue survives', await glasses.run('next', async () => 'alive'), 'alive')
  let unknown = ''
  try { glasses.setText('nope', 'x') } catch (e) { unknown = (e as Error).message }
  eq('unknown container is loud', unknown, 'No text container "nope" on this page')

  // network
  eq('json', await getJson(`${__API__}/ok`), { n: 1 })
  eq('no CORS', await kind(getJson(`${__API__}/nocors`)), 'blocked')
  eq('http error', await kind(getJson(`${__API__}/500`)), 'http')
  eq('not json', await kind(getJson(`${__API__}/text`)), 'format')
  eq('timeout', await kind(getJson(`${__API__}/slow`, {}, 300)), 'timeout')
  let loads = 0
  const load = async () => { loads++; if (loads === 2) throw new Error('down'); return loads }
  eq('cache miss loads', (await cached(glasses, 'c', 60_000, load)).data, 1)
  eq('cache hit does not load', [(await cached(glasses, 'c', 60_000, load)).data, loads], [1, 1])
  const old = await cached(glasses, 'c', 0, load)
  eq('failed refresh keeps old data', [old.data, old.stale], [1, true])

  // mic: this machine may have no input, so accept either answer but require them to agree
  const mic = new Mic(glasses, () => undefined)
  eq('mic state matches result', await mic.start(), mic.on)
  await mic.dispose()
  eq('mic stops', mic.on, false)
  eq('level', [level(new Uint8Array(4)), level(new Uint8Array([0, 128, 0, 128]))], [0, 1])

  // pictures: a gradient with a bright corner, full screen, then back to the app
  const art = Object.assign(document.createElement('canvas'), { width: 800, height: 400 })
  const ctx = art.getContext('2d')!
  const fill = ctx.createLinearGradient(0, 0, 800, 0)
  fill.addColorStop(0, '#000'); fill.addColorStop(1, '#fff')
  ctx.fillStyle = fill; ctx.fillRect(0, 0, 800, 400)
  const png = await toPng(art, 200, 100, { dither: true })
  const back = await loadPicture(new Blob([png as BlobPart], { type: 'image/png' }))
  eq('picture size', [back.width, back.height], [200, 100])
  const read = Object.assign(document.createElement('canvas'), { width: 200, height: 100 }).getContext('2d')!
  read.drawImage(back, 0, 0)
  eq('dither keeps 16 levels', [...read.getImageData(0, 0, 200, 100).data].every((v, i) => i % 4 === 3 || v % 17 === 0), true)
  await glasses.show(fullScreenPage())
  await sendFullScreen(glasses, art, { dither: true })
  eq('full screen sent', true, true)
  console.log('PICTURE_READY')
  await new Promise(r => window.setTimeout(r, 4000))
  await app.redraw()

  window.setInterval(() => { if ((log.at(-1) === 'root' && log.length > 1) || log.at(-1) === 'exit') { console.log(`LOG ${log.join(' ')}`); log.length = 0 } }, 100)
  console.log('APP_READY')
}
main().catch(e => console.log(`WRONG boot ${e}`))
