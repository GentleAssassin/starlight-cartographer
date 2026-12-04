// Starlight Cartographer — every tuning number and colour in one place.
//
// The survey map is a fixed logical area (2400 x 1600) and the camera follows
// the ship, so no rule below depends on the browser window's size. The
// renderer scales the logical view to whatever the canvas is.
export const MAP = { width: 2400, height: 1600 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** What the cartographer flies: thrust, drag and the survey ship's limits. */
export const SHIP = {
  radius: 14,
  thrust: 340,
  drag: 0.55,
  maxSpeed: 320,
  turnRate: 9,
};

/** Fuel and hull the ship starts with, and what refills or hurts them. */
export const FUEL_START = 100;
export const HULL_START = 100;
export const FUEL_BURN_PER_SECOND = 5.5;
export const FUEL_POD_VALUE = 28;
export const SCAN_FUEL_COST = 2;
export const ASTEROID_DAMAGE = 14;
export const FLARE_DAMAGE_PER_SECOND = 4;

/** How many survey targets the map holds, and how long a scan takes. */
export const TARGET_COUNT = 8;
export const SCAN_SECONDS = 1.6;
export const SCAN_RANGE = 110;
export const SHELTER_FACTOR = 2.1;

/** Solar flares: a warning, then a burn while the ship is out in the open. */
export const FLARE = { firstAt: 32, every: 38, warnSeconds: 3, burnSeconds: 6 };

/** Drifting fuel pods and rocks: how many, how big, how fast. */
export const PODS = { count: 7, radius: 12 };
export const ROCKS = { count: 26, minRadius: 10, maxRadius: 26, maxSpeed: 26 };

/** Credits paid per survey, by what the target holds. */
export const CREDIT = { helium: 120, exotic: 260, data: 180, relic: 320 };

export const PALETTE = {
  space: '#070b18',
  nebulaA: '#1b2a5e',
  nebulaB: '#3d1e5c',
  star: '#e8ecff',
  hud: '#0d1526',
  hudLine: '#2c3a58',
  text: '#eef2ff',
  muted: '#9aa8c7',
  gold: '#f2c94c',
  helium: '#7dd7ff',
  exotic: '#c58cff',
  data: '#7dffb0',
  relic: '#ffb37d',
  fuel: '#57d977',
  hull: '#ff7d6b',
  danger: '#ff5d5d',
  ok: '#7dffb0',
  ship: '#ffd166',
  flame: '#ff9f43',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best credits total is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-cartographer.best';
