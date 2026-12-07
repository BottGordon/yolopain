import { pilotIds as PILOT_NAMES, pilotInfo as PILOT_INFO } from '../shared/data/pilots.js';
import { assetUrl } from '../shared/assets.js';
(() => {
  const screens = [...document.querySelectorAll('.screen')];
  let current = 'landing';
  const handPointerCursor = document.createElement('span');
  handPointerCursor.className = 'handPointerCursor';
  handPointerCursor.setAttribute('aria-hidden', 'true');
  handPointerCursor.textContent = '☝';
  handPointerCursor.hidden = true;
  document.body.append(handPointerCursor);
  const hideHandPointer = () => {
    handPointerCursor.hidden = true;
  };
  function handPointerAllowed() {
    const phase = window.FN1Race?.phase || 'idle';
    return (
      !['intro', 'countdown', 'racing', 'paused', 'finishing', 'replay'].includes(phase) &&
      (document.getElementById('app').dataset.screen !== 'raceIntro' || phase === 'results')
    );
  }
  addEventListener('message', (event) => {
    if (
      event.source !== parent ||
      event.origin !== location.origin ||
      event.data?.type !== 'hoverline:hand-pointer'
    )
      return;
    const { enabled, x, y, click } = event.data;
    if (enabled !== true || !Number.isFinite(x) || !Number.isFinite(y) || !handPointerAllowed()) {
      hideHandPointer();
      return;
    }
    const clientX = x * innerWidth,
      clientY = y * innerHeight;
    handPointerCursor.style.left = `${clientX}px`;
    handPointerCursor.style.top = `${clientY}px`;
    handPointerCursor.hidden = false;
    if (click !== true) return;
    const target = document
      .elementFromPoint(clientX, clientY)
      ?.closest('button:not(:disabled),a[href],[role="button"],[data-route],[data-back]');
    if (!target || target.closest('[hidden],[aria-hidden="true"]')) return;
    target.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX,
        clientY,
      }),
    );
  });
  const state = {
    mode: 'free',
    difficulty: 'Standard',
    track: 'boreal',
    trackName: 'Boreal',
    racer: 'lia',
  };
  function show(id, push = true) {
    if (id === 'menu') id = 'landing';
    if (id !== 'raceIntro' && window.FN1Race && (current === 'raceIntro' || current === 'race'))
      window.FN1Race.stop();
    hideHandPointer();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    document.body.scrollTop =
      document.body.scrollLeft =
      document.documentElement.scrollTop =
      document.documentElement.scrollLeft =
        0;
    screens.forEach((s) => {
      const active = s.id === id;
      s.hidden = !active;
      s.classList.toggle('active', active);
      s.setAttribute('aria-hidden', String(!active));
    });
    window.HoverlineAtmosphere.setScreen(id);
    document.getElementById('app').dataset.screen = id;
    current = id;
    window.HoverlineCareerUI?.screen(id);
    setTimeout(() => focusFirst(), 380);
  }
  function focusFirst() {
    const root = document.getElementById(current);
    if (!root) return;
    const target =
      root.querySelector('.rp-cell.active,.track-card.active,.choice.active') ||
      root.querySelector('button:not([disabled])');
    if (target)
      target.focus({
        preventScroll: true,
      });
  }
  const landing = document.getElementById('landing');
  const start = () => {
    if (current === 'landing') show('difficulty');
  };
  document
    .getElementById('welcomeSound')
    .addEventListener('click', () => window.HoverlineAtmosphere.toggleMusic());
  document.addEventListener('click', (e) => {
    const route = e.target.closest('[data-route]');
    if (route) {
      if (route.dataset.mode) state.mode = route.dataset.mode;
      show(route.dataset.route);
      return;
    }
    const back = e.target.closest('[data-back]');
    if (back) {
      show(back.dataset.back);
      return;
    }
  });
  document.querySelectorAll('#mode .choice').forEach((btn) =>
    btn.addEventListener('click', () => {
      document.querySelectorAll('#mode .choice').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('cupVisualTitle').textContent = btn.dataset.cup;
    }),
  );
  document.querySelectorAll('#arcade .choice').forEach((btn) =>
    btn.addEventListener('click', () => {
      document.querySelectorAll('#arcade .choice').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('arcadeVisualTitle').textContent = btn.dataset.arcade;
    }),
  );
  document.querySelectorAll('#difficulty .choice').forEach((btn, idx) =>
    btn.addEventListener('click', () => {
      document.querySelectorAll('#difficulty .choice').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.difficulty = btn.dataset.difficulty;
      document.getElementById('diffVisualTitle').textContent = state.difficulty;
      document.getElementById('diffNum').textContent = state.difficulty[0];
      const angles = [-52.5, 0, 52.5];
      document.getElementById('calibNeedle').style.transform = `rotate(${angles[idx]}deg)`;
      document
        .querySelectorAll('.calib-seg')
        .forEach((seg, i) => seg.classList.toggle('lit', i <= idx));
    }),
  );
  const trackData = {
    boreal: {
      accent: '#5dffb0',
      tint: 'rgba(28,117,104,.34)',
      backdrop:
        'radial-gradient(ellipse at 70% 24%,rgba(74,255,182,.30),transparent 34%),linear-gradient(150deg,#062b32,#10213b 54%,#07101b)',
      stats: 'HOVERLINE BOREAL · ICE RIDGES · 3 LAPS',
    },
    cloudline: {
      accent: '#3ee6ff',
      tint: 'rgba(26,60,128,.30)',
      backdrop:
        'radial-gradient(ellipse at 52% 20%,rgba(91,124,255,.33),transparent 38%),linear-gradient(155deg,#080d29,#17204a 50%,#090b18)',
      stats: 'HOVERLINE CLOUDLINE · NIGHT CITY · 3 LAPS',
    },
  };
  const NS = 'http://www.w3.org/2000/svg';
  let carPath = null,
    carLen = 0,
    carA = null,
    carB = null;
  function routePreview(id) {
    const spec = window.FN1TrackSpecs?.[id],
      T = window.THREE;
    if (!spec?.routePts || !T) return null;
    const pts = spec.routePts.map(
      (p) => new T.Vector3(p[0] * spec.mapScale, p[2] * spec.mapScale, p[1] * spec.mapScale),
    );
    const curve = new T.CatmullRomCurve3(pts, true, 'centripetal');
    curve.arcLengthDivisions = 1500;
    curve.updateArcLengths();
    const sampled = Array.from(
      {
        length: 240,
      },
      (_, i) => curve.getPointAt(i / 240),
    );
    const xs = sampled.map((p) => p.x),
      zs = sampled.map((p) => p.z),
      minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minZ = Math.min(...zs),
      maxZ = Math.max(...zs);
    const scale = Math.min(332 / (maxX - minX || 1), 232 / (maxZ - minZ || 1)),
      cx = (minX + maxX) / 2,
      cz = (minZ + maxZ) / 2;
    const map = (p) => [200 + (p.x - cx) * scale, 150 + (p.z - cz) * scale];
    const coords = sampled.map(map),
      path =
        coords.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ') +
        ' Z';
    const turns = Array.from(
      {
        length: Math.min(10, spec.routePts.length),
      },
      (_, i) => map(curve.getPointAt((i + 1) / Math.min(10, spec.routePts.length))),
    );
    return {
      path,
      start: map(curve.getPointAt(0)),
      turns,
    };
  }
  function applyTrackVisual(id) {
    const t = trackData[id] || trackData.boreal,
      geo = routePreview(id) || trackData.boreal,
      panel = document.getElementById('tracks'),
      svg = document.getElementById('raceTrack');
    document.getElementById('mapPhoto').style.backgroundImage = t.backdrop;
    panel.style.setProperty('--accent', t.accent);
    panel.style.setProperty('--tint', t.tint);
    document.getElementById('mapStats').textContent = t.stats;
    svg.innerHTML = `<path class="rt-glow" d="${geo.path}"/><path class="rt-kerb-r" d="${geo.path}"/><path class="rt-kerb-w" d="${geo.path}"/><path id="rtAsphalt" class="rt-asphalt" d="${geo.path}"/><path class="rt-center" d="${geo.path}"/>`;
    carPath = document.getElementById('rtAsphalt');
    carLen = carPath.getTotalLength();
    // corner numbers
    geo.turns.forEach((p, i) => {
      const x = document.createElementNS(NS, 'text');
      x.setAttribute('class', 'rt-num');
      x.setAttribute('x', p[0]);
      x.setAttribute('y', p[1]);
      x.setAttribute('text-anchor', 'middle');
      x.textContent = 'T' + (i + 1);
      svg.appendChild(x);
    });
    // sector markers
    [
      [0.33, 'S1', '#ffd166'],
      [0.66, 'S2', '#6ef3a5'],
    ].forEach(([f, l, c]) => {
      const q = carPath.getPointAtLength(carLen * f);
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'rt-sector');
      g.innerHTML = `<circle cx="${q.x}" cy="${q.y}" r="6" fill="${c}" stroke="#05080d" stroke-width="1.5"/><text x="${q.x}" y="${q.y + 2.5}" fill="#05080d">${l}</text>`;
      g.querySelector('text').style.fill = '#05080d';
      svg.appendChild(g);
    });
    // start/finish grid line + grid boxes
    const sf = document.createElementNS(NS, 'g');
    sf.setAttribute('transform', `translate(${geo.start[0]} ${geo.start[1]})`);
    let cells = '';
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 2; c++)
        cells += `<rect x="${c * 3 - 3}" y="${r * 3 - 6}" width="3" height="3" fill="${(r + c) % 2 ? '#000' : '#fff'}"/>`;
    sf.innerHTML =
      cells + `<text x="0" y="-11" text-anchor="middle" class="rt-num">START / FINISH</text>`;
    svg.appendChild(sf);
    // cars
    carA = document.createElementNS(NS, 'circle');
    carA.setAttribute('r', 4);
    carA.setAttribute('class', 'rt-car');
    carA.setAttribute('fill', t.accent);
    carA.setAttribute('stroke', '#fff');
    carA.setAttribute('stroke-width', 1.5);
    carB = document.createElementNS(NS, 'circle');
    carB.setAttribute('r', 3.2);
    carB.setAttribute('fill', '#fff');
    carB.setAttribute('opacity', 0.85);
    svg.appendChild(carB);
    svg.appendChild(carA);
  }
  (function driveCars() {
    if (carPath && carA) {
      const now = performance.now();
      const a = carPath.getPointAtLength((now * 0.045) % carLen),
        b = carPath.getPointAtLength((now * 0.045 - 26 + carLen * 4) % carLen);
      carA.setAttribute('cx', a.x);
      carA.setAttribute('cy', a.y);
      carB.setAttribute('cx', b.x);
      carB.setAttribute('cy', b.y);
    }
    requestAnimationFrame(driveCars);
  })();
  applyTrackVisual('boreal');
  document.querySelectorAll('.track-card').forEach((btn) =>
    btn.addEventListener('click', () => {
      document.querySelectorAll('.track-card').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.track = btn.dataset.trackId;
      state.trackName = btn.dataset.track;
      applyTrackVisual(state.track);
      document.getElementById('mapTagName').textContent = state.trackName;
      document.getElementById('trackName').innerHTML = state.trackName.replace(' ', '<br>');
      document.getElementById('trackDesc').textContent = btn.dataset.desc;
    }),
  );

  // ===================== RACER PICKER =====================
  // Where the art lives. Files are matched by pilot name, e.g.
  //   portrait/enzo.png   (square photo, used in the picker grid + the card)
  //   character/enzo.png  (full-body image on the right of the scene)
  // Optional: assets/garage.png = one scene render shown behind everything (ship baked in).
  const ASSETS = {
    portrait: 'portrait/',
    character: 'character/',
    scene: 'garage.png',
    exts: ['png', 'jpg', 'jpeg', 'webp'], // tried in this order
  };

  // Pilots in grid order (01 → 08). Names double as file names: portrait/lia.png, character/lia.png

  const STATS = [
    ['speed', 'Speed'],
    ['turning', 'Turning'],
    ['turbo', 'Turbo'],
    ['accel', 'Acceleration'],
    ['grip', 'Grip'],
    ['stability', 'Stability'],
  ];
  const STAT_TAGS = [
    'Top Speed',
    'Corner Master',
    'Turbo Ace',
    'Quick Starter',
    'Road Grip',
    'Iron Nerve',
  ]; // placeholder tags, from each pilot's best stat

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const ascii = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const seeded = (seed) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const racers = PILOT_NAMES.map((raw, i) => {
    const info = PILOT_INFO[raw] || {};
    const rnd = seeded(i * 7919 + 13);
    const stats = info.stats || STATS.map(() => 2 + Math.floor(rnd() * 4)); // placeholder 2–5
    const best = stats.indexOf(Math.max(...stats));
    return {
      id: ascii(raw),
      raw,
      name: (cap(raw) + ' ' + (info.last || '')).trim(),
      tag: info.tag || STAT_TAGS[best],
      stats,
      color: info.color || `hsl(${(i * 37 + 350) % 360} 68% 56%)`,
    };
  });

  // ---- image lookup: finds the first file that exists for a pilot ----
  const imgProbe = (url) =>
    new Promise((res) => {
      const im = new Image();
      im.onload = () => res(true);
      im.onerror = () => res(false);
      im.src = url;
    });
  // Images baked into this file so it works on its own. Anything not listed here is looked up in portrait/ and character/.
  const EMBED = {
    'portrait:ethan': assetUrl('pilots/ethan-portrait.jpg'),
    'portrait:gail': assetUrl('pilots/gail-portrait.jpg'),
    'portrait:geli': assetUrl('pilots/geli-portrait.jpg'),
    'portrait:xav': assetUrl('pilots/xav-portrait.jpg'),
    'character:dom': assetUrl('pilots/dom-character.webp'),
    'character:eli': assetUrl('pilots/eli-character.webp'),
    'character:lia': assetUrl('pilots/lia-character.webp'),
    'character:tris': assetUrl('pilots/tris-character.webp'),
  };
  // Some source art is a big transparent canvas with the picture floating in the middle.
  // Crop that empty margin off so the art fills its frame. (Browsers block reading pixels from
  // files opened straight from disk / file://; in that case the original image is used as-is.)
  const trimCache = new Map();
  function trimImage(url) {
    if (trimCache.has(url)) return trimCache.get(url);
    const job = new Promise((res) => {
      const im = new Image();
      im.onload = () => {
        try {
          // find the artwork's bounds on a small copy (fast), then crop the full-size image once
          const w = im.naturalWidth,
            h = im.naturalHeight,
            k = Math.min(1, 320 / Math.max(w, h));
          const sw = Math.max(1, Math.round(w * k)),
            sh = Math.max(1, Math.round(h * k));
          const c = document.createElement('canvas');
          c.width = sw;
          c.height = sh;
          const x = c.getContext('2d', {
            willReadFrequently: true,
          });
          x.drawImage(im, 0, 0, sw, sh);
          const d = x.getImageData(0, 0, sw, sh).data;
          let x0 = sw,
            y0 = sh,
            x1 = -1,
            y1 = -1;
          for (let y = 0; y < sh; y++) {
            for (let px = 0; px < sw; px++) {
              if (d[(y * sw + px) * 4 + 3] > 12) {
                if (px < x0) x0 = px;
                if (px > x1) x1 = px;
                if (y < y0) y0 = y;
                if (y > y1) y1 = y;
              }
            }
          }
          if (x1 < 0 || (x0 <= 1 && y0 <= 1 && x1 >= sw - 2 && y1 >= sh - 2)) return res(url); // nothing to trim
          const fx = Math.max(0, Math.floor(x0 / k) - 1),
            fy = Math.max(0, Math.floor(y0 / k) - 1);
          const fw = Math.min(w - fx, Math.ceil((x1 - x0 + 1) / k) + 2),
            fh = Math.min(h - fy, Math.ceil((y1 - y0 + 1) / k) + 2);
          const m = Math.min(1, 1400 / Math.max(fw, fh)),
            o = document.createElement('canvas');
          o.width = Math.round(fw * m);
          o.height = Math.round(fh * m);
          o.getContext('2d').drawImage(im, fx, fy, fw, fh, 0, 0, o.width, o.height);
          o.toBlob((bl) => res(bl ? URL.createObjectURL(bl) : url), 'image/webp', 0.92);
        } catch (e) {
          console.warn(
            'Could not trim ' +
              url +
              ' (' +
              e.name +
              '). Serve the folder over http:// to enable auto-trim.',
          );
          res(url);
        }
      };
      im.onerror = () => res(url);
      im.src = url;
    });
    trimCache.set(url, job);
    return job;
  }
  // Fallback for when pixels can't be read (file://): the source art is a 1284x2778 transparent canvas,
  // so crop to where the artwork sits on it, using the browser's object-view-box.  [x0, y0, x1, y1] in source pixels
  const PAD = {
    portrait: {
      dom: [88, 421, 1196, 1771],
      eli: [78, 532, 1207, 2160],
      lia: [78, 578, 1207, 2203],
      tris: [66, 532, 1207, 2171],
      xav: [65, 532, 1207, 2176],
      gail: [65, 603, 1196, 2176],
      geli: [65, 603, 1196, 2176],
      ethan: [65, 532, 1207, 2176],
    },
    character: {
      dom: [58, 512, 1149, 2736],
      eli: [24, 267, 1262, 2733],
      lia: [56, 309, 1160, 2758],
      tris: [96, 269, 1197, 2727],
      ethan: [49, 540, 1004, 2743],
      gail: [162, 594, 1053, 2743],
      geli: [81, 572, 1188, 2743],
      xav: [16, 535, 1220, 2711],
    },
  };
  function padFix(im, kind, id) {
    const b = PAD[kind] && PAD[kind][id];
    if (!b) return;
    const apply = () => {
      if (im.naturalWidth !== 1284 || im.naturalHeight !== 2778 || !('objectViewBox' in im.style))
        return; // already trimmed / not padded
      const W = 1284,
        H = 2778,
        m = 3;
      im.style.objectViewBox = `inset(${(((b[1] + m) / H) * 100).toFixed(3)}% ${(((W - b[2] + m) / W) * 100).toFixed(3)}% ${(((H - b[3] + m) / H) * 100).toFixed(3)}% ${(((b[0] + m) / W) * 100).toFixed(3)}%)`;
    };
    if (im.complete && im.naturalWidth) apply();
    else
      im.addEventListener('load', apply, {
        once: true,
      });
  }
  const imgCache = new Map();
  function findImage(kind, r) {
    const key = kind + ':' + r.id;
    if (imgCache.has(key)) return imgCache.get(key);
    if (EMBED[key]) {
      const ready = Promise.resolve(EMBED[key]);
      imgCache.set(key, ready);
      return ready;
    }
    // This standalone file has one original artwork per pilot; reuse their portrait when no full-body picture is embedded.
    if (kind === 'character' && EMBED['portrait:' + r.id]) {
      const ready = Promise.resolve(EMBED['portrait:' + r.id]);
      imgCache.set(key, ready);
      return ready;
    }
    const missing = Promise.resolve(null);
    imgCache.set(key, missing);
    return missing;
  }
  const portraitOrFallback = (r) =>
    findImage('portrait', r).then((u) =>
      u
        ? {
            url: u,
            fb: false,
          }
        : findImage('character', r).then((c) =>
            c
              ? {
                  url: c,
                  fb: true,
                }
              : null,
          ),
    );
  window.FN1PilotAssets = {
    racers,
    portraitOrFallback,
    findImage,
    padFix,
    getRacer: (id) => racers.find((r) => r.id === id) || null,
  };
  function fillImage(box, kind, r, cls) {
    box.innerHTML = '';
    const p =
      kind === 'portrait'
        ? portraitOrFallback(r)
        : findImage(kind, r).then(
            (u) =>
              u && {
                url: u,
                fb: false,
              },
          );
    return p.then((hit) => {
      if (box.dataset.for !== r.id) return; // selection moved on
      if (hit) {
        const im = document.createElement('img');
        im.src = hit.url;
        im.alt = kind === 'character' ? r.name : '';
        im.className = [cls, hit.fb && 'rp-fb'].filter(Boolean).join(' ');
        padFix(im, hit.fb ? 'character' : kind, r.id);
        box.appendChild(im);
      } else {
        const m = document.createElement('div');
        m.className = 'rp-miss';
        m.textContent =
          kind === 'character' ? 'Full-body pilot art offline' : 'Portrait art offline';
        box.appendChild(m);
      }
    });
  }

  // ---- picker grid ----
  const grid = document.getElementById('racerGrid');
  racers.forEach((r, i) => {
    const b = document.createElement('button');
    b.className = 'rp-cell';
    b.dataset.racer = r.id;
    b.style.setProperty('--c', r.color);
    b.title = r.name;
    b.setAttribute('aria-label', `Pilot ${String(i + 1).padStart(2, '0')}: ${r.name}`);
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<b class="rp-n">${String(i + 1).padStart(2, '0')}</b><span class="rp-nm">${r.raw}</span>`;
    grid.appendChild(b);
    portraitOrFallback(r).then((hit) => {
      if (hit) {
        const im = document.createElement('img');
        im.src = hit.url;
        im.alt = '';
        if (hit.fb) im.className = 'rp-fb';
        padFix(im, hit.fb ? 'character' : 'portrait', r.id);
        b.prepend(im);
      } else {
        const ph = document.createElement('em');
        ph.className = 'rp-ph';
        ph.textContent = r.raw.charAt(0);
        b.prepend(ph);
      }
    });
  });

  // ---- stat bars ----
  const statBox = document.getElementById('rpStats');
  statBox.innerHTML = STATS.map(
    ([k, l]) =>
      `<div class="rp-stat s-${k}"><span>${l}</span><div class="rp-segs">${'<i></i>'.repeat(5)}</div></div>`,
  ).join('');

  // ---- optional single scene render ----
  // The procedural Hoverline hangar supplies the backdrop.

  const artBox = document.getElementById('rpArt'),
    charBox = document.getElementById('rpChar'),
    racersScreen = document.getElementById('racers');
  function selectRacer(id) {
    const r = racers.find((x) => x.id === id) || racers[0],
      i = racers.indexOf(r),
      num = String(i + 1).padStart(2, '0');
    state.racer = r.id;
    [...grid.children].forEach((b) => {
      const on = b.dataset.racer === r.id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    racersScreen.style.setProperty('--acc', r.color);
    document.getElementById('rpTitle').textContent = r.name.toLowerCase();
    document.getElementById('rpName').textContent = r.name;
    document.getElementById('rpNum').textContent = num;
    document.getElementById('rpCountNow').textContent = num;
    document.getElementById('rpTag').textContent = r.tag;
    STATS.forEach(([k], n) =>
      [...statBox.querySelector('.s-' + k + ' .rp-segs').children].forEach((seg, s) =>
        seg.classList.toggle('on', s < r.stats[n]),
      ),
    );
    artBox.dataset.for = r.id;
    fillImage(artBox, 'portrait', r);
    charBox.dataset.for = r.id;
    fillImage(charBox, 'character', r, 'rp-char');
    if (window.FN1RacerShip) window.FN1RacerShip.setPilot(r.id);
    window.HoverlineCareerUI?.pilot(r.id);
  }
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('.rp-cell');
    if (b) selectRacer(b.dataset.racer);
  });
  selectRacer(state.racer);
  document.getElementById('confirmRacer').addEventListener('click', () => {
    const r = racers.find((x) => x.id === state.racer);
    const params = new URLSearchParams({
      racer: state.racer,
      track: state.track,
      difficulty: state.difficulty.toLowerCase(),
    });
    // Selection is passed directly to Hoverline below.
    if (!window.FN1Race) return;
    show('raceIntro');
    window.FN1Race.startIntro({
      racer: state.racer,
      racerName: r.name,
      racerStats: [...r.stats],
      racerColor: r.color,
      characterArt: charBox.querySelector('img')?.src || artBox.querySelector('img')?.src || null,
      track: state.track,
      trackName: state.trackName,
      difficulty: state.difficulty,
      mode: state.mode,
      onRaceStart: () => {
        current = 'race';
        document.getElementById('app').dataset.screen = 'race';
      },
      onMainMenu: () => show('menu'),
      onContinue: () => show('tracks'),
    });
  });
  const modal = document.getElementById('optionsModal');
  document.getElementById('openOptions').addEventListener('click', () => {
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
  });
  document.getElementById('closeOptions').addEventListener('click', () => {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  });
  modal.addEventListener('click', (e) => {
    if (e.target === modal) document.getElementById('closeOptions').click();
  });
  document.querySelectorAll('.seg').forEach((seg) =>
    seg.addEventListener('click', (e) => {
      if (e.target.tagName !== 'BUTTON') return;
      seg.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
      e.target.classList.add('active');
      if (seg.id === 'qualitySeg')
        document.getElementById('qualityTxt').textContent = e.target.textContent;
    }),
  );
  [
    ['music', 'musicVal'],
    ['fxRange', 'fxVal'],
    ['steer', 'steerVal'],
  ].forEach(([id, out]) =>
    document
      .getElementById(id)
      .addEventListener(
        'input',
        (e) => (document.getElementById(out).textContent = e.target.value + '%'),
      ),
  );
  const backMap = {
    menu: 'landing',
    mode: 'menu',
    arcade: 'menu',
    difficulty: 'menu',
    tracks: 'difficulty',
    racers: 'tracks',
    garage: 'racers',
    challenges: 'menu',
    raceIntro: 'racers',
    race: 'racers',
  };
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input,textarea,select') && e.key !== 'Escape') return;
    if (e.key === 'Enter' && current === 'landing' && !e.target.closest('button')) {
      start();
      return;
    }
    if (e.key === 'Escape') {
      if (modal.classList.contains('open')) {
        document.getElementById('closeOptions').click();
        return;
      }
      if (current === 'garage' && window.HoverlineCareerUI) {
        window.HoverlineCareerUI.closeGarage();
        return;
      }
      if (current === 'race') {
        window.FN1Race?.togglePause?.();
        return;
      }
      if (current !== 'landing') show(backMap[current] || 'menu');
      return;
    }
    if (
      current === 'racers' &&
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
    ) {
      e.preventDefault();
      let i = racers.findIndex((r) => r.id === state.racer);
      const cols = 4;
      const delta =
        e.key === 'ArrowLeft'
          ? -1
          : e.key === 'ArrowRight'
            ? 1
            : e.key === 'ArrowUp'
              ? -cols
              : cols;
      i = (i + delta + racers.length) % racers.length;
      selectRacer(racers[i].id);
      grid.children[i].focus();
      return;
    }
    if (
      current === 'racers' &&
      e.key === 'Enter' &&
      document.activeElement?.classList?.contains('rp-cell')
    ) {
      e.preventDefault();
      document.getElementById('confirmRacer').click();
      return;
    }
    const root = document.getElementById(current);
    if (!root) return;
    const buttons = [...root.querySelectorAll('button:not([disabled])')].filter(
      (b) => b.offsetWidth && b.offsetHeight && !b.closest('[hidden],[aria-hidden="true"]'),
    );
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement);
    if (['ArrowDown', 's', 'S', 'ArrowRight', 'd', 'D'].includes(e.key)) {
      e.preventDefault();
      buttons[(i + 1 + buttons.length) % buttons.length].focus();
    }
    if (['ArrowUp', 'w', 'W', 'ArrowLeft', 'a', 'A'].includes(e.key)) {
      e.preventDefault();
      buttons[(i - 1 + buttons.length) % buttons.length].focus();
    }
  });

  // Ambient particle field
  const c = document.getElementById('fx'),
    ctx = c.getContext('2d');
  let W,
    H,
    dpr,
    stars = [];
  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = innerWidth;
    H = innerHeight;
    c.width = W * dpr;
    c.height = H * dpr;
    c.style.width = W + 'px';
    c.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stars = Array.from(
      {
        length: Math.min(180, Math.floor((W * H) / 9000)),
      },
      () => ({
        x: Math.random() * W,
        y: Math.random() * H,
        z: Math.random(),
        s: Math.random() * 1.3 + 0.2,
        v: Math.random() * 0.14 + 0.04,
      }),
    );
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (const p of stars) {
      p.y += p.v * (1 + p.z * 2);
      if (p.y > H) {
        p.y = -2;
        p.x = Math.random() * W;
      }
      ctx.globalAlpha = 0.18 + p.z * 0.55;
      ctx.fillStyle = p.z > 0.72 ? '#7cecff' : '#d8e8ff';
      ctx.fillRect(p.x, p.y, p.s, p.s * (1 + p.z * 2));
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(draw);
  }
  addEventListener('resize', resize);
  resize();
  draw();

  // Query-state support for later expansion
  const q = new URLSearchParams(location.search);
  if (q.get('track')) {
    const card = document.querySelector(`[data-track-id="${q.get('track')}"]`);
    if (card) card.click();
  }
  if (q.get('racer')) selectRacer(q.get('racer'));
  window.HoverlineUI = {
    show,
    selectRacer,
    get state() {
      return {
        ...state,
      };
    },
  };
  show('landing');
})();
