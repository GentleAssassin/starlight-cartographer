// Starlight Cartographer — boot and the one loop: input is read every frame,
// the world advances in fixed 1/60 s steps (several in a slow frame, none in
// a fast one), and the renderer paints what is there. The game moves between
// five screens: title, play, paused, won and lost.
//
// ?seed=N fixes the star map. ?screen=start|play|scan|win|lose (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. ?test=1 runs the built-in self-tests
// and paints their results.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  EVENT_FLARE_WARN, EVENT_FUEL_POD, EVENT_HIT, EVENT_LOSE_FUEL, EVENT_LOSE_HULL,
  EVENT_SCAN_DONE, EVENT_WIN, createWorld,
} from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_LOST, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WON } from './render.js';
import { stageScreen } from './shots.js';
import { runSelfTests } from './tests.js';
import { createSound } from './sound.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const screenParam = params.get('screen');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const testMode = params.get('test') === '1';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

/** Thrust toward a nav target, braking as it closes in. */
function steerToward(state, target) {
  const s = state.ship;
  const dx = target.x - s.x;
  const dy = target.y - s.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return { x: 0, y: 0 };
  const want = Math.min(260, Math.max(60, d * 0.9));
  const along = (s.vx * dx + s.vy * dy) / d;
  if (along > want) return { x: -dx / d, y: -dy / d };
  return { x: dx / d, y: dy / d };
}

function runScreenShot(name) {
  const scene = stageScreen(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, performance.now() / 1000);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runTests() {
  const { results, passed, total } = runSelfTests();
  window.__testsDone = true;
  window.__testsPassed = passed === total;
  const ctx = canvas.getContext('2d');
  function paint() {
    canvas.width = canvas.clientWidth || 1000;
    canvas.height = canvas.clientHeight || 760;
    ctx.fillStyle = '#070b18';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'left';
    ctx.fillStyle = passed === total ? '#7dffb0' : '#ff7d6b';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(`SELF-TESTS: ${passed}/${total} passed`, 40, 60);
    ctx.font = '16px system-ui, sans-serif';
    results.forEach((r, i) => {
      ctx.fillStyle = r.ok ? '#7dffb0' : '#ff7d6b';
      ctx.fillText(`${r.ok ? 'PASS' : 'FAIL'} — ${r.name}`, 40, 100 + i * 28);
      ctx.fillStyle = '#9aa8c7';
      ctx.fillText(r.detail, 420, 100 + i * 28);
    });
  }
  paint();
  window.addEventListener('resize', paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let buttons = [];
  let thrustSoundAt = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each find.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    sound.unlock();
    announce('Playing. Chart all 8 sites. Watch your fuel.');
  }

  function endGame(won) {
    screen = won ? SCREEN_WON : SCREEN_LOST;
    if (world.state.credits > best) {
      best = world.state.credits;
      saveBest(best);
    }
    if (won) {
      sound.win();
      announce(`Survey complete! ${world.state.credits} credits. Best ${best}.`);
    } else {
      sound.lose();
      announce(`Survey lost. ${world.state.credits} credits. Best ${best}.`);
    }
  }

  function handleEvents(events) {
    if (events & EVENT_SCAN_DONE) {
      sound.scanDone();
      announce(world.state.log[0] ?? 'Site charted.');
    }
    if (events & EVENT_HIT) {
      sound.hit();
      announce(`Asteroid strike. Hull ${Math.ceil(world.state.hull)}.`);
    }
    if (events & EVENT_FUEL_POD) sound.fuel();
    if (events & EVENT_FLARE_WARN) {
      sound.flareWarn();
      announce('Solar flare inbound. Shelter near a planet.');
    }
    if (events & EVENT_WIN) endGame(true);
    else if (events & (EVENT_LOSE_FUEL | EVENT_LOSE_HULL)) endGame(false);
  }

  function handleClick() {
    const click = input.takeClick();
    if (!click) return;
    sound.unlock();
    // Buttons first.
    for (const b of buttons) {
      if (click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h) {
        if (screen === SCREEN_TITLE) startGame();
        else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
        else if (screen === SCREEN_WON || screen === SCREEN_LOST) startGame();
        return;
      }
    }
    if (screen !== SCREEN_PLAY) return;
    // Otherwise: pick a survey site as the nav target, or clear it.
    const point = renderer.toMap(world.state, click.x, click.y);
    let picked = null;
    let pickedD = Infinity;
    for (const t of world.state.targets) {
      const d = Math.hypot(point.x - t.x, point.y - t.y);
      if (d < t.radius + 40 && d < pickedD) { pickedD = d; picked = t; }
    }
    world.state.navTarget = picked;
    if (picked) announce(`Nav target set: ${picked.name}. Fly close and hold E to scan.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE || screen === SCREEN_WON || screen === SCREEN_LOST) startGame();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    } else if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { x: 0.25, y: -0.15 }, false, true);
      return;
    }
    const keys = input.thrust();
    let thrust = keys;
    // A nav target steers for the player when no thrust key is held.
    if (keys.x === 0 && keys.y === 0 && world.state.navTarget) {
      thrust = steerToward(world.state, world.state.navTarget);
    }
    // Clicking a site also arms auto-scan: in range and slow, the survey runs itself.
    const nav = world.state.navTarget;
    const autoScan = !!nav && !nav.charted
      && Math.hypot(world.state.ship.x - nav.x, world.state.ship.y - nav.y) < nav.radius + 100
      && Math.hypot(world.state.ship.vx, world.state.ship.vy) < 120;
    const scanning = input.scanning() || autoScan;
    const events = world.step(STEP, thrust, scanning, false);
    if (world.state.ship.thrusting && performance.now() - thrustSoundAt > 140) {
      thrustSoundAt = performance.now();
      sound.thrust();
    }
    if (world.state.scanTarget) sound.scanTick();
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    handleClick();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    buttons = renderer.draw(world.state, screen, best, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting it drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyM') {
      const muted = sound.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
  });

  // A read-only handle for automated play-testing (never used by the game itself).
  window.__cartographer = {
    state: world.state,
    screen: () => screen,
    start: startGame,
  };

  announce('Starlight Cartographer. Press Space or click to launch the survey.');
  requestAnimationFrame(frame);
}

if (testMode) runTests();
else if (screenParam) runScreenShot(screenParam);
else runGame();
