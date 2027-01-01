#!/usr/bin/env node
// Follows the skill's own instructions: copy the starter, install, build, check, pack, run.
// Then runs the modules in the simulator.  node maintenance/e2e.mjs [--no-sim]
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const skill = path.join(here, '../skills/even-g2-apps')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'even-e2e-'))
const kids = []
process.on('exit', () => { kids.forEach(k => k.kill()); fs.rmSync(dir, { recursive: true, force: true }) })
const run = (cmd, ...args) => { console.log(`$ ${cmd} ${args.join(' ')}`); execFileSync(cmd, args, { cwd: dir, stdio: 'inherit' }) }
const edit = (f, from, to) => { const p = path.join(dir, f), s = fs.readFileSync(p, 'utf8'); if (!s.includes(from)) throw new Error(`${f}: no ${from}`); fs.writeFileSync(p, s.replaceAll(from, to)) }

fs.cpSync(path.join(skill, 'assets/starter'), dir, { recursive: true })
edit('app.json', 'com.example.focustimer', 'com.test.focustimer')
run('npm', 'install', '--no-audit', '--no-fund', '--silent', '--ignore-scripts')
fs.cpSync(path.join(skill, 'assets/widget'), path.join(dir, 'public/widget'), { recursive: true })
edit('public/widget/manifest.json', 'api.example.com', 'api.test.dev')
run('npm', 'run', 'build', '--silent')
run('node', path.join(skill, 'scripts/preflight.mjs'), '.')
run('npm', 'run', 'pack', '--silent')

if (!process.argv.includes('--no-sim')) {
  const sim = (port, ...steps) => run('python3', path.join(skill, 'scripts/sim.py'), '--project', '.', '--url', `http://localhost:${port}`, '--port', '9896', ...steps)
  const serve = async port => { kids.push(spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { cwd: dir, stdio: 'ignore' })); await new Promise(r => setTimeout(r, 3000)) }

  await serve(5186)
  sim(5186, 'expect:APP_READY', 'lit:300', 'down', 'click', 'wait:1', 'lit:300', 'context_menu', 'down', 'click', 'click', 'double_click', 'wait:1', 'lit:300', 'double_click', 'click', 'wait:0.5', 'lit:300', 'double_click', 'down', 'click')
  kids.pop().kill()

  const cors = { 'Access-Control-Allow-Origin': '*' }
  const api = http.createServer((req, res) => {
    if (req.url === '/ok') res.writeHead(200, cors).end('{"n":1}')
    else if (req.url === '/nocors') res.end('{}')
    else if (req.url === '/500') res.writeHead(500, cors).end()
    else if (req.url === '/text') res.writeHead(200, cors).end('<html>')
    // anything else never answers
  }).listen(5185, '127.0.0.1')
  for (const f of ['net.ts', 'mic.ts', 'image.ts']) fs.copyFileSync(path.join(skill, 'assets/modules', f), path.join(dir, 'src', f))
  fs.writeFileSync(path.join(dir, 'src/main.ts'), fs.readFileSync(path.join(here, 'probe/modules.ts'), 'utf8').replace('declare const __API__: string', "const __API__ = 'http://127.0.0.1:5185'"))
  run('npx', 'tsc', '--noEmit')
  await serve(5187)
  // The simulator runs as a child process, so keep this server's event loop free: run it asynchronously.
  await new Promise((resolve, reject) => {
    const args = [path.join(skill, 'scripts/sim.py'), '--project', '.', '--url', 'http://localhost:5187', '--port', '9895', 'expect:PICTURE_READY', 'wait:0.5', 'lit:120000', `shot:${path.join(os.tmpdir(), 'even-e2e-picture.png')}`, 'expect:APP_READY', 'absent:WRONG',
      'click', 'click', 'context_menu', 'click', 'double_click', 'double_click', 'wait:1', 'expect:LOG root tap fg menu7 bg back back left root',
      // exit dialog on the root screen: No keeps the app, Yes ends it
      'double_click', 'click', 'lit:1', 'double_click', 'down', 'click', 'expect:LOG fg bg fg bg exit', 'absent:WRONG']
    spawn('python3', args, { cwd: dir, stdio: 'inherit' }).on('exit', code => (code ? reject(new Error('module checks failed')) : resolve()))
  })
  api.close()
}
console.log('\nEnd to end: OK')
process.exit(0)
