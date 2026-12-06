// Разбор сайта проекта: node tools/site-scan.mjs <url> <out-dir>
// Сохраняет desktop.png, mobile.png, data.json и report.md (текст, заголовки, ссылки, X-аккаунты,
// тикеры, адреса, слова soon/coming/beta, цвета, шрифты). Только читает: ничего не нажимает и не подключает.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // работает и с локальной, и с глобальной установкой
import fs from 'node:fs';
import path from 'node:path';

const [urlArg, outDir = 'scan'] = process.argv.slice(2);
if (!urlArg) { console.error('usage: site-scan.mjs <url> <out-dir>'); process.exit(1); }
const url = /^https?:\/\//.test(urlArg) ? urlArg : 'https://' + urlArg;
fs.mkdirSync(outDir, { recursive: true });

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch(proxy ? { proxy: { server: proxy } } : {});

async function shot(name, viewport, mobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  // прокрутка, чтобы подгрузились ленивые блоки
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(outDir, name + '.png'), fullPage: true });
  return { page, ctx, status: resp ? resp.status() : null };
}

const { page, status } = await shot('desktop', { width: 1440, height: 900 }, false);

const data = await page.evaluate(() => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const txt = el => (el.innerText || '').replace(/\s+/g, ' ').trim();
  const meta = n => document.querySelector(`meta[name="${n}"],meta[property="${n}"]`)?.content || '';
  const headings = [...document.querySelectorAll('h1,h2,h3')].filter(vis).map(h => ({ tag: h.tagName, text: txt(h) })).filter(h => h.text);
  const buttons = [...new Set([...document.querySelectorAll('button,a[role=button],[class*=btn],[class*=button]')].filter(vis).map(txt).filter(t => t && t.length < 60))];
  const links = [...new Set([...document.querySelectorAll('a[href]')].map(a => a.href))];
  const images = [...document.querySelectorAll('img')].filter(vis).map(i => ({ src: i.currentSrc || i.src, alt: i.alt, w: i.naturalWidth, h: i.naturalHeight }));
  const colors = {}, fonts = {};
  const add = (map, k, w) => { if (k) map[k] = (map[k] || 0) + w; };
  for (const el of document.querySelectorAll('body, body *')) {
    if (!vis(el)) continue;
    const s = getComputedStyle(el); const r = el.getBoundingClientRect(); const area = Math.min(r.width * r.height, 2e6);
    if (s.backgroundColor && !/rgba?\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor)) add(colors, 'bg ' + s.backgroundColor, area);
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (own) { add(colors, 'text ' + s.color, area / 10); add(fonts, s.fontFamily.split(',')[0].replace(/["']/g, '').trim() + ' ' + s.fontWeight, txt(el).length); }
  }
  const top = (m, n) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(e => e[0]);
  return {
    title: document.title, description: meta('description'), ogTitle: meta('og:title'), ogDescription: meta('og:description'), ogImage: meta('og:image'),
    lang: document.documentElement.lang, headings, buttons, links, images,
    text: (document.body.innerText || '').replace(/\n{3,}/g, '\n\n').trim(),
    colors: top(colors, 12), fonts: top(fonts, 6),
  };
});

const hex = c => c.replace(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/, (_, r, g, b, a) => '#' + [r, g, b].map(x => (+x).toString(16).padStart(2, '0')).join('') + (a && +a < 1 ? ` @${a}` : ''));
data.colors = data.colors.map(hex);
data.url = url; data.finalUrl = page.url(); data.httpStatus = status; data.scannedAt = new Date().toISOString();

const t = data.text;
const uniq = a => [...new Set(a)];
data.xAccounts = uniq(data.links.map(l => l.match(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:[/?#]|$)/)?.[1]).filter(h => h && !['intent', 'share', 'home', 'i'].includes(h)));
data.social = data.links.filter(l => /t\.me|telegram|discord\.(gg|com)|github\.com|dexscreener|pump\.fun|solscan|birdeye|jup\.ag|raydium/.test(l));
data.tickers = uniq(t.match(/\$[A-Za-z][A-Za-z0-9]{1,14}\b/g) || []);
data.solanaAddresses = uniq(t.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g) || []);
data.evmAddresses = uniq(t.match(/\b0x[a-fA-F0-9]{40}\b/g) || []);
data.numbers = uniq(t.match(/[$€]?\d[\d,.]*\s?(?:%|[KMB]\b|k\b|SOL\b|USD\b|x\b)|[$€]\d[\d,.]*/g) || []).slice(0, 60);
data.promised = uniq(t.split('\n').filter(l => /\b(soon|coming|beta|alpha|planned|roadmap|tba|waitlist|testnet|devnet)\b/i.test(l)).map(l => l.trim().slice(0, 200)));

await shot('mobile', { width: 390, height: 844 }, true);
await browser.close();

fs.writeFileSync(path.join(outDir, 'data.json'), JSON.stringify(data, null, 2));
const li = a => a.length ? a.map(x => '- ' + x).join('\n') : '- нет';
fs.writeFileSync(path.join(outDir, 'report.md'), `# Разбор сайта: ${data.finalUrl}
Открыт ${data.scannedAt}, HTTP ${data.httpStatus}. Скриншоты: desktop.png, mobile.png (посмотреть оба).

## Заголовок и описание
- title: ${data.title}
- description: ${data.description || data.ogDescription || 'нет'}

## Заголовки на странице
${li(data.headings.map(h => `${h.tag}: ${h.text}`))}

## Кнопки (что можно нажать)
${li(data.buttons)}

## X-аккаунты
${li(data.xAccounts.map(h => '@' + h))}

## Другие ссылки проекта
${li(data.social)}

## Тикеры
${li(data.tickers)}

## Адреса на странице (проверить глазами, что это контракт)
${li([...data.solanaAddresses, ...data.evmAddresses])}

## Числа на странице (счётчики и ленты могут быть образцом данных: в посты только после подтверждения)
${li(data.numbers)}

## Только обещано (строки со словами soon / coming / beta / roadmap…)
${li(data.promised)}

## Цвета (по площади)
${li(data.colors)}

## Шрифты (по объёму текста)
${li(data.fonts)}

## Картинки
${li(data.images.map(i => `${i.src} ${i.w}x${i.h}${i.alt ? ' alt: ' + i.alt : ''}`))}

## Весь видимый текст
\`\`\`
${data.text.slice(0, 20000)}
\`\`\`
`);
console.log(`ok: ${outDir}/report.md, desktop.png, mobile.png (HTTP ${status}, ${data.text.length} знаков текста)`);
