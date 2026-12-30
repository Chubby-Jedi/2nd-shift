import '@fontsource/bungee/latin-400.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-700.css';
import './ui/style.css';
import { Game } from './game.js';
import { loadCity } from './world/model.js';
import { loadSettings } from './core/save.js';
import { resolve } from './render/quality.js';

const boot = document.getElementById('boot');
const loading = loadCity(resolve(loadSettings()).city, (p) => { boot.lastElementChild.style.setProperty('--p', p); });
loading.catch(() => {}); // reported below

// Signs are painted onto canvases, so the sign font has to be ready first.
await Promise.race([
  Promise.all([document.fonts.load('40px Bungee'), document.fonts.load('700 16px "Barlow Semi Condensed"')]).catch(() => {}),
  new Promise((r) => setTimeout(r, 2500)),
]);

const fatal = (title, text) => {
  boot.remove();
  document.getElementById('ui').innerHTML = `<div class="fatal"><h1>${title}</h1><p>${text}</p></div>`;
};

let model;
try { model = await loading; } catch (err) {
  console.error(err);
  fatal('The city didn\'t load', 'Check your connection, then reload the page. Your save is fine.');
}

if (model) try {
  const game = new Game(document.getElementById('view'), document.getElementById('ui'), model);
  await game.ready;
  boot.remove();
  if (new URLSearchParams(location.search).has('debug')) window.__game = game;
  document.body.dataset.ready = 'true';
} catch (err) {
  console.error(err);
  fatal('2nd Shift can\'t start', 'This browser wouldn\'t open a WebGL view. Turn on hardware acceleration or try another browser, then reload.');
}
