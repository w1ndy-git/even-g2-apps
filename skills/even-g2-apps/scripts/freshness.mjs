#!/usr/bin/env node
// Is this skill behind Even's tools?  node freshness.mjs [APP_DIR]
// Compares references/verified.json with npm and, if given, with what an app has installed. Changes nothing.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const verified = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../references/verified.json'), 'utf8'))
const root = process.argv[2]
const days = Math.floor((Date.now() - Date.parse(verified.date)) / 86_400_000)
const older = (a, b) => { const [x, y] = [a, b].map(v => v.split(/[.-]/).map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false }

console.log(`Skill checked ${verified.date} (${days} days ago)\n`)
let behind = false
const rows = await Promise.all(Object.entries(verified.packages).map(async ([name, version]) => {
  const latest = await fetch(`https://registry.npmjs.org/${name}/latest`, { signal: AbortSignal.timeout(8000) }).then(r => (r.ok ? r.json() : null)).then(m => m?.version ?? null, () => null)
  const file = root && path.join(root, 'node_modules', name, 'package.json')
  const installed = file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).version : null
  const notes = []
  if (!latest) notes.push('npm not reachable')
  else if (older(version, latest)) { behind = true; notes.push('NEWER than this skill: read its changelog') }
  if (installed && latest && older(installed, latest)) notes.push('app is behind npm')
  if (installed && older(version, installed)) notes.push('app is ahead of this skill: trust its types')
  return [name, version, latest ?? '?', ...(root ? [installed ?? '-'] : []), notes.join('; ')]
}))
const table = [['package', 'checked', 'npm', ...(root ? ['app'] : []), ''], ...rows]
const widths = table[0].map((_, i) => Math.max(...table.map(r => r[i].length)))
for (const r of table) console.log(r.map((c, i) => c.padEnd(widths[i])).join('  ').trimEnd())
if (behind) console.log(`\nSkill updates: ${verified.source}`)
