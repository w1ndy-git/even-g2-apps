#!/usr/bin/env python3
"""Find out what Even Realities changed since the skill was last brought up to date.

  check_updates.py                     compare everything and write report.md
  check_updates.py --accept            also record the current state as the new baseline
  check_updates.py --only npm,git      skip the docs, for networks that cannot reach them

It watches the docs site section by section, the npm packages, and Even's public repositories, and
says which skill files each change touches (sources.json). state.json holds fingerprints only, never
copies of the docs. A source that cannot be read is reported as unchecked and keeps its old baseline,
so an outage never looks like a change or like "all clear". Standard library only.

Exit codes: 0 nothing changed, 10 something changed, 3 nothing changed but a whole source was unreachable.
"""
import argparse, datetime, hashlib, html.parser, json, os, re, subprocess, sys, time, urllib.error, urllib.parse, urllib.request, urllib.robotparser

HERE = os.path.dirname(os.path.abspath(__file__))
AGENT = 'even-g2-apps-watch (+https://github.com/w1ndy-git/even-g2-apps)'
VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
MAX_PAGES = 200


def fetch(url):
    request = urllib.request.Request(url, headers={'User-Agent': AGENT})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.read().decode('utf-8', 'replace')
        except urllib.error.HTTPError as err:
            if err.code < 500 or attempt == 2:
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise
        time.sleep(2 * (attempt + 1))


class Page(html.parser.HTMLParser):
    """Text of a VitePress article split by heading, plus every link on the page."""
    SKIP = {'script', 'style', 'button', 'svg'}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links, self.sections, self.heading = set(), {}, '(intro)'
        self.stack, self.article, self.skip, self.title = [], None, None, None
        self.fallback = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'a' and attrs.get('href'):
            self.links.add(attrs['href'])
        if tag in VOID:
            return
        self.stack.append(tag)
        classes = (attrs.get('class') or '').split()
        depth = len(self.stack)
        if self.article is None and 'vp-doc' in classes:
            self.article = depth
        if self.skip is None and (tag in self.SKIP or 'header-anchor' in classes or 'line-numbers-wrapper' in classes):
            self.skip = depth
        if self.article and self.skip is None and tag in ('h1', 'h2', 'h3'):
            self.title = ''

    def handle_endtag(self, tag):
        if tag not in self.stack:
            return
        while self.stack:
            depth, closed = len(self.stack), self.stack.pop()
            if closed in ('h1', 'h2', 'h3') and self.title is not None:
                name = ' '.join(self.title.split()) or '(untitled)'
                base, n = name, 2
                while name in self.sections:
                    name, n = f'{base} ({n})', n + 1
                self.heading, self.title = name, None
                self.sections[name] = []
            if self.skip == depth:
                self.skip = None
            if self.article == depth:
                self.article = 0  # done, do not reopen
            if closed == tag:
                break

    def handle_data(self, data):
        if self.skip is not None:
            return
        if self.title is not None:
            self.title += data
        elif self.article:
            self.sections.setdefault(self.heading, []).append(data)
        elif self.article is None:
            self.fallback.append(data)

    def fingerprints(self):
        # Heading names are safe for a table cell: no pipes, backticks or line breaks.
        clean = lambda s: re.sub(r'[^\w .,:()/&+\'-]', '', s)[:80]
        if not self.sections:
            self.sections = {'(whole page)': self.fallback}
        return {clean(k): hashlib.sha256(' '.join(' '.join(v).split()).encode()).hexdigest()[:16] for k, v in self.sections.items()}


def read_docs(cfg):
    robots = urllib.robotparser.RobotFileParser()
    try:
        robots.parse(fetch(cfg['root'] + '/robots.txt').splitlines())
    except urllib.error.HTTPError:
        robots.parse([])
    todo, seen, pages, errors = [cfg['start']], {cfg['start']}, {}, []
    while todo and len(pages) + len(errors) < MAX_PAGES:
        path = todo.pop(0)
        url = cfg['root'] + path
        if not robots.can_fetch(AGENT, url):
            errors.append(f'{path}: disallowed by robots.txt')
            continue
        try:
            page = Page()
            page.feed(fetch(url))
        except Exception as err:
            errors.append(f'{path}: {err}')
            continue
        pages[path] = page.fingerprints()
        for link in sorted(page.links):
            target = urllib.parse.urlparse(urllib.parse.urljoin(url, link))
            clean = re.sub(r'(/index)?(\.html)?/?$', '', target.path)
            if target.netloc == urllib.parse.urlparse(cfg['root']).netloc and target.path.startswith(cfg['prefix']) \
                    and not re.search(r'\.\w{2,5}$', clean) and clean + '/' != cfg['prefix'] and clean not in seen:
                seen.add(clean)
                todo.append(clean)
        time.sleep(0.3)
    if not pages:
        raise RuntimeError('; '.join(errors[:3]) or 'no pages')
    return pages, errors


def read_npm(names):
    out = {}
    for name in names:
        meta = json.loads(fetch(f'https://registry.npmjs.org/{name}/latest'))
        out[name] = {'version': meta['version'], 'min_app_version': meta.get('minAppVersion')}
    return out


