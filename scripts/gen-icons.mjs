// The app icon of the design guide: a white card with the four suits on ink. Run: node scripts/gen-icons.mjs
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'

const INK = '#1D2147'

// The suit shapes of the guide, each drawn on a 24 x 24 box.
const peak = '<path d="M1 21L8.6 4.6Q9.4 3 10.2 4.6L13.6 11.6L15.2 8.9Q16 7.6 16.8 8.9L23 21Z"/>'
const ring = '<path fill-rule="evenodd" d="M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20Zm0 5.2a4.8 4.8 0 1 1 0 9.6a4.8 4.8 0 1 1 0-9.6Z"/>'
const dawn = '<path d="M2 13.8A10 10 0 0 1 22 13.8Z"/><path d="M3.4 16.3H20.6a.95.95 0 0 1 0 1.9H3.4a.95.95 0 0 1 0-1.9Z"/><path d="M7.6 20.3H16.4a.95.95 0 0 1 0 1.9H7.6a.95.95 0 0 1 0-1.9Z"/>'
const pair = '<path fill-rule="evenodd" d="M8.4 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14ZM15.6 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14Z"/>'

const suits = (colours) =>
  [[peak, 11, 9], [ring, 18.3, 9], [dawn, 11, 18.5], [pair, 18.3, 18.5]]
    .map(([shape, x, y], i) => `<g fill="${colours[i]}" transform="translate(${x} ${y}) scale(.29)">${shape}</g>`)
    .join('')
const sheet = (fill) => `<rect x="9" y="5.5" width="18" height="25" rx="3.2" fill="${fill}"/>`
const svg = (body, viewBox = '0 0 36 36') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`

const card = `<g transform="rotate(-7 18 18)">${sheet('#fff')}${suits(['#C8321F', INK, '#2459C7', '#0B7556'])}</g>`
const icon = svg(`<rect width="36" height="36" rx="8" fill="${INK}"/>${card}`)
// iOS and Android cut their own shape, so these two fill the square.
const square = svg(`<rect width="36" height="36" fill="${INK}"/>${card}`)
// The card stays inside the middle 80%, so a round crop does not touch it.
const maskable = svg(`<rect width="36" height="36" fill="${INK}"/><g transform="translate(18 18) scale(.92) translate(-18 -18)">${card}</g>`)
// Android uses only the alpha of the badge: the card in white with the suits cut out.
const badge = svg(
  `<mask id="cut">${sheet('#fff')}${suits(['#000', '#000', '#000', '#000'])}</mask><g transform="rotate(-7 18 18)"><rect width="36" height="36" fill="#fff" mask="url(#cut)"/></g>`,
  '4 4 28 28',
)

writeFileSync('public/favicon.svg', icon + '\n')
for (const [name, size, source] of [
  ['favicon-32x32', 32, icon],
  ['apple-touch-icon', 180, square],
  ['pwa-192x192', 192, icon],
  ['pwa-512x512', 512, icon],
  ['maskable-512x512', 512, maskable],
  ['badge-96x96', 96, badge],
]) {
  // Render the SVG at the target size, not small and then enlarged.
  await sharp(Buffer.from(source), { density: (72 * size) / 28 }).resize(size, size).png().toFile(`public/${name}.png`)
}
