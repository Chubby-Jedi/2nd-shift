import '@fontsource/bungee/latin-400.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-700.css';
import './ui/style.css';
import { Game } from './game.js';

// Signs are painted onto canvases, so the sign font has to be ready first.
await Promise.race([
  Promise.all([document.fonts.load('40px Bungee'), document.fonts.load('700 16px "Barlow Semi Condensed"')]).catch(() => {}),
  new Promise((r) => setTimeout(r, 2500)),
]);

try {
  const game = new Game(document.getElementById('view'), document.getElementById('ui'));
  if (new URLSearchParams(location.search).has('debug')) window.__game = game;
  document.body.dataset.ready = 'true';
} catch (err) {
  console.error(err);
  document.getElementById('ui').innerHTML = '<div class="fatal"><h1>2nd Shift can\'t start</h1><p>This browser wouldn\'t open a WebGL view. Turn on hardware acceleration or try another browser, then reload.</p></div>';
}
