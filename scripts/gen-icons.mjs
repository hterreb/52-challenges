// The Turnover logo of the design guide (D51): a 5 on ink, turned over, is the 2 on pink. Run: node scripts/gen-icons.mjs
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'

const INK = '#1D2147'
const PINK = '#FFC3CB'

// The 5 on a 100 x 100 box, in the left half. The 2 is the same path, mirrored at the middle.
const five = 'M40 25H16V48H30Q40 48 40 58V65Q40 75 30 75H13'
const digit = (colour) => `<path d="${five}" fill="none" stroke="${colour}" stroke-width="10" stroke-linejoin="round"/>`
const turned = (shape) => `<g transform="translate(100 0) scale(-1 1)">${shape}</g>`
const sized = (shape, scale) => `<g transform="translate(50 50) scale(${scale}) translate(-50 -50)">${shape}</g>`
const svg = (body, viewBox = '0 0 100 100') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`

const logo = (scale) =>
  `<path fill="${PINK}" d="M0 0H100V100H0Z"/><path fill="${INK}" d="M0 0H50V100H0Z"/>${sized(digit(PINK) + turned(digit(INK)), scale)}`
const icon = svg(`<clipPath id="tile"><rect width="100" height="100" rx="22"/></clipPath><g clip-path="url(#tile)">${logo(0.88)}</g>`)
// iOS and Android cut their own shape, so these two fill the square.
const square = svg(logo(0.88))
// The digits stay inside the middle 80%, so a round crop does not touch them.
const maskable = svg(logo(0.8))
// Android uses only the alpha of the badge: the two digits in white.
const badge = svg(digit('#fff') + turned(digit('#fff')), '8 8 84 84')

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
  await sharp(Buffer.from(source), { density: (72 * size) / 84 }).resize(size, size).png().toFile(`public/${name}.png`)
}
