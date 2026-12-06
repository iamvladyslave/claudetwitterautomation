// HTML-файл в PNG: node tools/html2png.mjs <file.html> <out.png> [width] [height]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // работает и с локальной, и с глобальной установкой
import path from 'node:path';
const [file, out, w = '1600', h = '900'] = process.argv.slice(2);
if (!file || !out) { console.error('usage: html2png.mjs <file.html> <out.png> [w] [h]'); process.exit(1); }
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 });
await page.goto('file://' + path.resolve(file));
await page.waitForLoadState('networkidle').catch(() => {});
await page.evaluate(() => document.fonts && document.fonts.ready);
await page.screenshot({ path: out });
await browser.close();
console.log('saved', out);