def read_git(urls):
    out = {}
    for url in urls:
        # Never prompt for credentials: a repository that went private should fail, not hang.
        done = subprocess.run(['git', 'ls-remote', url, 'HEAD'], capture_output=True, text=True, timeout=60, env={**os.environ, 'GIT_TERMINAL_PROMPT': '0'})
        if done.returncode or not done.stdout.split():
            raise RuntimeError(done.stderr.strip()[:200] or f'no HEAD in {url}')
        out[url] = done.stdout.split()[0]
    return out


def covering(covers, path):
    best = max((p for p in covers if path == p or path.startswith(p + '/')), key=len, default=None)
    return covers[best] if best else ['(new area: decide where it belongs)']


def compare(sources, old, new):
    rows = []
    for name, now in (new.get('npm') or {}).items():
        was = (old.get('npm') or {}).get(name)
        if was != now:
            note = f"{was['version'] if was else 'new'} → {now['version']}"
            if was and was['min_app_version'] != now['min_app_version']:
                note += f", app floor {was['min_app_version']} → {now['min_app_version']}"
            rows.append((f"[{name}](https://www.npmjs.com/package/{name}?activeTab=readme)", note, sources['npm'][name]))
    for url, now in (new.get('git') or {}).items():
        was = (old.get('git') or {}).get(url)
        if was != now:
            repo = url.removesuffix('.git')
            rows.append((f"[{repo.split('/')[-1]}]({repo})", f'[new commits]({repo}/compare/{was[:12]}...{now[:12]})' if was else 'first seen', sources['git'][url]))
    root, covers = sources['docs']['root'], sources['docs']['covers']
    before, after = old.get('docs') or {}, new.get('docs') or {}
    if before and after:
        for path in sorted(before.keys() | after.keys()):
            was, now = before.get(path), after.get(path)
            if was == now:
                continue
            if now is None:
                note = 'page removed'
            elif was is None:
                note = 'new page: ' + ', '.join(list(now)[:8])
            else:
                parts = [('changed', [s for s in now if s in was and was[s] != now[s]]), ('added', [s for s in now if s not in was]), ('removed', [s for s in was if s not in now])]
                note = '; '.join(f"{label}: {', '.join(items[:8])}" for label, items in parts if items)
            rows.append((f'[{path}]({root}{path})', note, covering(covers, path)))
    return rows


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--accept', action='store_true')
    ap.add_argument('--only', default='npm,git,docs')
    ap.add_argument('--report', default='report.md')
    ap.add_argument('--state', default=os.path.join(HERE, 'state.json'))
    ap.add_argument('--docs-root', help='override, for tests')
    args = ap.parse_args()
    with open(os.path.join(HERE, 'sources.json'), encoding='utf-8') as f:
        sources = json.load(f)
    if args.docs_root:
        sources['docs']['root'] = args.docs_root
    old = {}
    if os.path.exists(args.state):
        with open(args.state, encoding='utf-8') as f:
            old = json.load(f)

    wanted, new, unchecked, down = args.only.split(','), {}, [], False
    for kind, read in (('npm', lambda: read_npm(sources['npm'])), ('git', lambda: read_git(sources['git'])), ('docs', lambda: read_docs(sources['docs']))):
        if kind not in wanted:
            unchecked.append(f'{kind}: skipped')
            continue
        try:
            result = read()
            if kind == 'docs':
                result, errors = result
                unchecked += [f'docs {e}' for e in errors]
                for error in errors:  # keep what we knew about a page we could not read
                    path = error.split(': ')[0]
                    if path in (old.get('docs') or {}):
                        result[path] = old['docs'][path]
            new[kind] = result
        except Exception as err:
            unchecked.append(f'{kind}: {err}')
            down = True

    rows = compare(sources, old, new)
    baseline = 'docs' in new and not old.get('docs')
    lines = ['# Even Realities changes since the last update', '']
    if rows:
        lines += ['| Source | What changed | Skill files to review |', '|---|---|---|']
        lines += [f"| {a} | {b} | {', '.join(f'`{f}`' for f in files)} |" for a, b, files in rows]
    else:
        lines.append('No changes found in what was checked.')
    if baseline:
        lines += ['', f"The docs have no baseline yet ({len(new['docs'])} pages read). Run the Watch workflow with *accept* to record one."]
    if unchecked:
        lines += ['', '**Not checked**', ''] + [f'- {u}' for u in unchecked]
    lines += ['', f"Last baseline: {old.get('accepted', 'none')}. To act on this, follow `AGENTS.md`."]
    with open(args.report, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')
    print('\n'.join(lines))

    if args.accept:
        merged = {**old, **new, 'accepted': datetime.date.today().isoformat()}
        with open(args.state, 'w', encoding='utf-8') as f:
            json.dump(merged, f, indent=1, sort_keys=True, ensure_ascii=False)
            f.write('\n')
        print(f'\nBaseline written to {args.state}')
    sys.exit(10 if rows else 3 if down else 0)


if __name__ == '__main__':
    main()
