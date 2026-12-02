import layout from './layout.html?raw';
import screen0 from './screens/welcome.html?raw';
import screen1 from './screens/mode.html?raw';
import screen2 from './screens/arcade.html?raw';
import screen3 from './screens/difficulty.html?raw';
import screen4 from './screens/map-select.html?raw';
import screen5 from './screens/pilot-select.html?raw';
import screen6 from './screens/race.html?raw';
import screen7 from './screens/garage.html?raw';
import screen8 from './screens/challenges.html?raw';

export function mountApp() {
  document.getElementById('hoverline-root').innerHTML = layout.replace(
    '<!-- HOVERLINE_SCREENS -->',
    [screen0, screen1, screen2, screen3, screen4, screen5, screen6, screen7, screen8].join('\n'),
  );
}
