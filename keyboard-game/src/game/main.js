import '../styles/fonts.css';
import './styles/race.css';
import layout from './race-layout.html?raw';
import { loadThree } from '../shared/load-three.js';

async function start() {
  document.getElementById('race-root').innerHTML = layout;
  await loadThree();
  window.__LAUNCH = {};
  await import('../shared/profile.js');
  await import('../shared/ship-models.js');
  const { createGame } = await import('./create-game.js');
  const game = createGame();
  if (import.meta.env.DEV) window.HoverlineDebug = game;
}

start().catch((error) => {
  console.error(error);
  document.getElementById('loading')?.classList.add('hidden');
  const box = document.getElementById('fatal');
  if (box) {
    box.style.display = 'grid';
    box.textContent = error.message;
  }
});
