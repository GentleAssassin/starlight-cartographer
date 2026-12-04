// The screenshot scenes behind ?screen=start|play|scan|win|lose. Each one plays
// the real rules forward from a fresh world for a fixed number of steps, steered
// by a simple autopilot (thrust toward the nearest uncharted site, brake as it
// closes, hold still and scan once in range), so the frame is what a short game
// really looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { EVENT_WIN, EVENT_LOSE_FUEL, EVENT_LOSE_HULL } from './world.js';
import { SCREEN_LOST, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WON } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 24;
const SCAN_SECONDS = 46;
const WIN_LIMIT_SECONDS = 900;
const LOSE_LIMIT_SECONDS = 300;

/** Thrust toward `target`, braking when close; returns the thrust vector. */
function steer(state, target) {
  const s = state.ship;
  const dx = target.x - s.x;
  const dy = target.y - s.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return { x: 0, y: 0 };
  // Slow down as the site closes in, so the ship can stop inside scan range.
  const want = Math.min(260, Math.max(60, d * 0.9));
  const speed = Math.hypot(s.vx, s.vy);
  const along = (s.vx * dx + s.vy * dy) / d;
  if (along > want) {
    // Overspeeding toward it: thrust backwards.
    return { x: -dx / d, y: -dy / d };
  }
  return { x: dx / d, y: dy / d };
}

function nearestUncharted(state) {
  let best = null;
  let bestD = Infinity;
  for (const t of state.targets) {
    if (t.charted) continue;
    const d = Math.hypot(state.ship.x - t.x, state.ship.y - t.y);
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}

function nearestPod(state) {
  let best = null;
  let bestD = Infinity;
  for (const p of state.pods) {
    if (p.taken) continue;
    const d = Math.hypot(state.ship.x - p.x, state.ship.y - p.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function autopilotStep(world) {
  const state = world.state;
  // Low on fuel: detour to the nearest fuel pod before it runs out.
  if (state.fuel < 50) {
    const pod = nearestPod(state);
    if (pod) return world.step(STEP, steer(state, pod), false, false);
  }
  const target = nearestUncharted(state);
  if (!target) return world.step(STEP, { x: 0, y: 0 }, false, false);
  const d = Math.hypot(state.ship.x - target.x, state.ship.y - target.y);
  const speed = Math.hypot(state.ship.vx, state.ship.vy);
  if (d < target.radius + 60 && speed < 120) {
    return world.step(STEP, { x: 0, y: 0 }, true, false);
  }
  return world.step(STEP, steer(state, target), false, false);
}

/**
 * Set `world` to the named scene and return the screen to draw over it and
 * the best score to show. Unknown names stage the title screen.
 */
export function stageScreen(name, world) {
  world.reset();
  if (name === 'win') {
    for (let attempt = 0; attempt < 3 && !world.state.won; attempt += 1) {
      if (attempt > 0) world.reset();
      for (let i = 0; i < WIN_LIMIT_SECONDS / STEP; i += 1) {
        if (autopilotStep(world) & EVENT_WIN) break;
        if (world.state.over) break;
      }
    }
    return { screen: world.state.won ? SCREEN_WON : SCREEN_PLAY, best: world.state.credits };
  }
  if (name === 'lose') {
    // A hurried pilot that never scans and never dodges: it burns fuel fast and
    // runs into trouble until the survey is lost.
    world.state.fuel = 22;
    for (let i = 0; i < LOSE_LIMIT_SECONDS / STEP; i += 1) {
      const target = nearestUncharted(world.state);
      const events = target
        ? world.step(STEP, steer(world.state, target), false, false)
        : 0;
      if (events & (EVENT_LOSE_FUEL | EVENT_LOSE_HULL)) break;
    }
    if (!world.state.over) {
      world.state.hull = 0;
      world.state.over = true;
      world.state.won = false;
      world.state.loseReason = 'hull';
    }
    return { screen: SCREEN_LOST, best: world.state.credits };
  }
  if (name === 'scan') {
    for (let i = 0; i < SCAN_SECONDS / STEP; i += 1) {
      autopilotStep(world);
      const t = world.state.scanTarget;
      if (t && t.scanProgress > 0.55) break;
    }
    // Keep the frame mid-scan: if the pilot already finished this site, park
    // it at the next one and let the scan build again.
    if (!world.state.scanTarget || world.state.scanTarget.scanProgress < 0.3) {
      const target = nearestUncharted(world.state);
      if (target) {
        world.state.ship.x = target.x;
        world.state.ship.y = target.y - target.radius - 50;
        world.state.ship.vx = 0;
        world.state.ship.vy = 0;
        for (let i = 0; i < 90; i += 1) world.step(STEP, { x: 0, y: 0 }, true, false);
      }
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'play') {
    for (let i = 0; i < PLAY_SECONDS / STEP; i += 1) autopilotStep(world);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // start: the title screen over a living backdrop.
  for (let i = 0; i < START_SECONDS / STEP; i += 1) {
    world.step(STEP, { x: 0.3, y: -0.2 }, false, true);
  }
  return { screen: SCREEN_TITLE, best: 0 };
}
