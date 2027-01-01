#!/usr/bin/env node
// Runs the skill's claims about Even's tools against real packages.
//   node maintenance/contracts.mjs             versions in verified.json
//   node maintenance/contracts.mjs --latest    newest on npm: what would break if we moved?
//   node maintenance/contracts.mjs --no-sim    skip checks that need the simulator
// A failure does not mean Even broke something. It means the skill now says something untrue.
// `where` names the files to fix. Exit 1 on any failure.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const skill = path.join(here, '../skills/even-g2-apps')
const verified = JSON.parse(fs.readFileSync(path.join(skill, 'references/verified.json'), 'utf8'))
const latest = process.argv.includes('--latest')
const useSim = !process.argv.includes('--no-sim')
const SDK = '@evenrealities/even_hub_sdk', CLI = '@evenrealities/evenhub-cli'

const results = []
const check = (id, where, expected, actual) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual)
  results.push({ id, where, expected, actual, ok })
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${id}${ok ? '' : `\n       expected ${JSON.stringify(expected)}\n       actual   ${JSON.stringify(actual)}\n       see      ${where}`}`)
}

// ------------------------------------------------------------------- setup
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'even-contracts-'))
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }))
fs.writeFileSync(path.join(dir, 'package.json'), '{"private":true,"type":"module"}')
const specs = Object.entries(verified.packages).map(([n, v]) => `${n}@${latest ? 'latest' : v}`)
execFileSync('npm', ['install', '--no-audit', '--no-fund', '--silent', '--ignore-scripts', ...specs, 'jsdom', 'typescript', 'vite'], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] })
const pkg = n => JSON.parse(fs.readFileSync(path.join(dir, 'node_modules', n, 'package.json'), 'utf8'))
const versions = Object.fromEntries(Object.keys(verified.packages).map(n => [n, pkg(n).version]))
console.log('Testing', versions, '\n')
const load = n => import(pathToFileURL(createResolve(n)).href)
function createResolve(n) { return path.join(dir, 'node_modules', n, pkg(n).module ?? pkg(n).exports?.['.']?.import?.default ?? pkg(n).main) }

// --------------------------------------------------------------------- sdk
const { JSDOM } = await import(pathToFileURL(path.join(dir, 'node_modules/jsdom/lib/api.js')).href)
const dom = new JSDOM('<!doctype html>', { url: 'http://localhost/' })
const quiet = console.log
Object.assign(globalThis, { window: dom.window, document: dom.window.document, CustomEvent: dom.window.CustomEvent, Event: dom.window.Event })
const before = dom.window.setTimeout
console.log = () => {}
const sdk = await load(SDK)
console.log = quiet

check('sdk.min-app-version', 'references/verified.json, sdk-api.md', verified.min_app_version, pkg(SDK).minAppVersion)
check('sdk.no-background-state', 'SKILL.md, known-conflicts.md', [false, false], ['setBackgroundState' in sdk, 'onBackgroundRestore' in sdk])
check('sdk.patches-timers', 'sdk-api.md', true, dom.window.setTimeout !== before)
const E = sdk.OsEventTypeList
check('sdk.event-codes', 'sdk-api.md, assets/starter/src/glasses.ts', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  [E.CLICK_EVENT, E.SCROLL_TOP_EVENT, E.SCROLL_BOTTOM_EVENT, E.DOUBLE_CLICK_EVENT, E.FOREGROUND_ENTER_EVENT, E.FOREGROUND_EXIT_EVENT, E.ABNORMAL_EXIT_EVENT, E.SYSTEM_EXIT_EVENT, E.IMU_DATA_REPORT, E.LONG_PRESS_EVENT, E.LONG_PRESS_RELEASE_EVENT])
check('sdk.no-new-events', 'sdk-api.md: a new event type needs documenting', 11, Object.keys(E).filter(k => /^\d+$/.test(k)).length)
const S = sdk.EventSourceType
check('sdk.event-sources', 'sdk-api.md, SKILL.md ring section', [1, 2, 3], [S.TOUCH_EVENT_FROM_GLASSES_R, S.TOUCH_EVENT_FROM_RING, S.TOUCH_EVENT_FROM_GLASSES_L])
check('sdk.tap-has-no-type', 'SKILL.md, input-and-lifecycle.md', { eventSource: 1 }, { ...sdk.evenHubEventFromJson({ type: 'sysEvent', jsonData: { eventSource: 1 } }).sysEvent })
const list = sdk.evenHubEventFromJson({ type: 'listEvent', jsonData: { containerID: 1, containerName: 'l' } }).listEvent
check('sdk.first-item-has-no-index', 'SKILL.md', undefined, list.currentSelectItemIndex)
const source = sdk.evenHubEventFromJson({ type: 'textEvent', jsonData: { containerID: 1, eventType: 1, eventSource: 2 } }).textEvent.eventSource
check('sdk.swipes-have-no-source', 'SKILL.md ring section: if this changes, ring swipes can be told apart', undefined, source)
const code = page => { const r = sdk.validateEvenHubPageContainer(page); return r.valid ? 'valid' : r.code }
const box = o => ({ containerID: 1, containerName: 'a', isEventCapture: 1, ...o })
const menu = items => ({ textObject: [box()], menuObject: { menuItems: items } })
check('sdk.validates', 'sdk-api.md page limits', ['MISSING_Z_ORDER_INDEX', 'DUPLICATE_Z_ORDER_INDEX', 'TOO_MANY_MENU_ITEMS', 'INVALID_MENU_ITEM_ID', 'INVALID_MENU_ITEM_NAME', 'INVALID_TEXT_BRIGHTNESS'], [
  code({ textObject: [box({ zOrderIndex: 1 }), box({ containerID: 2 })] }), code({ textObject: [box({ zOrderIndex: 1 }), box({ containerID: 2, zOrderIndex: 1 })] }),
  code(menu(Array.from({ length: 11 }, (_, i) => ({ itemID: i + 1, itemName: 'a' })))), code(menu([{ itemID: 0, itemName: 'a' }])), code(menu([{ itemID: 1, itemName: 'x'.repeat(33) }])), code({ textObject: [box({ textColor: 5 })] })])
check('sdk.does-not-validate', 'SKILL.md, sdk-api.md: capture count, IDs, bounds, text length', ['valid', 'valid', 'valid', 'valid', 'valid'], [
  code({ textObject: [box(), box({ containerID: 2 })] }), code({ textObject: [box({ isEventCapture: 0 })] }), code({ textObject: [box(), box({ isEventCapture: 0 })] }), code({ textObject: [box({ width: 9999 })] }), code({ textObject: [box({ content: 'x'.repeat(5000) })] })])
const device = sdk.DeviceInfo.fromJson({ model: 'g2', sn: 'x', locale: 'en', status: { sn: 'x' } })
check('sdk.device-info-fields', 'known-conflicts.md: no locale', ['model', 'sn', 'status'], Object.keys(device).sort())
const dts = fs.readFileSync(path.join(dir, 'node_modules', SDK, 'dist/index.d.ts'), 'utf8')
const bridge = dts.slice(dts.indexOf('declare class EvenAppBridge'), dts.indexOf('declare function waitForEvenAppBridge'))
check('sdk.bridge-methods', 'sdk-api.md methods: a new method needs documenting', ['audioControl', 'callEvenApp', 'captureImageFromCamera', 'createStartUpPageContainer', 'getAppLocation', 'getDeviceInfo', 'getInstance', 'getLocalStorage', 'getUserInfo', 'imuControl', 'onAppLocationChanged', 'onDeviceStatusChanged', 'onEvenHubEvent', 'onLaunchSource', 'pickImageFromAlbum', 'rebuildPageContainer', 'setLocalStorage', 'shutDownPageContainer', 'startAppLocationUpdates', 'stopAppLocationUpdates', 'textContainerUpgrade', 'updateImageRawData'],
  [...new Set([...bridge.matchAll(/^ {4}(?:static )?(\w+)\(/gm)].map(m => m[1]))].filter(n => n !== 'constructor').sort())

// ------------------------------------------------------------------- types
const tsc = body => {
  fs.writeFileSync(path.join(dir, 't.ts'), body)
  return spawnSync('npx', ['tsc', '--noEmit', '--strict', '--target', 'ES2022', '--module', 'ESNext', '--moduleResolution', 'bundler', '--lib', 'ES2022,DOM', '--skipLibCheck', 't.ts'], { cwd: dir, encoding: 'utf8' }).status === 0
}
check('types.literals-fail', 'SKILL.md, known-conflicts.md', false, tsc(`import { TextContainerProperty } from '${SDK}'\nexport const t: TextContainerProperty = { containerID: 1 }`))
check('types.constructors-work', 'SKILL.md', true, tsc(`import { TextContainerProperty } from '${SDK}'\nexport const t: TextContainerProperty = new TextContainerProperty({ containerID: 1 })`))

// ----------------------------------------------------------------- pretext
const text = await load('@evenrealities/pretext')
check('pretext.line-height', 'display-and-design.md, starter glasses.ts', 27, text.measureTextWrap('x', 100).height)
const missing = s => [...s].filter(c => text.getAdvW(c.codePointAt(0)) === 0).join('')
check('pretext.documented-glyphs-exist', 'display-and-design.md glyphs', '', missing('━─█▇▆▅▄▃▂▁│╭╮╰╯→←↑↓▲△▶▷▼▽◀◁●○■□★☆•·♠♣♥°×€…'))
check('pretext.missing-glyphs', 'display-and-design.md glyphs, preflight.mjs', '✓✗⚠⏸▮☀♦', missing('✓✗⚠⏸▮☀♦'))
check('pretext.tiny-truncate-overflows', 'display-and-design.md', '...', text.pxTruncate('Hello world', 5))

// --------------------------------------------------------------------- cli
const app = { package_id: 'com.test.demo', edition: verified.edition, name: 'Demo', version: '1.0.0', min_sdk_version: versions[SDK], entrypoint: 'index.html', permissions: [], supported_languages: ['en'] }
const net = whitelist => ({ permissions: [{ name: 'network', desc: 'd', whitelist }] })
fs.mkdirSync(path.join(dir, 'dist/widget'), { recursive: true })
fs.writeFileSync(path.join(dir, 'dist/index.html'), 'x')
const pack = (override = {}) => {
  fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({ ...app, ...override }))
  const r = spawnSync('npx', ['--no', '--', 'evenhub', 'pack', 'app.json', 'dist', '-o', 'o.ehpk', '--sdk-ver', versions[SDK], '--json'], { cwd: dir, encoding: 'utf8' })
  let out = {}
  try { out = JSON.parse(r.stdout) } catch { /* status is enough */ }
  return { status: r.status, min: out.min_app_version }
}
const codes = cases => cases.map(c => pack(c).status)
check('cli.accepts-valid', 'shipping.md', { status: 0, min: verified.min_app_version }, pack())
check('cli.rejects', 'shipping.md app.json table', [9, 9, 9, 9, 9, 9], codes([{ package_id: 'com.test.my-app' }, { name: 'x'.repeat(21) }, { version: '1.0.0-beta' }, { edition: '202602' }, { supported_languages: ['pt'] }, { permissions: [{ name: 'user-info', desc: 'x' }] }]))
check('cli.misses', 'SKILL.md, known-conflicts.md, preflight.mjs: empty, bare, wildcard whitelist; "Even"; no languages', [0, 0, 0, 0, 0], codes([net([]), net(['api.test.com']), net(['https://*.test.com']), { name: 'Even Notes' }, { supported_languages: [] }]))
check('cli.keeps-higher-app-floor', 'widgets-and-notifications.md', '2.5.0', pack({ min_app_version: '2.5.0' }).min)
const W = f => JSON.parse(fs.readFileSync(path.join(skill, 'assets/widget', f), 'utf8'))
const widget = change => {
  const m = W('manifest.json'), l = W('layout.json')
  change?.(m, l)
  fs.writeFileSync(path.join(dir, 'dist/widget/manifest.json'), JSON.stringify(m))
  fs.writeFileSync(path.join(dir, 'dist/widget/layout.json'), JSON.stringify(l))
  return pack().status
}
const image = s => (m, l) => { for (const v of ['card', 'expanded']) { l[v].imageObject = [{ containerID: 9, containerName: 'p', xPosition: 0, yPosition: 180, width: s, height: s }]; l[v].containerTotalNum = 3 } }
check('cli.widget-asset-packs', 'assets/widget', 0, widget())
check('cli.widget-rejects', 'widgets-and-notifications.md: interval 59, http, no expanded, 19 px image, notify 30', [9, 9, 9, 9, 9], [
  widget(m => { m.data.interval = 59 }), widget(m => { m.data.endpoint = 'http://a.test/w' }), widget((m, l) => { delete l.expanded }), widget(image(19)), widget(m => { m.notify = { interval: 30, endpoint: 'https://a.test/n' } })])
check('cli.widget-misses', 'preflight.mjs: 101 px image, unresolved default data', [0, 0], [widget(image(101)), widget(m => { m.defaultData.response = {} })])
check('cli.widget-post-packs', 'known-conflicts.md', 0, widget(m => { m.data.request = { method: 'POST', body: {} } }))
fs.rmSync(path.join(dir, 'dist/widget'), { recursive: true })
const icon = lit => {
  const art = Array.from({ length: 12 }, (_, y) => Array.from({ length: 12 }, (_, x) => lit(x, y) ? '#' : '.').join('')).join('\n')
  fs.writeFileSync(path.join(dir, 'art.txt'), art)
  execFileSync('python3', [path.join(skill, 'scripts/make_icon.py'), 'art.txt', 'icon.png'], { cwd: dir })
  // Signed out on purpose: exit 9 is the icon check failing, exit 2 is reaching the sign-in step.
  return spawnSync('npx', ['--no', '--', 'evenhub', 'create', 'o.ehpk', '--name', 'Demo', '--tagline', 't', '--icon', 'icon.png', '--json'], { cwd: dir, encoding: 'utf8', env: { ...process.env, XDG_CONFIG_HOME: path.join(dir, 'none') } }).status
}
check('cli.icon-tool-passes', 'scripts/make_icon.py', 2, icon((x, y) => (x + y) % 3 === 0))

// --------------------------------------------------------------- simulator
if (useSim) {
  const probe = path.join(dir, 'probe')
  fs.cpSync(path.join(here, 'probe'), probe, { recursive: true })
  const vite = spawn(process.execPath, [path.join(dir, 'node_modules/vite/bin/vite.js'), probe, '--port', '5197', '--strictPort'], { cwd: dir, stdio: 'ignore' })
  process.on('exit', () => vite.kill())
  await new Promise(r => setTimeout(r, 3000))
  const steps = ['expect:PROBE_BARS', 'pixel:122,20', 'pixel:262,20', 'click', 'expect:PROBE_DONE', ...[4, 8, 9, 15].map(level => `pixel:${level * 16 + 8},10`), 'click', 'up', 'double_click', 'context_menu', 'click', 'long_press', 'long_press_release',
    'click', 'lit:1', 'long_press', 'long_press_release', 'down', 'click'] // exit dialog: No, then Yes
  const run = spawnSync('python3', [path.join(skill, 'scripts/sim.py'), '--project', dir, '--url', 'http://localhost:5197', '--port', '9897', ...steps], { encoding: 'utf8' })
  vite.kill()
  const got = Object.fromEntries([...run.stdout.matchAll(/R (\{.*\})/g)].flatMap(m => Object.entries(JSON.parse(m[1]))))
  const events = [...run.stdout.matchAll(/EVT (\{.*\})/g)].map(m => JSON.parse(m[1]))
  if (!Object.keys(got).length) check('sim.runs', 'sim.py', 'results', (run.stdout + run.stderr).slice(-1800))
  else {
    const want = (id, where, expected) => check(`sim.${id}`, where, expected, got[id])
    want('text-bytes', 'sdk-api.md page limits: 999 ok, 1000 not, on rebuild then upgrade', [true, false, true, false])
    want('item-bytes', 'sdk-api.md: 63 ok, 64 not', [true, false])
    want('items', 'sdk-api.md: 20 ok, 21 not', [true, false])
    want('texts', 'sdk-api.md: 8 ok, 9 not', [true, false])
    want('image-width', 'sdk-api.md: 288 ok, 289 not, and 19 accepted although too small', [true, true, false])
    want('lists', 'sdk-api.md, known-conflicts.md: 4 ok, 5 not', [true, false])
    want('name-bytes', 'sdk-api.md, known-conflicts.md: 15 ok, 16 not', [true, false])
    want('captures', 'sdk-api.md: 0 accepted, 2 rejected', [true, false])
    want('silent', 'SKILL.md: duplicate ID, off screen, wrong total and wrong upgrade name all "succeed"', [true, true, true, true])
    want('second-create', 'SKILL.md: returns invalid', 1)
    want('fraction-throws', 'sdk-api.md', true)
    want('images', 'sdk-api.md: PNG bytes, plain base64, gray8 ok; data URL not', ['success', 'success', 'success', 'sendFailed'])
    const [fits, tight, ...gray] = [...run.stdout.matchAll(/PIXEL (\d+)/g)].map(m => +m[1])
    check('sim.scroll-bar-without-capture', 'display-and-design.md: one pixel too short shows a bar, in any container', [false, true], [fits > 0, tight > 0])
    check('sim.gray-saturates-at-9-of-15', 'display-and-design.md images, assets/modules/image.ts', [true, true, true, true], [gray[0] < gray[1], gray[1] < 255, gray[2] === 255, gray[3] === 255])
    const at = i => { const { sysEvent, textEvent, menuItemClickEvent } = events[i] ?? {}; return sysEvent ? ['sys', sysEvent.eventType ?? null] : textEvent ? ['text', textEvent.eventType ?? null] : menuItemClickEvent ? ['menu', menuItemClickEvent.itemID] : null }
    check('sim.event-routing', 'input-and-lifecycle.md, SKILL.md', [['sys', null], ['text', 1], ['sys', 3], ['sys', 4], ['menu', 1], ['sys', 5], ['sys', 9], ['sys', 10]], events.slice(0, 8).map((_, i) => at(i)))
    check('sim.exit-dialog', 'input-and-lifecycle.md exit, SKILL.md: opens with 4, No sends 5, Yes sends 5 then 7', [['sys', 4], ['sys', 5], ['sys', 9], ['sys', 10], ['sys', 4], ['sys', 5], ['sys', 7]], events.slice(8).map((_, i) => at(i + 8)))
    check('sim.exit-dialog-no-keeps-page', 'input-and-lifecycle.md exit', true, /lit:1\n\s+\d+ lit/.test(run.stdout) && !/^FAIL.*lit/m.test(run.stdout))
  }
}

const bad = results.filter(r => !r.ok)
console.log(`\n${results.length - bad.length} of ${results.length} claims hold`)
const out = process.argv.find(a => a.startsWith('--json='))
if (out) fs.writeFileSync(out.slice(7), JSON.stringify({ versions, results }, null, 2))
process.exit(bad.length ? 1 : 0)
