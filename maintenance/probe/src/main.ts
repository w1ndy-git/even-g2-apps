// Page that asks the simulator what it accepts. Driven by ../contracts.mjs.
import * as S from '@evenrealities/even_hub_sdk'

const bridge = await S.waitForEvenAppBridge()
const text = (o = {}) => new S.TextContainerProperty({ xPosition: 0, yPosition: 0, width: 576, height: 288, containerID: 1, containerName: 'main', content: 'Hi', isEventCapture: 1, ...o })
const image = (o = {}) => new S.ImageContainerProperty({ xPosition: 0, yPosition: 0, width: 40, height: 20, containerID: 2, containerName: 'img', ...o })
const list = (items: string[]) => new S.ListContainerProperty({ xPosition: 0, yPosition: 0, width: 576, height: 288, containerID: 1, containerName: 'l', isEventCapture: 1, itemContainer: new S.ListItemContainerProperty({ itemCount: items.length, itemName: items }) })
const rebuild = (o: object, total: number) => bridge.rebuildPageContainer(new S.RebuildPageContainer({ containerTotalNum: total, ...o }))
const upgrade = (o: object) => bridge.textContainerUpgrade(new S.TextContainerUpgrade({ containerID: 1, containerName: 'main', ...o }))
const report = (id: string, value: unknown) => console.log('R ' + JSON.stringify({ [id]: value }))
const x = (n: number) => 'x'.repeat(n)

const first = () => bridge.createStartUpPageContainer(new S.CreateStartUpPageContainer({ containerTotalNum: 1, textObject: [text()] }))
await first()
report('second-create', await first())
report('text-bytes', [await rebuild({ textObject: [text({ content: x(999) })] }, 1), await rebuild({ textObject: [text({ content: x(1000) })] }, 1), await upgrade({ content: x(999) }), await upgrade({ content: x(1000) })])
report('item-bytes', [await rebuild({ listObject: [list([x(63)])] }, 1), await rebuild({ listObject: [list([x(64)])] }, 1)])
report('items', [await rebuild({ listObject: [list(Array(20).fill('a'))] }, 1), await rebuild({ listObject: [list(Array(21).fill('a'))] }, 1)])
const texts = (n: number) => rebuild({ textObject: Array.from({ length: n }, (_, i) => text({ containerID: i + 1, containerName: 'c' + i, height: 30, yPosition: i * 28, isEventCapture: i ? 0 : 1 })) }, n)
report('texts', [await texts(8), await texts(9)])
report('image-width', [await rebuild({ textObject: [text()], imageObject: [image({ width: 288 })] }, 2), await rebuild({ textObject: [text()], imageObject: [image({ width: 289 })] }, 2)])
report('captures', [await rebuild({ textObject: [text({ isEventCapture: 0 })] }, 1), await rebuild({ textObject: [text({ height: 100 }), text({ containerID: 2, containerName: 'b', yPosition: 100, height: 100 })] }, 2)])
report('silent', [await rebuild({ textObject: [text({ height: 100 }), text({ containerName: 'b', yPosition: 100, height: 100, isEventCapture: 0 })] }, 2), await rebuild({ textObject: [text({ xPosition: 200 })] }, 1), await rebuild({ textObject: [text()] }, 5), await upgrade({ containerName: 'nope', content: 'x' })])
report('fraction-throws', await rebuild({ textObject: [text({ width: 300.5 })] }, 1).then(() => false, () => true))

await rebuild({ textObject: [text()], imageObject: [image()] }, 2)
const canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 20 })
canvas.getContext('2d')!.fillRect(0, 0, 20, 20)
const url = canvas.toDataURL('image/png')
const base64 = url.split(',')[1]
const send = (imageData: string | Uint8Array) => bridge.updateImageRawData(new S.ImageRawDataUpdate({ containerID: 2, containerName: 'img', imageData }))
report('images', [await send(Uint8Array.from(atob(base64), c => c.charCodeAt(0))), await send(base64), await send(new Uint8Array(800).fill(200)), await send(url)])

// Final page: 16 gray steps across the top for the brightness check, plus a menu for the event checks.
const steps = Object.assign(document.createElement('canvas'), { width: 256, height: 20 })
const paint = steps.getContext('2d')!
for (let i = 0; i < 16; i++) { paint.fillStyle = `rgb(${i * 17},${i * 17},${i * 17})`; paint.fillRect(i * 16, 0, 16, 20) }
await rebuild({ textObject: [text({ content: ' ' })], imageObject: [image({ width: 256 })], menuObject: new S.MenuContainerProperty({ menuItems: [new S.MenuItemProperty({ itemID: 1, itemName: 'Go' })] }) }, 2)
await send(Uint8Array.from(atob(steps.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0)))
bridge.onEvenHubEvent(event => {
  const { sysEvent, textEvent, menuItemClickEvent } = event
  console.log('EVT ' + JSON.stringify({ sysEvent, textEvent, menuItemClickEvent }))
})
console.log('PROBE_DONE')
