# Display and design

Contents: [Canvas](#canvas) · [Text](#text) · [Glyphs](#glyphs) · [Images](#images) · [Layouts](#layouts) · [Choosing an update](#choosing-an-update) · [Phone page](#phone-page)

## Canvas

576 x 288 px, origin top left, 16 levels of green. Black is unlit, so the real world shows through. There is no fill, no HTML and no CSS on the glasses: only text, list and image containers at fixed positions, with an optional border.

Design for a glance while walking or talking:

- One idea per screen. Ten full-width lines fit, but three to five is easier to read.
- Leave the middle clear when the wearer needs to see through it.
- Use brightness for hierarchy, two levels apart: 4 for the answer, 2 for labels and hints. Level 0 may be invisible.
- Give every input a visible response, including "Loading" and errors.
- Show the available gestures in a dim hint line until they are obvious.

## Text

One proportional font, one size, 27 px per line, always left and top aligned. No bold, no sizes, no alignment.

Measure with `@evenrealities/pretext`, which carries the firmware's glyph widths. Character counts are unreliable.

- `getTextWidth(text)`: width of one line.
- `measureTextWrap(text, innerWidth)`: `lineCount`, `height`, `lineWidths`.
- `pxTruncate(text, px)`: adds `...`. With a budget under 15 px it still returns `...` and overflows.
- `getAdvW(codePoint)`: 0 means the glyph is missing.

Inner width is container width minus padding and border on both sides. Text taller than the container gets a scroll bar, even when it is over by one pixel: five lines need a height of 135, and 134 shows a bar. Only the capturing container scrolls. In any other, the rest of the text cannot be reached, so make it fit.

In the capturing container, swipes scroll natively and your app sees `textEvent` only at the top or bottom edge. If you want every swipe as a command, keep the text short enough to fit.

The starter's `text.ts` has `center`, `progressBar`, `paginate` (respects lines, bytes and scripts without spaces) and `missingGlyphs`.

## Glyphs

Missing characters are dropped silently. Checked with pretext and drawn correctly in the simulator:

- Bars and lines: `━ ─ █ ▇ ▆ ▅ ▄ ▃ ▂ ▁ │ ╭ ╮ ╰ ╯`
- Arrows: `→ ← ↑ ↓ ▲ △ ▶ ▷ ▼ ▽ ◀ ◁`
- Marks: `● ○ ■ □ ★ ☆ • · ♠ ♣ ♥ ° × €`
- Latin, Cyrillic, Greek, Chinese, Japanese and Korean text

**Missing**: `✓ ✗ ⚠ ⏸ ▮ ☀ ♦`. Use `●` and `○`, or words. The FAQ says emoji are unsupported while pretext 0.1.4 includes an emoji font, so avoid emoji unless tested on hardware.

## Images

- 20-288 x 20-144 px each, four per page. A 2 x 2 grid of 288 x 144 tiles covers the whole display: `fullScreenPage` and `sendFullScreen` in `assets/modules/image.ts`.
- Create the container first, then send data. It is blank until then.
- Send PNG bytes at the container's exact size.
- A full-screen refresh takes about 800 ms on hardware. The SDK also holds the image path for 100 ms per send. Design for occasional updates, not animation.
- Brightness is not linear. In the simulator, gray levels from about 150 of 255 upward all show at full brightness, so photos lose their highlights. `toPng(source, w, h, { dither: true, white: 150 })` in `assets/modules/image.ts` keeps them. Line art is fine as is. Check on glasses.
- Images cannot capture input. Put a full-screen text container with content `' '` and `isEventCapture: 1` behind them.

## Layouts

The starter's `Page` type describes these directly. Array order is back to front.

**Menu**: a dim title at y 0, height 32, and a capturing list from y 40. List rows are 40 px, so six fit in 248 px. The firmware draws the selection and scrolls.

**Status**: title (dim), main value (bright, capturing), hint (dim), with gaps between. Update with `setText`.

**Reader**: body 576 x 251 with 4 px padding, which holds nine lines, and a dim page counter below. Paginate, then `setText` on swipe.

**Image**: capturing blank text behind, image in front, caption below.

**Cards**: up to eight text containers with borders. To show selection, change `borderWidth`, which needs a rebuild and flickers. A `▶` prefix moved with `setText` does not.

Lists cannot change in place. For live values in rows, use text containers.

## Choosing an update

| Change | Call | Cost |
|---|---|---|
| Text or brightness | `textContainerUpgrade` | Fast, no flicker |
| Image content | `updateImageRawData` | 0.5 to 2 s |
| Layout, list items, borders, menu | `rebuildPageContainer` | Full redraw, flicker |

## Phone page

The WebView is also a visible page in the phone app. Use it for sign-in, settings, long text entry and a mirror of the glasses. It should never be a blank page. Normal responsive web rules apply, with light and dark themes.

Even's published phone palette: text `#232323` / `#FFFFFF`, background `#FFFFFF` / `#111111`, surface `#EEEEEE` / `#1A1A1A`, accent `#FEF991` used sparingly. Keep display green for the glasses. Body text is 16 px, screen edge padding 20 px.

Figma guidelines are linked from https://hub.evenrealities.com/docs/build/design-guidelines
