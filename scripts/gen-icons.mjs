// The Corner card logo of the design guide (D51): a white card with 52 and the four suits, on ink. Run: node scripts/gen-icons.mjs
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'

const INK = '#1D2147'

// The suit shapes of the guide, each drawn on a 24 x 24 box.
const peak = '<path d="M1 21L8.6 4.6Q9.4 3 10.2 4.6L13.6 11.6L15.2 8.9Q16 7.6 16.8 8.9L23 21Z"/>'
const ring = '<path fill-rule="evenodd" d="M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20Zm0 5.2a4.8 4.8 0 1 1 0 9.6a4.8 4.8 0 1 1 0-9.6Z"/>'
const dawn = '<path d="M2 13.8A10 10 0 0 1 22 13.8Z"/><path d="M3.4 16.3H20.6a.95.95 0 0 1 0 1.9H3.4a.95.95 0 0 1 0-1.9Z"/><path d="M7.6 20.3H16.4a.95.95 0 0 1 0 1.9H7.6a.95.95 0 0 1 0-1.9Z"/>'
const pair = '<path fill-rule="evenodd" d="M8.4 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14ZM15.6 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14Z"/>'
// “52” in Bitter 800 as an outline, 100 high and centred on 0, 0.
const number = '<path d="M-38.9 50Q-54.5 50 -71.4 42.5L-65.2 26.1Q-59.3 28.7 -53.5 30.2Q-47.7 31.7 -42.6 31.7Q-38 31.7 -34.5 30.2Q-31 28.7 -29.1 25.8Q-27.2 22.8 -27.2 18.3Q-27.2 12.3 -30.6 9.6Q-34 6.8 -40.4 6Q-46.9 5.2 -55.6 5.2H-65.7L-63.8 -48.2H-6.6L-7 -30.2H-47.1L-40.4 -34.2L-41.8 -7L-48 -11.9H-39.6Q-25.8 -11.9 -17.6 -8.3Q-9.4 -4.8 -5.8 1.7Q-2.2 8.2 -2.2 16.9Q-2.2 28 -7 35.4Q-11.7 42.8 -20.1 46.4Q-28.4 50 -38.9 50ZM1.6 48.4V28.6Q16.7 16.8 26.2 8.4Q35.8 0 40.3 -6.6Q44.8 -13.3 44.8 -19.8Q44.8 -26.4 41 -29.4Q37.2 -32.5 31.1 -32.5Q28.1 -32.5 24.8 -31.8Q21.4 -31 17.8 -29.8L20.4 -33.6L17.8 -19H3.6L1.9 -44.9Q10.9 -47.4 19.3 -48.7Q27.7 -50 35.1 -50Q45.4 -50 53.1 -47.3Q60.9 -44.7 65.4 -38.7Q69.8 -32.8 69.8 -23.2Q69.8 -13 64.8 -4Q59.8 5.1 50.7 13.9Q41.5 22.7 28.8 32.5V29.9H71.4V48.4Z"/>'

const at = (x, y, scale, colour, shape) => `<g fill="${colour}" transform="translate(${x} ${y}) scale(${scale})">${shape}</g>`
const sheet = '<rect x="21" y="12" width="58" height="76" rx="9" fill="#fff"/>'
const suits = [[peak, '#C8321F'], [ring, INK], [dawn, '#2459C7'], [pair, '#0B7556']]
  .map(([shape, colour], i) => at(26 + i * 12.2, 62, 0.47, colour, shape))
  .join('')
const tilt = (body, scale) => `<g transform="rotate(-7 50 50) translate(50 50) scale(${scale}) translate(-50 -50)">${body}</g>`
const svg = (body, viewBox = '0 0 100 100') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`
const ground = (rx) => `<rect width="100" height="100" rx="${rx}" fill="${INK}"/>`

const card = sheet + at(50, 40, 0.3, INK, number) + suits
// Below 48 pixels the suits turn into specks, so the small card shows only the number.
const small = '<rect x="15" y="9" width="70" height="82" rx="11" fill="#fff"/>' + at(50, 50, 0.41, INK, number)

const icon = svg(ground(22) + tilt(card, 1))
// iOS and Android cut their own shape, so these two fill the square.
const square = svg(ground(0) + tilt(card, 1))
// The card stays inside the middle 80%, so a round crop does not touch it.
const maskable = svg(ground(0) + tilt(card, 0.83))
const favicon = svg(ground(22) + tilt(small, 1))
// Android uses only the alpha of the badge: the small card in white with the number cut out.
const badge = svg(
  `<mask id="cut">${small.replace(INK, '#000')}</mask>${tilt('<rect width="100" height="100" fill="#fff" mask="url(#cut)"/>', 1)}`,
  '4 4 92 92',
)

writeFileSync('public/favicon.svg', favicon + '\n')
for (const [name, size, source] of [
  ['favicon-32x32', 32, favicon],
  ['apple-touch-icon', 180, square],
  ['pwa-192x192', 192, icon],
  ['pwa-512x512', 512, icon],
  ['maskable-512x512', 512, maskable],
  ['badge-96x96', 96, badge],
]) {
  // Render the SVG at the target size, not small and then enlarged.
  await sharp(Buffer.from(source), { density: (72 * size) / 92 }).resize(size, size).png().toFile(`public/${name}.png`)
}
