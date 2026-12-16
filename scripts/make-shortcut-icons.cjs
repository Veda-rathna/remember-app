// Draws the home-screen shortcut icons (white line icons on the app's dark tile) into public/shortcuts/.
// Run: node scripts/make-shortcut-icons.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

// Same path style as LineIcon in src/ui.tsx (24x24, stroke, no fill)
const ICONS = {
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" />',
  task: '<rect x="4" y="4" width="16" height="16" rx="1" /><path d="m8 12.2 2.8 2.8L16.5 9" />',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />',
  today: '<circle cx="12" cy="12" r="4" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" />',
  timer: '<circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.5v4l2.5 2M9.5 3h5M12 3v3M18.5 6.5l1.5-1.5" />',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M7.5 13.5h3v3h-3z" />',
}

const svg = (body, size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<rect width="${size}" height="${size}" fill="#000"/>
<rect x="${size * 0.06}" y="${size * 0.06}" width="${size * 0.88}" height="${size * 0.88}" rx="${size * 0.2}" fill="#151518"/>
<g transform="translate(${size * 0.25} ${size * 0.25}) scale(${(size * 0.5) / 24})" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`

;(async () => {
  const out = path.join(__dirname, '..', 'public', 'shortcuts')
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch()
  const page = await browser.newPage()
  for (const [name, body] of Object.entries(ICONS)) {
    for (const size of [96, 192]) {
      await page.setViewportSize({ width: size, height: size })
      await page.setContent(`<style>html,body{margin:0;background:#000}</style>${svg(body, size)}`)
      await page.screenshot({ path: path.join(out, `${name}-${size}.png`), clip: { x: 0, y: 0, width: size, height: size } })
    }
  }
  await browser.close()
})()
