import { circuits } from './circuits.js';
// The map picker and the race use these same authored track coordinates.
export const trackSpecs = Object.fromEntries(
  circuits.map((c) => [
    c.id,
    {
      name: c.name,
      accent: c.accent,
      accent2: c.accent2,
      bg: c.sky,
      fog: c.fog,
      ground: c.hemiGround,
      road: c.kind === 'ice' ? 0x102532 : 0x111523,
      sky: c.hemiSky,
      kind: c.kind,
      mapScale: c.scale,
      routePts: c.pts,
    },
  ]),
);
