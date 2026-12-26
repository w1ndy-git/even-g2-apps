#!/usr/bin/env node
// Static checks for an Even Hub app, run after `npm run build` and before `evenhub pack`.
//   node preflight.mjs [APP_DIR] [--dist dist]
// `evenhub pack` validates the manifest schema only. This covers what it accepts but the phone,
// the glasses or review will not. Exit 1 if anything FAILs; WARN needs a human look.
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const flag = args.indexOf('--dist')
const distName = flag >= 0 ? args.splice(flag, 2)[1] : 'dist'
const root = path.resolve(args[0] ?? '.')
const dist = path.join(root, distName)
let failed = 0
let warned = 0
const fail = m => { failed++; console.log(`FAIL  ${m}`) }
const warn = m => { warned++; console.log(`WARN  ${m}`) }
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch (e) { fail(`${path.relative(root, f)}: ${e.message}`); return null } }
const walk = d => !fs.existsSync(d) ? [] : fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
  e.name === 'node_modules' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])
const utf8 = s => Buffer.byteLength(s, 'utf8')
const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false }

// ---------------------------------------------------------------- app.json
const app = json(path.join(root, 'app.json')) ?? {}
const PERMS = ['network', 'location', 'g2-microphone', 'phone-microphone', 'album', 'camera']
const LANGS = ['en', 'de', 'fr', 'es', 'it', 'zh', 'ja', 'ko']
if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(app.package_id ?? '')) fail('package_id: reverse domain, lowercase letters and digits only, no hyphens')
else if (app.package_id.startsWith('com.example.')) warn('package_id still uses com.example: it is permanent once the app is created')
if (app.edition !== '202601') fail('edition must be "202601"')
if (!app.name || [...app.name].length > 20) fail('name: 1-20 characters')
else if (/even/i.test(app.name)) fail('name contains "Even": auto-rejected at review without written approval')
if (!/^\d+\.\d+\.\d+$/.test(app.version ?? '')) fail('version must be x.y.z')
if (!/^\d+\.\d+\.\d+$/.test(app.min_sdk_version ?? '')) fail('min_sdk_version must be x.y.z (pack accepts any string)')
if (!app.supported_languages?.length) fail('supported_languages is empty (pack accepts this)')
for (const l of app.supported_languages ?? []) if (!LANGS.includes(l)) fail(`supported_languages: ${l} is not supported`)
const perms = Array.isArray(app.permissions) ? app.permissions : (fail('permissions must be an array of objects'), [])
for (const p of perms) {
  if (!PERMS.includes(p.name)) fail(`permission "${p.name}" does not exist`)
  if (!p.desc || p.desc.length > 300) fail(`permission ${p.name}: desc must be 1-300 characters`)
}
const names = new Set(perms.map(p => p.name))
const whitelist = perms.filter(p => p.name === 'network').flatMap(p => p.whitelist ?? [])
if (names.has('network') && !whitelist.length) fail('network permission has an empty whitelist: every request will be blocked (pack accepts this)')
for (const w of whitelist) {
  let url = null
  try { url = new URL(w) } catch { /* reported below */ }
  if (!url || !/^(https?|wss?):$/.test(url.protocol)) fail(`whitelist "${w}": needs a full origin such as https://api.example.com`)
  else if (w.includes('*')) fail(`whitelist "${w}": wildcards are not supported`)
  else if (w !== `${url.protocol}//${url.host}`) fail(`whitelist "${w}": use the bare origin ${url.protocol}//${url.host}`)
  else if (/^(http|ws):$/.test(url.protocol)) warn(`whitelist "${w}": unencrypted, for local development only`)
}

const pkg = json(path.join(root, 'package.json')) ?? {}
const sdkFile = path.join(root, 'node_modules/@evenrealities/even_hub_sdk/package.json')
const sdk = fs.existsSync(sdkFile) ? json(sdkFile) : null
if (!sdk) warn('SDK is not installed here, so min_sdk_version was not compared')
else if (/^\d+\.\d+\.\d+$/.test(app.min_sdk_version ?? '') && sdk.version !== app.min_sdk_version) {
  if (older(sdk.version, app.min_sdk_version)) fail(`min_sdk_version ${app.min_sdk_version} is newer than the installed SDK ${sdk.version}`)
  else warn(`min_sdk_version ${app.min_sdk_version} is below the installed SDK ${sdk.version}: review expects them to match`)
}
for (const n of ['evenhub', 'evenhub-simulator']) if (pkg.dependencies?.[n] || pkg.devDependencies?.[n]) fail(`dependency "${n}" is not an Even Realities package: use @evenrealities/evenhub-cli or @evenrealities/evenhub-simulator`)

