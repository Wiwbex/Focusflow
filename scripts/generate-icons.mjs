import { readFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const root = 'D:/projects/ChatGPT/番茄钟';
const svg = readFileSync(`${root}/public/favicon.svg`, 'utf8');
const encoded = Buffer.from(svg).toString('base64');
mkdirSync(`${root}/public/icons`, { recursive: true });
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
for (const size of [192, 512, 180]) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><style>html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden;background:transparent}img{display:block;width:${size}px;height:${size}px}</style><img src="data:image/svg+xml;base64,${encoded}" alt="">`);
  await page.locator('img').waitFor();
  const name = size === 180 ? 'apple-touch-icon.png' : `icon-${size}.png`;
  await page.screenshot({ path: `${root}/public/icons/${name}`, omitBackground: true });
  await page.close();
}
await browser.close();
