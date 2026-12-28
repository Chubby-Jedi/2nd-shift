// Folds the "single" build into one HTML file that runs by double-clicking it.
import { readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('../dist-single/', import.meta.url);
const read = (p) => readFileSync(new URL(p, dir), 'utf8');
let html = read('index.html');
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, p) => `<style>${read(p)}</style>`);
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g,
  (_, p) => `<script type="module">${read(p).replace(/<\/script/gi, '<\\/script')}</script>`);
if (/(src|href)="\.\/assets/.test(html)) throw new Error('An asset was left un-inlined');
writeFileSync(new URL('2nd-shift.html', dir), html);
console.log(`dist-single/2nd-shift.html  ${(html.length / 1024).toFixed(0)} kB`);
