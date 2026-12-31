// Can people get in? Starting from nothing, on a machine with no graphics card, and what the menus cost once you're there.
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';

const { page, errors, close } = await launch(5211, { width: 1280, height: 720 });
const warnings = [];
page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });
const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem('2nd-shift/settings')));
const open = async (stored, save = null) => {
  await page.evaluate(([s, g]) => { window.__game.mode = 'title'; localStorage.clear(); if (s) localStorage.setItem('2nd-shift/settings', JSON.stringify(s)); if (g) localStorage.setItem('2nd-shift/save', g); }, [stored, save]);
  await page.reload();
  await page.waitForSelector('body[data-ready]');
};
const draws = (ms) => page.evaluate(async (ms) => { const g = window.__game, was = g.draw; let n = 0; g.draw = (...a) => { n++; return was.apply(g, a); }; await new Promise((r) => setTimeout(r, ms)); g.draw = was; return n; }, ms);
const preset = () => page.evaluate(() => window.__game.gfx.name);

// A brand new player
await open(null);
assert.equal(await preset(), 'basic', 'no graphics card here, so the lightest preset');
assert.ok(await page.locator('.warn', { hasText: 'graphics card' }).count(), 'and the title says why it will be slow');
assert.equal(await draws(1000), 0, 'the still title draws nothing');
let t = Date.now();
await page.click('button:has-text("New game")', { timeout: 5000 });
await page.waitForFunction(() => window.__game.mode === 'play' && window.__game.pipeline.stats, null, { timeout: 5000 });
console.log(`new player is walking ${Date.now() - t} ms after clicking New game`);
assert.ok(await draws(2000) >= 8, 'and the game keeps moving');

// Menus rest
await page.evaluate(() => window.__game.pause());
await page.waitForTimeout(300);
assert.equal(await draws(1000), 0, 'paused draws nothing');
await page.click('button:has-text("Graphics")');
await page.selectOption('.graphics select >> nth=0', 'low');
await page.waitForTimeout(600);
assert.equal(await preset(), 'low');
assert.ok(await page.evaluate(() => !window.__game.stale), 'a change shows up behind the menu, then it rests again');
await page.click('button:has-text("Back")');
await page.click('button:has-text("Resume")');
const playing = await draws(2000);
await page.evaluate(() => window.__game.openPanel(() => window.__game.panels.shop()));
const covered = await draws(2000);
assert.ok(covered > 0 && covered <= 18, `behind the shop the street ticks over slowly (${covered} draws in 2 s, ${playing} while playing)`);
console.log(`draws in 2 s: ${playing} playing, ${covered} behind the shop, 0 paused or on the title`);

// Graphics is reachable without starting, and goes back to the title
await open(null);
await page.click('.title-block button:has-text("Graphics")');
await page.selectOption('.graphics select >> nth=0', 'medium');
await page.evaluate(() => window.__game.dressed);
assert.equal((await settings()).quality, 'medium');
await page.click('button:has-text("Back")');
await page.waitForSelector('.title-block button:has-text("New game")');
await page.click('.title-block button:has-text("Graphics")');
await page.check('.graphics label:has-text("Moving title") input');
assert.ok(await draws(2500) > 0, 'the moving title moves');

// Settings people already have are left alone
await open({ sensitivity: 1.7, volume: 0, quality: 'ultra', gfx: { particles: 0.4 }, weather: 'rain', fps: true });
assert.equal(await preset(), 'ultra');
const kept = await page.evaluate(() => ({ s: window.__game.settings, p: window.__game.gfx.particles, lines: window.__game.settings.fps }));
assert.deepEqual([kept.s.sensitivity, kept.s.weather, kept.p, kept.lines], [1.7, 'rain', 0.4, true]);
// A save but no settings means they've been on High all along
const save = await page.evaluate(() => { const g = window.__game; g.save(); return localStorage.getItem('2nd-shift/save'); });
await open(null, save);
assert.equal(await preset(), 'basic', 'but not without a graphics card');
await open({ quality: 'auto', auto: 'medium', volume: 0 });
assert.equal(await preset(), 'basic', 'nor does an old Medium win');
// From here on, pretend there is a card
const card = (auto) => page.evaluate((auto) => { const g = window.__game; g.gpu = 'Test card'; Object.assign(g.settings, { auto, autoFor: g.gpu, probed: g.gpu }); g.applyQuality(); }, auto);
await card('high');

// The safety net. Slow frames are faked by feeding them in
const crawl = (ms, n) => page.evaluate(([ms, n]) => { const g = window.__game; g.mode = 'play'; for (let i = 0; i < n; i++) { g.meter.gap = ms; const end = g.meter.end; g.meter.end = () => {}; g.watchSpeed(performance.now(), false); g.meter.end = end; } g.mode = 'title'; return [g.gfx.name, g.settings.quality, g.settings.auto]; }, [ms, n]);
await page.evaluate(() => window.__game.renderer.setAnimationLoop(null));
assert.deepEqual(await crawl(16, 900), ['high', 'auto', 'high'], '60 FPS leaves it alone');
assert.deepEqual([...await crawl(50, 200), await page.evaluate(() => window.__game.trim)], ['high', 'auto', 'high', 1], '20 FPS gives up pixels first, not shadows and textures');
let after; for (let i = 0; i < 9 && (after = await crawl(50, 100))[0] === 'high'; i++);
assert.deepEqual(after, ['medium', 'auto', 'medium'], 'still slow with all the pixels it can spare gone: one preset down, and it remembers');
assert.equal(await page.evaluate(() => window.__game.trim), 0, 'with its pixels back');
await open({ quality: 'high', volume: 0 });
await page.evaluate(() => { window.__game.gpu = 'Test card'; window.__game.renderer.setAnimationLoop(null); });
assert.deepEqual(await crawl(50, 400), ['high', 'high', null], 'a preset you picked only gets a hint when slow');
assert.deepEqual(await crawl(400, 14), ['low', 'high', null], "at 2 FPS it's overruled for this visit, and your setting stays saved");
assert.equal((await settings())?.quality, 'high');

// Without a card: straight to the bottom, then fewer pixels, then it says why
await open({ quality: 'medium', volume: 0 });
await page.evaluate(() => window.__game.renderer.setAnimationLoop(null));
const wide = () => page.evaluate(() => { const g = window.__game; if (!g.sized) g.fitCanvas(); return g.renderer.domElement.width; }); // the size changes with the next picture, and none are drawn here
assert.equal((await crawl(400, 15))[0], 'basic');
const w0 = await wide();
await crawl(60, 160);
const w1 = await wide();
await crawl(60, 400);
assert.ok(w1 < w0 && await wide() < w1 && await wide() > 400, `${w0}, ${w1}, ${await wide()} pixels wide`);
assert.ok(await page.locator('text=as fast as it gets').count());

// Losing the graphics card
await open({ quality: 'low', volume: 0 });
await page.click('button:has-text("New game")');
await page.evaluate(() => { const g = window.__game; g.state.data.money = 77; g.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); });
await page.waitForSelector('text=Lights out', { timeout: 5000 });
assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('2nd-shift/save')).money), 77, 'saved before the picture went');

assert.deepEqual(warnings.filter((w) => /THREE\.Material/.test(w)), [], 'no material warnings');
assert.deepEqual(errors.filter((e) => !/context/i.test(e)), []);
console.log('STARTUP OK');
await close();
