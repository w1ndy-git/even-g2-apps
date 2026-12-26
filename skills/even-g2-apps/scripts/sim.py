#!/usr/bin/env python3
"""Drive the Even Hub simulator (0.9.1+) from a script, headless on Linux.

  sim.py --project APP_DIR --url http://localhost:5173 STEP [STEP ...]

Steps run in order:
  up down click double_click long_press long_press_release context_menu   send an input
  expect:TEXT   wait up to 10 s for console output containing TEXT, else fail
  absent:TEXT   fail if TEXT has appeared in the console so far
  shot:FILE     save the glasses display as PNG on black
  pixel:X,Y     print the brightness (0-255) of one pixel
  lit:N         fail if fewer than N pixels are lit (catches blank screens)
  wait:SECONDS  pause

Starts the simulator from APP_DIR/node_modules and stops it afterwards. With --attach PORT it
uses one that is already running. The dev server must already be up. Exits 1 on any failure,
and always reports uncaught errors from the app.
Linux needs: apt-get install -y libwebkit2gtk-4.1-0 xvfb xauth
"""
import argparse, json, os, shutil, signal, struct, subprocess, sys, time, urllib.request, zlib

INPUTS = {'up', 'down', 'click', 'double_click', 'long_press', 'long_press_release', 'context_menu'}
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # never proxy localhost


def decode(png):
    """RGBA rows from the simulator's 8-bit RGBA PNG."""
    pos, data, width, height = 8, b'', 0, 0
    while pos < len(png):
        size, kind = struct.unpack('>I4s', png[pos:pos + 8])
        body = png[pos + 8:pos + 8 + size]
        if kind == b'IHDR':
            width, height, depth, color = struct.unpack('>IIBB', body[:10])
            if (depth, color) != (8, 6):
                raise ValueError('expected an 8-bit RGBA PNG')
        elif kind == b'IDAT':
            data += body
        pos += 12 + size
    raw, stride, prev, rows = zlib.decompress(data), width * 4, bytearray(width * 4), []
    for y in range(height):
        start = y * (stride + 1)
        mode, row = raw[start], bytearray(raw[start + 1:start + 1 + stride])
        for i in range(stride):
            a = row[i - 4] if i >= 4 else 0
            b = prev[i]
            c = prev[i - 4] if i >= 4 else 0
            if mode == 1: row[i] = (row[i] + a) & 255
            elif mode == 2: row[i] = (row[i] + b) & 255
            elif mode == 3: row[i] = (row[i] + (a + b) // 2) & 255
            elif mode == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                row[i] = (row[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(row)
        prev = row
    return width, height, rows


def save_on_black(png, path):
    # Brightness lives in the alpha channel; dropping it makes text and background identical.
    width, height, rows = decode(png)
    out = b''.join(b'\0' + bytes(v for x in range(width) for v in (0, row[x * 4 + 3], 0)) for row in rows)
    chunk = lambda k, d: struct.pack('>I', len(d)) + k + d + struct.pack('>I', zlib.crc32(k + d))
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(out)) + chunk(b'IEND', b''))


class Sim:
    def __init__(self, port):
        self.base, self.last, self.lines = f'http://127.0.0.1:{port}', None, []

    def get(self, path, timeout=15):
        return OPENER.open(self.base + path, timeout=timeout).read()

    def send(self, action):
        body = json.dumps({'action': action}).encode()
        OPENER.open(urllib.request.Request(self.base + '/api/input', body, {'Content-Type': 'application/json'}), timeout=10).read()

    def poll(self):
        path = '/api/console' + ('' if self.last is None else f'?since_id={self.last}')
        for e in json.loads(self.get(path))['entries']:
            if self.last is None or e['id'] > self.last:
                self.last = e['id']
                if not e['message'].startswith(('[Simulator]', '[vite]', '[ShadowTimers]', '[EvenAppBridge]')):
                    self.lines.append(e['message'])
                    print(f"  [{e['level']}] {e['message'][:300]}")

    def lit(self):
        _, _, rows = decode(self.get('/api/screenshot/glasses'))
        return sum(1 for r in rows for a in r[3::4] if a)


def launch(project, url, port):
    entry = os.path.join(project, 'node_modules/@evenrealities/evenhub-simulator/bin/index.js')
    if not os.path.exists(entry):
        sys.exit(f'Simulator not installed in {project}. Run npm install there first.')
    cmd = ['node', entry, url, '--automation-port', str(port)]
    if sys.platform.startswith('linux') and not os.environ.get('DISPLAY'):
        if not shutil.which('xvfb-run'):
            sys.exit('No display. Install: apt-get install -y libwebkit2gtk-4.1-0 xvfb xauth')
        cmd = ['xvfb-run', '-a'] + cmd
    log = open(os.path.join(project, 'simulator.log'), 'w')
    group = {} if os.name == 'nt' else {'start_new_session': True}
    return subprocess.Popen(cmd, stdout=log, stderr=log, **group)


def give_up(why, project):
    if project:
        with open(os.path.join(project, 'simulator.log'), errors='replace') as f:
            why += '\n' + ''.join(f.readlines()[-20:])
    sys.exit(why)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--project', default='.')
    ap.add_argument('--url', default='http://localhost:5173')
    ap.add_argument('--port', type=int, default=9898)
    ap.add_argument('--attach', type=int, metavar='PORT')
    ap.add_argument('steps', nargs='+')
    args = ap.parse_args()
    for s in args.steps:
        if s not in INPUTS and s.split(':')[0] not in {'expect', 'absent', 'shot', 'pixel', 'lit', 'wait'}:
            ap.error(f'unknown step {s!r}')

    proc = None if args.attach else launch(args.project, args.url, args.port)
    sim, failures = Sim(args.attach or args.port), []
    try:
        end = time.time() + 60
        while True:
            if proc and proc.poll() is not None:
                give_up('Simulator exited early.', args.project)
            if time.time() > end:
                give_up('Simulator did not answer within 60 seconds.', args.project if proc else None)
            try:
                sim.get('/api/ping', 2)
                break
            except OSError:
                time.sleep(0.5)
        for step in args.steps:
            print(step)
            kind, _, value = step.partition(':')
            if step in INPUTS:
                sim.send(step)
                time.sleep(0.6)
                sim.poll()
            elif kind == 'wait':
                time.sleep(float(value))
                sim.poll()
            elif kind == 'expect':
                end = time.time() + 10
                sim.poll()
                while not any(value in l for l in sim.lines) and time.time() < end:
                    time.sleep(0.3)
                    sim.poll()
                if not any(value in l for l in sim.lines):
                    failures.append(f'never saw {value!r}')
            elif kind == 'absent':
                sim.poll()
                if any(value in l for l in sim.lines):
                    failures.append(f'saw {value!r}')
            elif kind == 'shot':
                save_on_black(sim.get('/api/screenshot/glasses'), value)
            elif kind == 'pixel':
                x, y = map(int, value.split(','))
                print(f"  PIXEL {decode(sim.get('/api/screenshot/glasses'))[2][y][x * 4 + 3]}")
            elif kind == 'lit':
                n = sim.lit()
                print(f'  {n} lit pixels')
                if n < int(value):
                    failures.append(f'{n} lit pixels, expected at least {value}')
        failures += [l for l in sim.lines if l.startswith(('[uncaught]', '[unhandledrejection]'))]
    finally:
        if proc and proc.poll() is None:
            if os.name == 'nt':
                proc.terminate()
            else:
                os.killpg(proc.pid, signal.SIGTERM)
    for f in failures:
        print('FAIL', f)
    print('FAILED' if failures else 'OK')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
