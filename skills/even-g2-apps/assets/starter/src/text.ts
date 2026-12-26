// Text layout with the firmware's own glyph metrics. The font is proportional and has one size,
// so measure instead of counting characters.
import { getAdvW, getTextWidth, measureTextWrap } from '@evenrealities/pretext'
import { LIMITS, SCREEN } from './glasses'

/** There is no alignment option: center by padding with spaces. */
export function center(text: string, width: number = SCREEN.width): string {
  const gap = Math.max(0, width - getTextWidth(text)) / 2
  return ' '.repeat(Math.round(gap / getTextWidth(' '))) + text
}

export function progressBar(fraction: number, cells = 24): string {
  const filled = Math.round(Math.min(1, Math.max(0, fraction)) * cells)
  return '━'.repeat(filled) + '─'.repeat(cells - filled)
}

/** Characters the glasses would drop silently. Run it over your UI strings in development. */
export function missingGlyphs(text: string): string[] {
  return [...new Set(text)].filter(ch => ch !== '\n' && getAdvW(ch.codePointAt(0)!) === 0)
}

/** Split long text into pages that fit an inner box (container minus padding and border) and the byte limit. */
export function paginate(text: string, width: number, height: number): string[] {
  const maxLines = Math.max(1, Math.floor(height / SCREEN.lineHeight))
  const size = (s: string) => new TextEncoder().encode(s).length
  const fits = (s: string) => measureTextWrap(s, width).lineCount <= maxLines && size(s) <= LIMITS.textBytes
  const pages: string[] = []
  let page = ''
  const push = () => { if (page.trim()) pages.push(page.trim()); page = '' }
  // Keep whitespace as tokens; fall back to characters for scripts without spaces and for long words.
  for (const token of text.split(/(\s+)/)) {
    if (fits(page + token)) { page += token; continue }
    push()
    if (fits(token)) { page = token.trimStart(); continue }
    for (const ch of token) {
      if (!fits(page + ch)) push()
      page += ch
    }
  }
  push()
  return pages.length ? pages : [' ']
}
