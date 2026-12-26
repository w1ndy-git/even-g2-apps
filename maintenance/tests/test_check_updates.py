"""python3 -m unittest discover maintenance/tests"""
import http.server, json, os, subprocess, sys, tempfile, threading, unittest

SCRIPT = os.path.join(os.path.dirname(__file__), '..', 'check_updates.py')


def page(body, links=()):
    # Same nesting VitePress 2 produces: sidebar links, then .vp-doc with anchors inside headings.
    nav = ''.join(f'<a class="VPLink link" href="{l}"><p>x</p></a>' for l in links)
    return (f'<!DOCTYPE html><html><head><meta charset="utf-8"><script>var h="{len(body)}"</script></head><body><div id="app"><nav>{nav}</nav>'
            f'<main class="main"><div class="vp-doc external"><div>{body}</div></div></main><footer>Last updated: now</footer></div></body></html>')


def h(level, text):
    return f'<h{level} id="x" tabindex="-1">{text} <a class="header-anchor" href="#x" aria-label="Permalink">\u200b</a></h{level}>'


START = '/docs/get-started/overview'
DISPLAY = '/docs/build/display'


class CheckUpdates(unittest.TestCase):
    def setUp(self):
        self.site = {START: page(h(1, 'Overview') + '<p>Hi</p>', [DISPLAY, START, 'https://elsewhere.test/docs/x', '/docs/imgs/icon.svg']),
                     DISPLAY: page(h(1, 'Display') + '<p>Intro</p>' + h(2, 'Limits') + '<p>Max 8<br>rows</p><div class="language-ts"><button class="copy"></button><pre><code>a</code></pre></div>' + h(2, 'Fonts') + '<p>One</p>', [START])}
        site = self.site

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                body = site.get(self.path)
                self.send_response(200 if body else 404)
                self.end_headers()
                self.wfile.write((body or 'missing').encode())

            def log_message(self, *args):
                pass
        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.dir = tempfile.TemporaryDirectory()
        self.state = os.path.join(self.dir.name, 'state.json')

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.dir.cleanup()

    def run_check(self, *extra):
        report = os.path.join(self.dir.name, 'report.md')
        done = subprocess.run([sys.executable, SCRIPT, '--only', 'docs', '--docs-root', f'http://127.0.0.1:{self.server.server_port}', '--state', self.state, '--report', report, *extra],
                              capture_output=True, text=True, env={**os.environ, 'NO_PROXY': '127.0.0.1', 'no_proxy': '127.0.0.1'})
        with open(report, encoding='utf-8') as f:
            return done.returncode, f.read()

    def test_baseline_then_quiet(self):
        code, report = self.run_check('--accept')
        self.assertEqual(code, 0)
        self.assertIn('no baseline yet (2 pages read)', report)
        with open(self.state, encoding='utf-8') as f:
            docs = json.load(f)['docs']
        self.assertEqual(list(docs[DISPLAY]), ['Display', 'Fonts', 'Limits'])
        self.assertEqual(self.run_check(), (0, self.run_check()[1]))

    def test_reports_section_and_skill_file(self):
        self.run_check('--accept')
        self.site[DISPLAY] = self.site[DISPLAY].replace('Max 8', 'Max 9')
        code, report = self.run_check()
        self.assertEqual(code, 10)
        self.assertIn('changed: Limits |', report)
        self.assertIn('display-and-design.md', report)

    def test_footer_and_scripts_do_not_count(self):
        self.run_check('--accept')
        self.site[DISPLAY] = self.site[DISPLAY].replace('Last updated: now', 'Last updated: later').replace('var h', 'var z')
        self.assertEqual(self.run_check()[0], 0)

    def test_unreadable_page_is_not_a_removal(self):
        self.run_check('--accept')
        del self.site[DISPLAY]
        code, report = self.run_check()
        self.assertEqual(code, 0)
        self.assertIn('Not checked', report)
        self.assertNotIn('removed', report)

    def test_outage_is_not_all_clear(self):
        self.run_check('--accept')
        self.site.clear()
        self.assertEqual(self.run_check()[0], 3)

    def test_heading_cannot_break_the_report(self):
        self.run_check('--accept')
        self.site[DISPLAY] = page(h(1, 'Display') + h(2, 'x` | @someone [a](http://b)'))
        self.assertNotRegex(self.run_check()[1], r'@someone|\]\(http://b')


if __name__ == '__main__':
    unittest.main()
