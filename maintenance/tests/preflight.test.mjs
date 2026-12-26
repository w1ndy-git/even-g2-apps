import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const skill = fileURLToPath(new URL('../../skills/even-g2-apps/', import.meta.url))
const read = f => JSON.parse(fs.readFileSync(path.join(skill, f), 'utf8'))
const sdk = read('references/verified.json').packages['@evenrealities/even_hub_sdk']

/** Build a throwaway app and return the FAIL and WARN lines. */
function preflight({ app = {}, src = '', widget, html = '<script src="./a.js"></script>' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'even-pre-'))
  const write = (f, body) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), typeof body === 'string' ? body : JSON.stringify(body)) }
  try {
    fs.cpSync(path.join(skill, 'assets/starter/src'), path.join(dir, 'src'), { recursive: true })
    if (src) write('src/extra.ts', src)
    write('app.json', { ...read('assets/starter/app.json'), package_id: 'dev.test.focus', ...app })
    write('package.json', read('assets/starter/package.json'))
    write('node_modules/@evenrealities/even_hub_sdk/package.json', { version: sdk })
    write('dist/index.html', html)
    if (widget) {
      const m = read('assets/widget/manifest.json'), l = read('assets/widget/layout.json')
      m.data.endpoint = m.data.request.url = 'https://api.test.dev/w'
      widget(m, l)
      write('dist/widget/manifest.json', m)
      write('dist/widget/layout.json', l)
    }
    const later = new Date(Date.now() + 5000)
    fs.utimesSync(path.join(dir, 'dist/index.html'), later, later)
    const run = spawnSync(process.execPath, [path.join(skill, 'scripts/preflight.mjs'), dir], { encoding: 'utf8' })
    const lines = run.stdout.split('\n').filter(l => /^(FAIL|WARN)/.test(l)).join('\n')
    assert.equal(run.status, lines.includes('FAIL') ? 1 : 0, run.stderr)
    return lines
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}
const net = whitelist => ({ permissions: [{ name: 'network', desc: 'd', whitelist }] })
const call = "fetch('https://api.test.dev/x')"

test('clean apps pass without remarks', () => {
  assert.equal(preflight(), '')
  assert.equal(preflight({ app: net(['https://api.test.dev']), src: call }), '')
  assert.equal(preflight({ widget() {} }), '')
  assert.equal(preflight({ src: 'b.audioControl(false)' }), '')
  assert.equal(preflight({ src: '// b.getAppLocation()\n/* captureImageFromCamera() */' }), '')
})

const problems = {
  'name with Even': [{ app: { name: 'Even Notes' } }, /FAIL.*"Even"/],
  'empty whitelist': [{ app: net([]), src: call }, /FAIL.*empty whitelist/],
  'bare host': [{ app: net(['api.test.dev']), src: call }, /FAIL.*full origin/],
  wildcard: [{ app: net(['https://*.test.dev']), src: call }, /FAIL.*wildcards/],
  'whitelist path': [{ app: net(['https://api.test.dev/v1']), src: call }, /FAIL.*bare origin/],
  'host not listed': [{ app: net(['https://other.dev']), src: call }, /WARN.*not in the network whitelist/],
  'undeclared mic': [{ src: 'b.audioControl(on)' }, /FAIL.*g2-microphone/],
  'unused permission': [{ app: { permissions: [{ name: 'camera', desc: 'd' }] } }, /FAIL.*camera.*unused/],
  'phantom SDK function': [{ src: 'setBackgroundState("a", f)' }, /FAIL.*setBackgroundState/],
  'flattened event type': [{ src: 'const t = e.sysEvent?.eventType ?? 0' }, /FAIL.*envelope/],
  'compiled secret': [{ src: 'const k = import.meta.env.VITE_STT_API_KEY' }, /FAIL.*VITE_/],
  'old min SDK': [{ app: { min_sdk_version: '0.0.1' } }, /WARN.*below the installed SDK/],
  'future min SDK': [{ app: { min_sdk_version: '9.0.0' } }, /FAIL.*newer than the installed SDK/],
  'no languages': [{ app: { supported_languages: [] } }, /FAIL.*supported_languages/],
  'missing glyph': [{ src: "const a = '✓ done'" }, /WARN.*missing from the glasses font/],
  'absolute assets': [{ html: '<script src="/a.js"></script>' }, /WARN.*base: '\.\/'/],
  'widget image size': [{ widget(m, l) { l.card.imageObject = [{ containerID: 9, containerName: 'p', xPosition: 0, yPosition: 180, width: 101, height: 101 }]; l.card.containerTotalNum = 3 } }, /FAIL.*20-100 px/],
  'widget sample data': [{ widget(m) { m.defaultData.response = {} } }, /FAIL.*does not resolve/],
  'widget line height': [{ widget(m, l) { l.card.textObject[0].height = 30 } }, /WARN.*clips a line/],
  'widget example URL': [{ widget(m) { m.data.endpoint = 'https://api.example.com/w' } }, /FAIL.*example URL/],
}
for (const [name, [input, expected]] of Object.entries(problems)) test(`finds: ${name}`, () => assert.match(preflight(input), expected))
