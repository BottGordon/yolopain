import { paints, trails, effects } from './data/cosmetics.js';
import { challenges } from './data/challenges.js';
import { rivals } from './data/rivals.js';
import { engines } from './data/engines.js';
import { abilities } from './data/abilities.js';
(() => {
  'use strict';

  const ids = Object.keys(abilities),
    key = 'hoverline:career:v1';
  const fresh = () => ({
    version: 1,
    stats: {
      races: 0,
      wins: 0,
      podiums: 0,
      cleanLaps: 0,
      drifts: 0,
      boosts: 0,
      abilities: 0,
      topSpeed: 0,
    },
    tracks: [],
    abilityPilots: [],
    flown: [],
    done: {},
    loadouts: {},
    settings: {
      ghost: true,
      events: true,
    },
    ghosts: {},
  });
  let persistent = true;
  function sanitize(input) {
    const d = fresh(),
      s = input && typeof input === 'object' ? input : {};
    for (const k of Object.keys(d.stats))
      d.stats[k] = Math.max(0, Math.min(1e8, Number(s.stats?.[k]) || 0));
    for (const k of ['tracks', 'abilityPilots', 'flown'])
      d[k] = [
        ...new Set(
          Array.isArray(s[k])
            ? s[k].filter((x) => (k === 'tracks' ? ['cloudline', 'boreal'] : ids).includes(x))
            : [],
        ),
      ];
    for (const c of challenges) d.done[c.id] = !!s.done?.[c.id];
    for (const id of ids) {
      const l = s.loadouts?.[id] || {};
      d.loadouts[id] = {
        paint: paints.some((p) => p.id === l.paint && (!p.unlock || d.done[p.unlock]))
          ? l.paint
          : 'pilot',
        trail: trails.some((p) => p.id === l.trail && (!p.unlock || d.done[p.unlock]))
          ? l.trail
          : 'pilot',
        effect: effects.some((p) => p.id === l.effect && (!p.unlock || d.done[p.unlock]))
          ? l.effect
          : 'pulse',
        number: Math.max(1, Math.min(99, Math.round(Number(l.number) || ids.indexOf(id) + 1))),
      };
    }
    for (const k of ['ghost', 'events']) d.settings[k] = s.settings?.[k] !== false;
    for (const [k, g] of Object.entries(s.ghosts || {}))
      if (
        /^(cloudline|boreal):[012]$/.test(k) &&
        ids.includes(g?.pilot) &&
        g.time > 10 &&
        g.time < 1000 &&
        Array.isArray(g.samples) &&
        g.samples.length > 5 &&
        g.samples.length < 9000 &&
        g.samples.every((a) => Array.isArray(a) && a.length === 6 && a.every(Number.isFinite))
      )
        d.ghosts[k] = {
          pilot: g.pilot,
          time: g.time,
          samples: g.samples,
          loadout: g.loadout || {},
          events: g.events !== false,
        };
    return d;
  }
  let data;
  try {
    data = sanitize(window.__LAUNCH?.career || JSON.parse(localStorage.getItem(key) || 'null'));
    localStorage.setItem('hoverline:save-check', '1');
    localStorage.removeItem('hoverline:save-check');
  } catch (e) {
    data = sanitize(window.__LAUNCH?.career);
    persistent = false;
  }
  function save(notify = true) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {
      persistent = false;
    }
    if (notify && window.parent !== window)
      parent.postMessage(
        {
          type: 'hoverline:career',
          data,
        },
        '*',
      );
    window.dispatchEvent(new CustomEvent('hoverline:career-changed'));
  }
  function value(c) {
    const v = data[c.stat] ?? data.stats[c.stat];
    return Array.isArray(v) ? v.length : Number(v) || 0;
  }
  function check() {
    const earned = [];
    for (const c of challenges)
      if (!data.done[c.id] && value(c) >= c.goal) {
        data.done[c.id] = true;
        earned.push(c.id);
      }
    return earned;
  }
  const profile = (window.HoverlineProfile = {
    get data() {
      return data;
    },
    get persistent() {
      return persistent;
    },
    loadout(id) {
      return {
        ...data.loadouts[id],
      };
    },
    setLoadout(id, patch) {
      if (!ids.includes(id)) return;
      data.loadouts[id] = {
        ...data.loadouts[id],
        ...patch,
      };
      data = sanitize(data);
      save();
    },
    setSetting(name, on) {
      if (['ghost', 'events'].includes(name)) {
        data.settings[name] = !!on;
        save();
      }
    },
    adopt(incoming) {
      data = sanitize(incoming);
      save(false);
    },
    value,
    save,
    record(kind, info = {}) {
      if (kind === 'ability') {
        data.stats.abilities++;
        if (ids.includes(info.pilot) && !data.abilityPilots.includes(info.pilot))
          data.abilityPilots.push(info.pilot);
      }
      if (kind === 'turbo') data.stats.boosts++;
      if (kind === 'drift') data.stats.drifts++;
      if (kind === 'clean') data.stats.cleanLaps++;
      if (kind === 'finish') {
        data.stats.races++;
        if (info.rank === 1) data.stats.wins++;
        if (info.rank <= 3) data.stats.podiums++;
        if (!data.tracks.includes(info.track) && ['cloudline', 'boreal'].includes(info.track))
          data.tracks.push(info.track);
        if (!data.flown.includes(info.pilot) && ids.includes(info.pilot))
          data.flown.push(info.pilot);
        data.stats.topSpeed = Math.max(data.stats.topSpeed, Number(info.topSpeed) || 0);
      }
      const earned = check();
      save();
      if (earned.length && window.parent !== window)
        parent.postMessage(
          {
            type: 'hoverline:unlocks',
            ids: earned,
          },
          '*',
        );
      return earned;
    },
    ghostKey(circuit, diff) {
      return circuit + ':' + diff;
    },
    saveGhost(circuit, diff, ghost) {
      const k = this.ghostKey(circuit, diff),
        prev = data.ghosts[k];
      if (!prev || ghost.time < prev.time) {
        data.ghosts[k] = ghost;
        save();
        return true;
      }
      return false;
    },
  });
  function decorateShip(group, id, requested) {
    const l = requested || profile.loadout(id),
      m = group.userData.materials,
      p = paints.find((x) => x.id === l.paint),
      tr = trails.find((x) => x.id === l.trail);
    if (p?.color && m?.body) {
      m.body.color.set(p.color).convertSRGBToLinear();
      m.body.emissive.copy(m.body.color);
    }
    if (tr?.color && m?.accentMat) {
      m.accentMat.color.set(tr.color);
      m.accentMat.emissive.set(tr.color);
    }
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const c = cv.getContext('2d');
    c.fillStyle = 'rgba(4,8,18,.85)';
    c.beginPath();
    c.roundRect(10, 12, 108, 104, 18);
    c.fill();
    c.strokeStyle = tr?.color || '#c8e5ff';
    c.lineWidth = 4;
    c.stroke();
    c.fillStyle = '#ffffff';
    c.font = '700 70px system-ui';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(l.number || ids.indexOf(id) + 1).padStart(2, '0'), 64, 69);
    const tx = new THREE.CanvasTexture(cv);
    tx.encoding = THREE.sRGBEncoding;
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.64, 0.64),
      new THREE.MeshBasicMaterial({
        map: tx,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    decal.rotation.x = -Math.PI / 2;
    decal.position.set(0, 0.48, 0.38);
    group.add(decal);
    group.userData.loadout = {
      ...l,
    };
    return group;
  }
  window.HoverlineFeatures = {
    abilities,
    engines,
    rivals,
    challenges,
    paints,
    trails,
    effects,
    ids,
    decorateShip,
  };
})();
export const profile = window.HoverlineProfile;
export const features = window.HoverlineFeatures;
