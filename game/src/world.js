// Starlight Cartographer — the game's rules and state, with no drawing and no
// browser in it: the survey ship, the star map's planets and anomalies, scanning,
// fuel and hull, asteroids and solar flares, the discovery log and the win/lose
// conditions. step() advances one fixed step and returns what happened as bit
// flags, so the caller can react without the world knowing about screens or
// sound. Nothing here allocates after createWorld returns.

import {
  ASTEROID_DAMAGE, CREDIT, FLARE, FLARE_DAMAGE_PER_SECOND, FUEL_BURN_PER_SECOND,
  FUEL_POD_VALUE, FUEL_START, HULL_START, MAP, PODS, ROCKS, SCAN_FUEL_COST,
  SCAN_RANGE, SCAN_SECONDS, SHELTER_FACTOR, SHIP, TARGET_COUNT,
} from './config.js';
import { pick } from './random.js';

export const KIND_PLANET = 0;
export const KIND_ANOMALY = 1;

export const EVENT_SCAN_DONE = 1;
export const EVENT_HIT = 2;
export const EVENT_FUEL_POD = 4;
export const EVENT_FLARE_WARN = 8;
export const EVENT_FLARE_START = 16;
export const EVENT_FLARE_END = 32;
export const EVENT_WIN = 64;
export const EVENT_LOSE_FUEL = 128;
export const EVENT_LOSE_HULL = 256;

const PLANET_NAMES = [
  ['Emberfall', 'helium', '#e8703a', 46, 'A scorched world of glass deserts.'],
  ['Tidewater', 'data', '#3fa7c9', 52, 'Endless blue seas under two moons.'],
  ['Vermilion Reach', 'helium', '#c94f6d', 40, 'Rust-red canyons, thin bright air.'],
  ['Gallowglass', 'exotic', '#8f7bd8', 58, 'A violet giant humming with storms.'],
  ['Pale Anchorage', 'data', '#a8c4d4', 36, 'Ice shelves over a black ocean.'],
];
const ANOMALY_NAMES = [
  ['The Wreck of the Kestrel', 'relic', 30, 'A derelict colony ship, cold and quiet.'],
  ['Comet Halcyon', 'helium', 24, 'A slow comet trailing bright ice.'],
  ['The Veiled Nebula', 'exotic', 64, 'A cloud that sings on the long band.'],
];

