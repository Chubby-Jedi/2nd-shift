// Shared launcher. SITE=http://... plays a finished build instead of the source.
// Needs Playwright: `npm i -D playwright && npx playwright install chromium`
import { createRequire } from 'node:module';
import { createServer } from 'vite';

export async function launch(port, viewport = { width: 640, height: 360 }, init = null) {
  const { chromium } = await import('playwright').catch(() => createRequire('/')('playwright'));
  const server = process.env.SITE ? null : await createServer({ root: new URL('..', import.meta.url).pathname, server: { port, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
  await server?.listen();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport });
  if (init) await page.addInitScript(init);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack?.split('\n').slice(0, 4).join(' | ') ?? e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const url = server ? `http://127.0.0.1:${server.config.server.port}/?debug` : `${process.env.SITE}?debug`;
  await page.goto(url);
  await page.evaluate(() => localStorage.setItem('2nd-shift/settings', JSON.stringify({ quality: 'low', volume: 0 })));
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  return { page, errors, close: async () => { await browser.close(); await server?.close(); } };
}

/** The button for something in the open shop, on whichever shelf it is. */
export async function ware(page, name) {
  const button = page.locator(`.buy[aria-label^="Buy ${name} for "]`);
  for (const tab of await page.locator('.tab').all()) { if (await button.count()) break; await tab.click(); }
  return button;
}
