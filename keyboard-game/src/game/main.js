import '../styles/fonts.css';
import './styles/race.css';
import layout from './race-layout.html?raw';
import { loadThree } from '../shared/load-three.js';

function readLaunch() {
  if (parent === window) return Promise.resolve({ start: false });
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      removeEventListener('message', receive);
      reject(new Error('Race launch timed out. Return to the main menu and try again.'));
    }, 12000);
    function receive(event) {
      if (
        event.source !== parent ||
        event.origin !== location.origin ||
        event.data?.type !== 'hoverline:launch'
      )
        return;
      clearTimeout(timeout);
      removeEventListener('message', receive);
      resolve(event.data.params || {});
    }
    addEventListener('message', receive);
    parent.postMessage({ type: 'hoverline:ready' }, location.origin);
  });
}

async function start() {
  document.getElementById('race-root').innerHTML = layout;
  const launch = readLaunch();
  await loadThree();
  window.__LAUNCH = await launch;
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
