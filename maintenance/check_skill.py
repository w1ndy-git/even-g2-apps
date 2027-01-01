#!/usr/bin/env python3
"""Consistency checks for the skill's own files. Fast, offline, standard library only."""
import json, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SKILL = os.path.join(ROOT, 'skills/even-g2-apps')
problems = []


def read(*parts):
    with open(os.path.join(*parts), encoding='utf-8') as f:
        return f.read()


def need(ok, message):
    if not ok:
        problems.append(message)


body = read(SKILL, 'SKILL.md')
front = re.match(r'---\n(.*?)\n---\n', body, re.S)
need(front, 'SKILL.md has no frontmatter')
fields = dict(re.findall(r'^(\w+): (.*)$', front.group(1), re.M)) if front else {}
need(fields.get('name') == os.path.basename(SKILL), 'name must match the folder')
need(0 < len(fields.get('description', '')) <= 1024, f"description is {len(fields.get('description', ''))} characters (max 1024)")
need(not re.search(r'[<>]', fields.get('description', '')), 'description must not contain angle brackets')
need(body.count('\n') < 500, 'SKILL.md is over 500 lines')

docs = {'SKILL.md': body}
for name in sorted(os.listdir(os.path.join(SKILL, 'references'))):
    if name.endswith('.md'):
        docs['references/' + name] = read(SKILL, 'references', name)
for name, text in docs.items():
    for path in set(re.findall(r'`((?:references|scripts|assets)/[\w./-]+)`', text)):
        need(os.path.exists(os.path.join(SKILL, path)), f'{name} mentions {path}, which does not exist')
    need(name == 'SKILL.md' or text.count('\n') < 300 or 'Contents:' in text, f'{name} is long and needs a contents line')
for folder in ('references', 'scripts'):
    for name in os.listdir(os.path.join(SKILL, folder)):
        need(name.startswith('__') or f'{folder}/{name}' in body, f'SKILL.md does not mention {folder}/{name}')

verified = json.loads(read(SKILL, 'references/verified.json'))
sdk, pretext = verified['packages']['@evenrealities/even_hub_sdk'], verified['packages']['@evenrealities/pretext']
starter = json.loads(read(SKILL, 'assets/starter/package.json'))
need(starter['dependencies'] == {'@evenrealities/even_hub_sdk': sdk, '@evenrealities/pretext': pretext}, 'starter dependencies differ from verified.json (pin them exactly)')
for tool in ('evenhub-cli', 'evenhub-simulator'):
    want = '^' + verified['packages'][f'@evenrealities/{tool}']
    need(starter['devDependencies'][f'@evenrealities/{tool}'] == want, f'starter should ask for {tool} {want} (^ on a 0.x version never reaches the next minor)')
need(f'--sdk-ver {sdk}' in starter['scripts']['pack'], 'starter pack script uses another --sdk-ver')
need(json.loads(read(SKILL, 'assets/starter/app.json'))['min_sdk_version'] == sdk, 'starter app.json has another min_sdk_version')
need(sdk in docs['references/sdk-api.md'].split('\n')[0], 'sdk-api.md title names another SDK version')
need(f'--sdk-ver {sdk}' in docs['references/shipping.md'], 'shipping.md shows another --sdk-ver')
need(verified['enterprise_sdk'] in docs['references/enterprise-sdk.md'], 'enterprise-sdk.md names another version')

version = json.loads(read(ROOT, '.claude-plugin/plugin.json'))['version']
latest = re.search(r'^## (\d+\.\d+\.\d+)', read(ROOT, 'CHANGELOG.md'), re.M)
need(latest and latest.group(1) == version, 'CHANGELOG.md and plugin.json have different versions')

sources = json.loads(read(ROOT, 'maintenance/sources.json'))
targets = [f for group in (sources['docs']['covers'], sources['npm'], sources['git']) for files in group.values() for f in files]
for path in sorted(set(targets)):
    need(os.path.exists(os.path.join(SKILL, path)), f'sources.json points to {path}, which does not exist')

for problem in problems:
    print('FAIL', problem)
print('Skill files are consistent' if not problems else f'{len(problems)} to fix')
sys.exit(bool(problems))
