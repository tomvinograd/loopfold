import puppeteer from 'puppeteer-core'; import http from 'node:http'; import { readFileSync, mkdirSync } from 'node:fs';
export const wait = ms => new Promise(r => setTimeout(r, ms)); mkdirSync('tests/out', { recursive: true });
export async function open({ w = 412, h = 915, query = '?test', dpr = 2 } = {}) {
  const srv = http.createServer((q, s) => { const f = q.url.split('?')[0].slice(1) || 'index.html'; try { const b = readFileSync('docs/' + f); s.setHeader('content-type', { html: 'text/html', js: 'text/javascript', png: 'image/png' }[f.split('.').pop()] || 'application/manifest+json'); s.end(b); } catch { s.writeHead(404); s.end(); } }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required'] });
  const p = await browser.newPage(), errors = []; await p.setViewport({ width: w, height: h, deviceScaleFactor: dpr, hasTouch: true, isMobile: true }); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${query}`); return { p, errors, close: async () => { await browser.close(); srv.close(); } };
}