const RESOURCE_LABEL = { helium: 'Helium-3', exotic: 'Exotic matter', data: 'Survey data', relic: 'Relic tech' };

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function createWorld(random) {
  const stars = [];
  for (let i = 0; i < 260; i += 1) {
    stars.push({
      x: random() * MAP.width, y: random() * MAP.height,
      size: 0.6 + random() * 1.8, twinkle: random() * Math.PI * 2,
    });
  }
  const nebulas = [];
  for (let i = 0; i < 7; i += 1) {
    nebulas.push({
      x: random() * MAP.width, y: random() * MAP.height,
      radius: 180 + random() * 260, hue: i % 2 === 0 ? 0 : 1, alpha: 0.05 + random() * 0.05,
    });
  }

  const targets = [];
  const placed = [];
  function farFromOthers(x, y, minGap) {
    for (const p of placed) if (distance(x, y, p.x, p.y) < minGap) return false;
    return true;
  }
  function placeSpot(minGap) {
    for (let tries = 0; tries < 200; tries += 1) {
      const x = 220 + random() * (MAP.width - 440);
      const y = 220 + random() * (MAP.height - 440);
      if (farFromOthers(x, y, minGap)) {
        placed.push({ x, y });
        return { x, y };
      }
    }
    const spot = { x: 220 + random() * (MAP.width - 440), y: 220 + random() * (MAP.height - 440) };
    placed.push(spot);
    return spot;
  }
  for (const [name, resource, colour, radius, blurb] of PLANET_NAMES) {
    const spot = placeSpot(420);
    targets.push({
      kind: KIND_PLANET, name, resource, colour, radius, blurb,
      x: spot.x, y: spot.y, charted: false, scanProgress: 0,
      ring: random() < 0.4, spin: random() * Math.PI * 2,
    });
  }
  for (const [name, resource, radius, blurb] of ANOMALY_NAMES) {
    const spot = placeSpot(420);
    targets.push({
      kind: KIND_ANOMALY, name, resource, colour: '#c58cff', radius, blurb,
      x: spot.x, y: spot.y, charted: false, scanProgress: 0,
      ring: false, spin: random() * Math.PI * 2,
    });
  }
  // The comet drifts slowly across the map; the rest hold their orbits.
  const comet = targets.find((t) => t.name === 'Comet Halcyon');
  comet.vx = 6 + random() * 6;
  comet.vy = -4 + random() * 8;

  const pods = [];
  for (let i = 0; i < PODS.count; i += 1) {
    const spot = placeSpot(260);
    pods.push({ x: spot.x, y: spot.y, taken: false, bob: random() * Math.PI * 2 });
  }
  const rocks = [];
  for (let i = 0; i < ROCKS.count; i += 1) {
    rocks.push({
      x: random() * MAP.width, y: random() * MAP.height,
      radius: ROCKS.minRadius + random() * (ROCKS.maxRadius - ROCKS.minRadius),
      vx: (random() - 0.5) * 2 * ROCKS.maxSpeed,
      vy: (random() - 0.5) * 2 * ROCKS.maxSpeed,
      spin: (random() - 0.5) * 1.2, angle: random() * Math.PI * 2,
    });
  }

  const ship = {
    x: MAP.width / 2, y: MAP.height - 180, vx: 0, vy: 0, angle: -Math.PI / 2,
    thrusting: false, invulnerable: 0,
  };
  const particles = [];
  for (let i = 0; i < 160; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, colour: '#ffffff' });
  }
  const floats = [];
  for (let i = 0; i < 24; i += 1) {
    floats.push({ active: false, x: 0, y: 0, life: 0, text: '', colour: '#ffffff' });
  }

  const state = {
    ship, targets, pods, rocks, stars, nebulas, particles, floats,
    fuel: FUEL_START, hull: HULL_START,
    helium: 0, exotic: 0, data: 0, relic: 0,
    credits: 0, charted: 0, elapsed: 0,
    flare: 'calm', flareTimer: FLARE.firstAt, flareWarned: false,
    log: [], shake: 0, navTarget: null, over: false, won: false, loseReason: '',
    scanTarget: null,
  };

  function logEntry(text) {
    state.log.unshift(text);
    if (state.log.length > 8) state.log.length = 8;
  }

  function burst(x, y, colour, count, speed) {
    let made = 0;
    for (const p of particles) {
      if (made >= count) break;
      if (p.active) continue;
      p.active = true;
      p.x = x; p.y = y;
      const a = random() * Math.PI * 2;
      const s = speed * (0.4 + random() * 0.8);
      p.vx = Math.cos(a) * s; p.vy = Math.sin(a) * s;
      p.maxLife = 0.5 + random() * 0.6; p.life = p.maxLife;
      p.size = 1.5 + random() * 2.5; p.colour = colour;
      made += 1;
    }
  }

  function floatText(x, y, text, colour) {
    for (const f of floats) {
      if (f.active) continue;
      f.active = true; f.x = x; f.y = y; f.life = 1.4; f.text = text; f.colour = colour;
      return;
    }
  }

  function freeTargetNearShip() {
    let best = null;
    let bestD = Infinity;
    for (const t of targets) {
      if (t.charted) continue;
      const d = distance(ship.x, ship.y, t.x, t.y) - t.radius;
      if (d < bestD) { bestD = d; best = t; }
    }
    return best;
  }

  function nearestUncharted() {
    let best = null;
    let bestD = Infinity;
    for (const t of targets) {
      if (t.charted) continue;
      const d = distance(ship.x, ship.y, t.x, t.y);
      if (d < bestD) { bestD = d; best = t; }
    }
    return best;
  }

  function sheltered() {
    for (const t of targets) {
      if (distance(ship.x, ship.y, t.x, t.y) < t.radius * SHELTER_FACTOR) return t;
    }
    return null;
  }

  function reset() {
    ship.x = MAP.width / 2; ship.y = MAP.height - 180;
    ship.vx = 0; ship.vy = 0; ship.angle = -Math.PI / 2; ship.invulnerable = 0;
    for (const t of targets) { t.charted = false; t.scanProgress = 0; }
    for (const p of pods) p.taken = false;
    for (const p of particles) p.active = false;
    for (const f of floats) f.active = false;
    state.fuel = FUEL_START; state.hull = HULL_START;
    state.helium = 0; state.exotic = 0; state.data = 0; state.relic = 0;
    state.credits = 0; state.charted = 0; state.elapsed = 0;
    state.flare = 'calm'; state.flareTimer = FLARE.firstAt; state.flareWarned = false;
    state.log = []; state.shake = 0; state.navTarget = null;
    state.over = false; state.won = false; state.loseReason = ''; state.scanTarget = null;
    logEntry('Survey launched from the home beacon. Chart all 8 sites.');
  }

  function finishScan(target) {
    target.charted = true;
    target.scanProgress = 0;
    state.charted += 1;
    if (state.navTarget === target) state.navTarget = null;
    const amount = 2 + Math.floor(random() * 3);
    state[target.resource] += amount;
    const pay = CREDIT[target.resource] + amount * 15;
    state.credits += pay;
    state.fuel = Math.max(0, state.fuel - SCAN_FUEL_COST);
    burst(target.x, target.y, '#7dffb0', 26, 120);
    floatText(target.x, target.y - target.radius - 18, `+${pay} cr  ·  ${amount} ${RESOURCE_LABEL[target.resource]}`, '#7dffb0');
    logEntry(`${target.name} charted — ${amount} ${RESOURCE_LABEL[target.resource]} (+${pay} cr)`);
    return EVENT_SCAN_DONE;
  }

  /**
   * One fixed step. `thrust` is {x, y} in -1..1 (keyboard) or a nav-target steer
   * the caller folds in; `scanning` is true while the scan key is held. With
   * `harmless` set (the title screen's backdrop) the ship drifts but nothing
   * can be charted, hit or lost.
   */
  function step(dt, thrust, scanning, harmless) {
    if (state.over) return 0;
    let events = 0;
    state.elapsed += dt;

    // --- thrust and drift ---
    const mag = Math.hypot(thrust.x, thrust.y);
    ship.thrusting = mag > 0.05 && state.fuel > 0;
    if (ship.thrusting) {
      const nx = thrust.x / Math.max(1, mag);
      const ny = thrust.y / Math.max(1, mag);
      ship.vx += nx * SHIP.thrust * dt;
      ship.vy += ny * SHIP.thrust * dt;
      ship.angle = Math.atan2(ny, nx);
      // The title screen's backdrop drift never burns fuel.
      if (!harmless) state.fuel = Math.max(0, state.fuel - FUEL_BURN_PER_SECOND * dt);
      if (random() < 0.6) {
        const back = ship.angle + Math.PI;
        burst(
          ship.x + Math.cos(back) * SHIP.radius, ship.y + Math.sin(back) * SHIP.radius,
          pick(random, ['#ff9f43', '#ffd166', '#ff7d6b']), 1, 40,
        );
      }
    }
    const drag = Math.exp(-SHIP.drag * dt);
    ship.vx *= drag; ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < 40) { ship.x = 40; ship.vx = Math.abs(ship.vx) * 0.4; }
    if (ship.x > MAP.width - 40) { ship.x = MAP.width - 40; ship.vx = -Math.abs(ship.vx) * 0.4; }
    if (ship.y < 40) { ship.y = 40; ship.vy = Math.abs(ship.vy) * 0.4; }
    if (ship.y > MAP.height - 40) { ship.y = MAP.height - 40; ship.vy = -Math.abs(ship.vy) * 0.4; }
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 3);

    // --- the comet keeps drifting ---
    if (comet) {
      comet.x += comet.vx * dt;
      comet.y += comet.vy * dt;
      if (comet.x < 120 || comet.x > MAP.width - 120) comet.vx *= -1;
      if (comet.y < 120 || comet.y > MAP.height - 120) comet.vy *= -1;
    }
    for (const t of targets) t.spin += dt * 0.05;

    // --- rocks drift and spin ---
    for (const r of rocks) {
      r.x += r.vx * dt; r.y += r.vy * dt; r.angle += r.spin * dt;
      if (r.x < 20) { r.x = 20; r.vx = Math.abs(r.vx); }
      if (r.x > MAP.width - 20) { r.x = MAP.width - 20; r.vx = -Math.abs(r.vx); }
      if (r.y < 20) { r.y = 20; r.vy = Math.abs(r.vy); }
      if (r.y > MAP.height - 20) { r.y = MAP.height - 20; r.vy = -Math.abs(r.vy); }
    }

    // --- solar flares: warn, burn, pass ---
    state.flareTimer -= dt;
    if (state.flare === 'calm' && state.flareTimer <= FLARE.warnSeconds && !state.flareWarned) {
      state.flareWarned = true;
      events |= EVENT_FLARE_WARN;
      logEntry('⚠ Solar flare inbound — shelter near a planet!');
    }
    if (state.flare === 'calm' && state.flareTimer <= 0) {
      state.flare = 'burn';
      state.flareTimer = FLARE.burnSeconds;
      events |= EVENT_FLARE_START;
    } else if (state.flare === 'burn') {
      if (!harmless && !sheltered()) {
        state.hull = Math.max(0, state.hull - FLARE_DAMAGE_PER_SECOND * dt);
        if (random() < 0.3) burst(ship.x, ship.y, '#ffb37d', 1, 60);
      }
      if (state.flareTimer <= 0) {
        state.flare = 'calm';
        state.flareTimer = FLARE.every;
        state.flareWarned = false;
        events |= EVENT_FLARE_END;
        logEntry('Solar flare passed.');
      }
    }

    if (harmless) {
      updateParticles(dt);
      return events;
    }

    // --- scanning: hold still-ish near an uncharted site and hold the scan key ---
    state.scanTarget = null;
    const near = freeTargetNearShip();
    if (near && distance(ship.x, ship.y, near.x, near.y) < near.radius + SCAN_RANGE && scanning && speed < 140) {
      state.scanTarget = near;
      near.scanProgress += dt / SCAN_SECONDS;
      if (random() < 0.4) burst(near.x, near.y, '#7dd7ff', 1, 50);
      if (near.scanProgress >= 1) events |= finishScan(near);
    } else if (near) {
      near.scanProgress = Math.max(0, near.scanProgress - dt * 0.5);
    }

    // --- fuel pods ---
    for (const p of pods) {
      if (p.taken) continue;
      p.bob += dt;
      if (distance(ship.x, ship.y, p.x, p.y) < SHIP.radius + PODS.radius + 6) {
        p.taken = true;
        state.fuel = Math.min(100, state.fuel + FUEL_POD_VALUE);
        burst(p.x, p.y, '#57d977', 18, 90);
        floatText(p.x, p.y - 20, `+${FUEL_POD_VALUE} fuel`, '#57d977');
        logEntry(`Fuel pod collected (+${FUEL_POD_VALUE} fuel)`);
        events |= EVENT_FUEL_POD;
      }
    }

    // --- asteroid collisions ---
    if (ship.invulnerable === 0) {
      for (const r of rocks) {
        if (distance(ship.x, ship.y, r.x, r.y) < SHIP.radius + r.radius - 4) {
          state.hull = Math.max(0, state.hull - ASTEROID_DAMAGE);
          ship.invulnerable = 1.2;
          state.shake = 1;
          const push = Math.atan2(ship.y - r.y, ship.x - r.x);
          ship.vx += Math.cos(push) * 160;
          ship.vy += Math.sin(push) * 160;
          burst(ship.x, ship.y, '#ff7d6b', 22, 150);
          floatText(ship.x, ship.y - 24, `-${ASTEROID_DAMAGE} hull`, '#ff7d6b');
          logEntry(`Asteroid strike! Hull -${ASTEROID_DAMAGE}`);
          events |= EVENT_HIT;
          break;
        }
      }
    }

    updateParticles(dt);

    // --- win / lose ---
    if (state.charted >= TARGET_COUNT) {
      state.over = true; state.won = true;
      logEntry(`Survey complete! All ${TARGET_COUNT} sites charted.`);
      events |= EVENT_WIN;
    } else if (state.hull <= 0) {
      state.over = true; state.won = false; state.loseReason = 'hull';
      logEntry('Hull breached — the Cartographer is lost.');
      events |= EVENT_LOSE_HULL;
    } else if (state.fuel <= 0 && speed < 8) {
      state.over = true; state.won = false; state.loseReason = 'fuel';
      logEntry('Fuel exhausted — adrift among the stars.');
      events |= EVENT_LOSE_FUEL;
    }
    return events;
  }

  function updateParticles(dt) {
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.98; p.vy *= 0.98;
    }
    for (const f of floats) {
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) f.active = false;
      f.y -= 22 * dt;
    }
  }

  reset();
  return {
    state, reset, step, nearestUncharted, sheltered,
    resourceLabel: (key) => RESOURCE_LABEL[key],
  };
}
