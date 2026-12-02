import './styles/fonts.css';
import './styles/base.css';
import './styles/hoverline.css';
import './styles/features.css';
import './styles/alerts.css';
import './styles/boot.css';
import { mountApp } from './app/layout.js';
import { loadThree } from './shared/load-three.js';

async function start() {
  mountApp();
  await loadThree();
  await import('./shared/profile.js');
  await import('./shared/ship-models.js');
  await import('./app/welcome/atmosphere.js');
  await import('./app/ship-preview.js');
  await import('./app/race-bridge.js');
  await import('./app/controller.js');
  await import('./app/career-ui.js');
  document.getElementById('hoverline-root').hidden = false;
  document.getElementById('boot-loading')?.remove();
  document.documentElement.dataset.ready = 'true';
}

if (parent === window) {
  location.replace(new URL('research.html' + location.search, document.baseURI));
} else
  start().catch((error) => {
    console.error(error);
    document.getElementById('boot-loading')?.remove();
    const box = document.createElement('p');
    box.setAttribute('role', 'alert');
    box.textContent = 'Hoverline could not start: ' + error.message;
    box.style.cssText =
      'position:fixed;inset:30% 10%;z-index:999;color:#fff;background:#071526;padding:30px';
    document.body.appendChild(box);
  });
