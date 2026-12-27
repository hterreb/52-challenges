// Placeholder icons: a card shape on a dark ground. Run: node scripts/gen-icons.mjs
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1D2147"/><rect x="156" y="116" width="200" height="280" rx="24" fill="#E9F0EC"/><circle cx="256" cy="256" r="48" fill="#F0AE1B"/></svg>`

writeFileSync('public/favicon.svg', svg + '\n')
for (const [name, size] of [['pwa-192x192', 192], ['pwa-512x512', 512], ['maskable-512x512', 512], ['apple-touch-icon', 180]]) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(`public/${name}.png`)
}
