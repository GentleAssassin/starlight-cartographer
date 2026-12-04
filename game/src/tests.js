// Starlight Cartographer — the built-in self-tests behind ?test=1. Each test
// builds a fresh world with a fixed seed, drives the real step() function, and
// reports pass or fail. The results are printed to the console and returned so
// the page can paint them on screen.

import { STEP } from './config.js';
import { createRandom } from './random.js';
import {
  EVENT_FUEL_POD, EVENT_LOSE_FUEL, EVENT_LOSE_HULL, EVENT_SCAN_DONE,
  EVENT_WIN, createWorld,
} from './world.js';

const IDLE = { x: 0, y: 0 };

function check(name, ok, detail) {
  return { name, ok: !!ok, detail: detail ?? '' };
}

function nearTarget(world, target) {
  // Park the ship just off the target, slow and close, ready to scan.
  world.state.ship.x = target.x;
  world.state.ship.y = target.y - target.radius - 40;
  world.state.ship.vx = 0;
  world.state.ship.vy = 0;
}

export function runSelfTests() {
  const results = [];

  // 1. Thrust moves the ship and burns fuel.
  {
    const world = createWorld(createRandom(7));
    const y0 = world.state.ship.y;
    const fuel0 = world.state.fuel;
    for (let i = 0; i < 60; i += 1) world.step(STEP, { x: 0, y: -1 }, false, false);
    results.push(check(
      'thrust moves the ship and burns fuel',
      world.state.ship.y < y0 - 20 && world.state.fuel < fuel0,
      `y ${y0.toFixed(0)} -> ${world.state.ship.y.toFixed(0)}, fuel ${fuel0} -> ${world.state.fuel.toFixed(1)}`,
    ));
  }

  // 2. No thrust, no fuel burn.
  {
    const world = createWorld(createRandom(7));
    const fuel0 = world.state.fuel;
    for (let i = 0; i < 60; i += 1) world.step(STEP, IDLE, false, false);
    results.push(check(
      'idle ship keeps its fuel',
      Math.abs(world.state.fuel - fuel0) < 0.01,
      `fuel ${world.state.fuel.toFixed(2)}`,
    ));
  }

  // 3. Scanning a site charts it, pays credits and logs the find.
  {
    const world = createWorld(createRandom(7));
    const target = world.state.targets[0];
    nearTarget(world, target);
    let events = 0;
    for (let i = 0; i < 300 && !(events & EVENT_SCAN_DONE); i += 1) {
      events |= world.step(STEP, IDLE, true, false);
    }
    results.push(check(
      'scanning charts the site and pays credits',
      target.charted && world.state.charted === 1 && world.state.credits > 0 && world.state.log.length > 1,
      `${target.name}: charted=${target.charted}, credits=${world.state.credits}`,
    ));
  }

  // 4. Scanning needs the ship slow and close: far away, nothing happens.
  {
    const world = createWorld(createRandom(7));
    const target = world.state.targets[0];
    // Park in a corner, far from every site (sites sit 220+ from the edges).
    world.state.ship.x = 60;
    world.state.ship.y = 60;
    world.state.ship.vx = 0;
    world.state.ship.vy = 0;
    let events = 0;
    for (let i = 0; i < 180; i += 1) events |= world.step(STEP, IDLE, true, false);
    results.push(check(
      'scanning from far away charts nothing',
      !target.charted && world.state.charted === 0,
      `charted=${world.state.charted}`,
    ));
  }

  // 5. Charting every site wins the survey.
  {
    const world = createWorld(createRandom(7));
    let events = 0;
    for (const target of world.state.targets) {
      nearTarget(world, target);
      for (let i = 0; i < 300 && !target.charted; i += 1) {
        events |= world.step(STEP, IDLE, true, false);
      }
    }
    results.push(check(
      'charting all 8 sites wins',
      world.state.over && world.state.won && (events & EVENT_WIN) !== 0,
      `charted=${world.state.charted}, won=${world.state.won}`,
    ));
  }

  // 6. Hull at zero loses the survey.
  {
    const world = createWorld(createRandom(7));
    world.state.hull = 1;
    world.state.ship.invulnerable = 0;
    // Ram a rock into the ship by parking the ship on one.
    const rock = world.state.rocks[0];
    world.state.ship.x = rock.x;
    world.state.ship.y = rock.y;
    world.state.ship.vx = 0;
    world.state.ship.vy = 0;
    let events = 0;
    for (let i = 0; i < 120 && !(events & EVENT_LOSE_HULL); i += 1) {
      events |= world.step(STEP, IDLE, false, false);
    }
    results.push(check(
      'hull at zero loses the survey',
      world.state.over && !world.state.won && world.state.loseReason === 'hull',
      `hull=${world.state.hull.toFixed(1)}, reason=${world.state.loseReason}`,
    ));
  }

  // 7. Fuel out and drifted to a stop loses the survey.
  {
    const world = createWorld(createRandom(7));
    world.state.fuel = 0;
    world.state.ship.vx = 0;
    world.state.ship.vy = 0;
    let events = 0;
    for (let i = 0; i < 120 && !(events & EVENT_LOSE_FUEL); i += 1) {
      events |= world.step(STEP, IDLE, false, false);
    }
    results.push(check(
      'fuel out and adrift loses the survey',
      world.state.over && !world.state.won && world.state.loseReason === 'fuel',
      `fuel=${world.state.fuel}, reason=${world.state.loseReason}`,
    ));
  }

  // 8. A fuel pod refills the tanks.
  {
    const world = createWorld(createRandom(7));
    const pod = world.state.pods[0];
    world.state.fuel = 40;
    world.state.ship.x = pod.x;
    world.state.ship.y = pod.y;
    world.state.ship.vx = 0;
    world.state.ship.vy = 0;
    let events = 0;
    for (let i = 0; i < 30 && !(events & EVENT_FUEL_POD); i += 1) {
      events |= world.step(STEP, IDLE, false, false);
    }
    results.push(check(
      'fuel pod refills the tanks',
      pod.taken && world.state.fuel > 40,
      `fuel=${world.state.fuel.toFixed(1)}, taken=${pod.taken}`,
    ));
  }

  // 9. The map always holds 8 survey targets.
  {
    const world = createWorld(createRandom(7));
    results.push(check(
      'the map holds 8 survey targets',
      world.state.targets.length === 8,
      `targets=${world.state.targets.length}`,
    ));
  }

  // 10. A solar flare warns, then burns, then passes.
  {
    const world = createWorld(createRandom(7));
    world.state.flareTimer = 0.05;
    let warned = false;
    let burned = false;
    for (let i = 0; i < 60 * 12; i += 1) {
      const events = world.step(STEP, IDLE, false, true);
      // harmless=true keeps the ship safe; only the flare state machine is checked.
      if (world.state.flare === 'burn') burned = true;
      if (world.state.flareWarned) warned = true;
      if (world.state.flare === 'calm' && burned) break;
    }
    results.push(check(
      'solar flare warns, burns and passes',
      warned && burned,
      `warned=${warned}, burned=${burned}`,
    ));
  }

  const passed = results.filter((r) => r.ok).length;
  for (const r of results) {
    console.log(`TEST ${r.ok ? 'PASS' : 'FAIL'} — ${r.name} (${r.detail})`);
  }
  console.log(`TEST SUMMARY: ${passed}/${results.length} passed`);
  return { results, passed, total: results.length };
}