// ------------------------------------------------------------------ source
const src = walk(path.join(root, 'src')).filter(f => /\.(m?[jt]sx?|vue|svelte)$/.test(f))
// Drop comments so that prose about an API does not count as a use of it.
const code = src.map(f => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')).join('\n')
if (src.length) {
  const uses = {
    network: /\bfetch\s*\(|\bnew\s+(WebSocket|EventSource|XMLHttpRequest)\b|\baxios\b/.test(code),
    location: /\b(getAppLocation|startAppLocationUpdates)\s*\(/.test(code),
    album: /\bpickImageFromAlbum\s*\(/.test(code),
    camera: /\bcaptureImageFromCamera\s*\(/.test(code),
    'phone-microphone': /\baudioControl\s*\(/.test(code) && /AudioInputSource\.Phone/.test(code),
    'g2-microphone': /AudioInputSource\.Glasses|\baudioControl\s*\(\s*(?!false\b)[A-Za-z_$][\w$.]*\s*\)/.test(code),
  }
  for (const p of PERMS) {
    if (p === 'network') {
      if (uses.network && !names.has(p)) warn('source makes network calls but app.json has no network permission (fine if only loading bundled files)')
      if (!uses.network && names.has(p)) warn('network permission declared but no direct network call found in src: unused permissions are flagged at review')
    } else if (uses[p] && !names.has(p)) fail(`source uses ${p} but app.json does not declare it`)
    else if (!uses[p] && names.has(p)) fail(`permission ${p} is declared but unused: flagged at review`)
  }
  for (const host of new Set([...code.matchAll(/['"`]((?:https?|wss?):\/\/[^/'"`\s$?#]+)/g)].map(m => m[1])))
    if (!/w3\.org$|localhost|127\.0\.0\.1/.test(host) && !whitelist.includes(host)) warn(`${host} appears in src but not in the network whitelist`)
  if (!/shutDownPageContainer\s*\(\s*1\s*\)/.test(code)) fail('no shutDownPageContainer(1): double tap on the root page must open the system exit dialog')
  if (/shutDownPageContainer\s*\(\s*0?\s*\)/.test(code)) warn('shutDownPageContainer(0) exits without a dialog: never on the root page')
  if (/\b(setBackgroundState|onBackgroundRestore)\b/.test(code)) fail('setBackgroundState/onBackgroundRestore are not exported by the SDK: persist with setLocalStorage')
  if (/(sysEvent|textEvent|listEvent)\?\.eventType\s*\?\?/.test(code)) fail('"event.sysEvent?.eventType ?? CLICK" treats every unrelated event as a tap: check that the envelope exists first')
  if (/import\.meta\.env\.VITE_\w*(KEY|SECRET|TOKEN|PASSWORD)/.test(code)) fail('a VITE_* secret is compiled into the package, where anyone can extract it: proxy through your server')
  if (/\b(window\.)?localStorage\.(get|set)Item|\bindexedDB\b/.test(code)) warn('browser storage is tied to the WebView origin: use bridge.setLocalStorage for state that must last')
  const glyphs = [...new Set(code.match(/[✓✔✗✘✕⚠⏸⏹⏺☀☁☰⚙⏱⌚♦▮]/gu) ?? [])]
  if (glyphs.length) warn(`${glyphs.join(' ')} missing from the glasses font: fine on the phone page, dropped on the glasses`)
}

// -------------------------------------------------------------------- dist
const files = walk(dist)
if (!files.length) fail(`${distName}/ is missing or empty: run npm run build`)
else {
  if (!app.entrypoint || !fs.existsSync(path.join(dist, app.entrypoint))) fail(`entrypoint ${app.entrypoint} not found in ${distName}/`)
  const entry = path.join(dist, app.entrypoint ?? 'index.html')
  if (fs.existsSync(entry) && /(src|href)="\/(?!\/)/.test(fs.readFileSync(entry, 'utf8'))) warn(`${app.entrypoint} loads assets from "/": set base: './' in vite.config.ts so the package can find them`)
  const mb = files.reduce((n, f) => n + fs.statSync(f).size, 0) / 1e6
  if (mb > 10) warn(`${distName}/ is ${mb.toFixed(1)} MB: about 10 MB is the practical limit`)
  if (files.some(f => f.endsWith('.map'))) warn('source maps in the build expose your source')
  const newest = list => Math.max(0, ...list.map(f => fs.statSync(f).mtimeMs))
  if (newest([...src, ...walk(path.join(root, 'public'))]) > newest(files) + 1000) warn(`source is newer than ${distName}/: rebuild before packing`)
  const bundle = files.filter(f => /\.(js|html|json)$/.test(f)).map(f => fs.readFileSync(f, 'utf8')).join('\n')
  if (/\bsk-(ant-|proj-)?[A-Za-z0-9_-]{20,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{35}\b|\bgh[pousr]_[A-Za-z0-9]{36}\b|-----BEGIN [A-Z ]*PRIVATE KEY/.test(bundle)) fail('the build contains something that looks like a credential')
}

// ------------------------------------------------------------------ widget
const wdir = path.join(dist, 'widget')
if (fs.existsSync(path.join(root, 'public/widget')) && !fs.existsSync(path.join(wdir, 'manifest.json'))) fail(`${distName}/widget/manifest.json is missing: rebuild`)
if (fs.existsSync(path.join(wdir, 'manifest.json'))) {
  const m = json(path.join(wdir, 'manifest.json')) ?? {}
  const layout = json(path.join(wdir, path.basename(m.layout ?? 'layout.json'))) ?? {}
  if (/^\d+\.\d+\.\d+$/.test(app.min_sdk_version ?? '') && older(app.min_sdk_version, '0.0.16')) fail('Widgets need min_sdk_version 0.0.16 or later')
  for (const [key, block] of [['data', m.data], ['notify', m.notify]]) {
    if (!block) { if (key === 'data') fail('widget: data is required'); continue }
    if (!Number.isInteger(block.interval) || block.interval < 60) fail(`widget: ${key}.interval must be an integer of at least 60`)
    if (!/^https:\/\/[^/]+/.test(block.endpoint ?? '')) fail(`widget: ${key}.endpoint must be an absolute https URL`)
    if (/\bexample\.com\b/.test(block.endpoint ?? '')) fail(`widget: ${key}.endpoint is still the example URL`)
  }
  if (m.data && m.data.request?.url !== m.data.endpoint) warn('widget: older portal validators expect data.request.url to equal data.endpoint')
  if (m.data && m.interval?.seconds !== m.data.interval) warn('widget: older portal validators expect interval.seconds to equal data.interval')
  if (m.timer !== undefined || m.endpoint_notif !== undefined) fail('widget: timer and endpoint_notif are legacy keys: use notify')
  if (m.data?.request?.method === 'POST') warn('widget: confirm the portal accepts POST data requests, or use GET')
  // Resolve a "data.x" or "config.x" binding against defaultData the way the phone app does.
  const at = (obj, keys) => keys.reduce((v, k) => v?.[k], obj)
  const split = p => p.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean)
  const resolve = from => {
    const [scope, field, ...rest] = split(from)
    if (scope === 'config') return at(m.defaultData?.config, [field, ...rest])
    return at(m.defaultData?.response, [...split((m.data?.responseMap?.[field] ?? '$.__unmapped').replace(/^\$/, '')), ...rest])
  }
  for (const [view, width] of [['card', 352], ['expanded', 576]]) {
    const v = layout[view]
    if (!v) { fail(`widget: ${view} layout is required`); continue }
    const text = v.textObject ?? [], image = v.imageObject ?? [], all = [...text, ...image]
    if (v.containerTotalNum !== all.length || !all.length) fail(`widget ${view}: containerTotalNum must equal the ${all.length} containers present`)
    if (text.length > 8 || image.length > 4) fail(`widget ${view}: at most 8 text and 4 image containers`)
    if (new Set(all.map(c => c.containerID)).size !== all.length || new Set(all.map(c => c.containerName)).size !== all.length) fail(`widget ${view}: container IDs and names must be unique`)
    for (const c of all) {
      const id = `widget ${view}/${c.containerName}`
      if (c.xPosition < 0 || c.yPosition < 0 || c.xPosition + c.width > width || c.yPosition + c.height > 288) fail(`${id}: outside ${width}x288`)
      if (!m.bindings?.[c.containerName] && !c.content) warn(`${id}: no binding and no content, so it will stay blank`)
    }
    for (const c of image) if (c.width > 100 || c.height > 100 || c.width < 20 || c.height < 20) fail(`widget ${view}/${c.containerName}: images are 20-100 px per side`)
    for (const c of text) {
      const id = `widget ${view}/${c.containerName}`
      if (c.height % 28) warn(`${id}: height ${c.height} clips a line (lines are 28 px)`)
      if (utf8(c.content ?? '') > 32) fail(`${id}: initial content over 32 bytes`)
      const b = m.bindings?.[c.containerName]
      if (!b) continue
      const values = b.template ? Object.values(b.values ?? {}).map(x => resolve(x.from)) : [resolve(b.from)]
      if (values.some(x => x === undefined)) fail(`${id}: defaultData does not resolve this binding`)
      else if (!b.template && utf8(String(values[0])) > 32) warn(`${id}: default text is over the 32-byte initial budget`)
    }
  }
  for (const [k, c] of Object.entries(m.config ?? {})) if (c.required && m.defaultData?.config?.[k] === undefined) warn(`widget: required setting "${k}" has no sample in defaultData.config`)
}

console.log(failed ? `\n${failed} to fix, ${warned} to review` : `\nReady to pack${warned ? `, ${warned} to review` : ''}`)
process.exit(failed ? 1 : 0)
