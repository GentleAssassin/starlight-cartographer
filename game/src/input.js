// Keyboard and pointer input for Starlight Cartographer. Held keys give a
// thrust vector; one-shot presses (start, pause, restart, scan toggle) are
// queued as bit flags and taken once by the loop, so a press between two
// frames is never lost and never counted twice. A mouse click on a planet or
// anomaly sets it as the nav target; a click elsewhere clears it. The canvas
// reports clicks in screen pixels and the caller converts them to map points.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

const THRUST_KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const SCAN = new Set(['KeyE', 'Space']);

export function createInput(target) {
  const held = new Set();
  let actions = 0;
  let scanHeld = false;
  let click = null;

  window.addEventListener('keydown', (event) => {
    if (event.code in THRUST_KEYS) held.add(event.code);
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    }
    if (SCAN.has(event.code)) scanHeld = true;
    if (event.code in THRUST_KEYS || CONFIRM.has(event.code) || SCAN.has(event.code)) {
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
    if (SCAN.has(event.code)) scanHeld = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.clear();
    scanHeld = false;
  });
  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    click = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  });

  return {
    /** Thrust vector from the held keys, each component in -1..1. */
    thrust() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        const [dx, dy] = THRUST_KEYS[code];
        x += dx; y += dy;
      }
      return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) };
    },
    /** True while the scan key (E or Space) is held. */
    scanning() {
      return scanHeld;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last pointer click in canvas pixels since the last call, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
    /** Queue a confirm press (used by on-screen buttons). */
    confirm() {
      actions |= ACTION_CONFIRM;
    },
    /** Queue a restart press (used by on-screen buttons). */
    restart() {
      actions |= ACTION_RESTART;
    },
  };
}
