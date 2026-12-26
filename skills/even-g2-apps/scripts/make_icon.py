#!/usr/bin/env python3
"""Turn a 12x12 text drawing into a store icon that passes Even Hub's pixel rules.

  make_icon.py drawing.txt icon.png

drawing.txt: 12 lines of 12 characters. '#' is lit; '.' or a space is off.
Each character becomes one 2x2 block, so the result is always 24x24, opaque #F4F4F4 on
transparent, with every lit pixel in an aligned 2x2 block. Freehand 24x24 art usually is not.
"""
import struct, sys, zlib


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    with open(sys.argv[1], encoding='utf-8') as f:
        rows = [line.rstrip('\r\n') for line in f]
    while rows and not rows[-1].strip():
        rows.pop()
    if len(rows) != 12 or any(len(r) > 12 for r in rows):
        sys.exit(f'Need 12 lines of at most 12 characters, got {len(rows)} lines, longest {max(map(len, rows), default=0)}.')
    if set(''.join(rows)) - set('#. '):
        sys.exit("Use only '#', '.' and spaces.")
    rows = [r.ljust(12) for r in rows]
    if not any('#' in r for r in rows):
        sys.exit('The drawing is empty.')
    lit, off = b'\xf4\xf4\xf4\xff', b'\0\0\0\0'
    raw = b''.join((b'\0' + b''.join((lit if c == '#' else off) * 2 for c in r)) * 2 for r in rows)
    chunk = lambda k, d: struct.pack('>I', len(d)) + k + d + struct.pack('>I', zlib.crc32(k + d))
    with open(sys.argv[2], 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 24, 24, 8, 6, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
    print(f'Wrote {sys.argv[2]} (24x24)')


if __name__ == '__main__':
    main()
