// Starlight Cartographer — everything the player sees, drawn on one canvas.
// The camera follows the ship across the star map; the HUD, discovery log and
// minimap are drawn in screen space. Screens: title, play, paused, won, lost.
// No assets: every planet, star and the ship itself are drawn from code.

import { FONT, MAP, PALETTE, PODS, SHIP } from './config.js';
import { KIND_ANOMALY, KIND_PLANET } from './world.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_WON = 3;
export const SCREEN_LOST = 4;

const VIEW_HEIGHT = 860;
const RESOURCE_COLOUR = { helium: PALETTE.helium, exotic: PALETTE.exotic, data: PALETTE.data, relic: PALETTE.relic };
const RESOURCE_SHORT = { helium: 'He-3', exotic: 'Exotic', data: 'Data', relic: 'Relic' };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bar(ctx, x, y, w, h, fraction, fill, label, valueText) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  roundRect(ctx, x, y, w, h, 5);
  ctx.fill();
  ctx.fillStyle = fill;
  const fw = Math.max(0, Math.min(1, fraction)) * (w - 4);
  if (fw > 0) {
    roundRect(ctx, x + 2, y + 2, fw, h - 4, 4);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 12px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 8, y + h / 2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(valueText, x + w - 8, y + h / 2 + 0.5);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let dpr = 1;

  function resize() {
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    width = canvas.clientWidth || 1000;
    height = canvas.clientHeight || 760;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function view() {
    const zoom = height / VIEW_HEIGHT;
    return { zoom, viewW: width / zoom, viewH: VIEW_HEIGHT };
  }

  function camera(state) {
    const { zoom, viewW, viewH } = view();
    const s = state.ship;
    let cx = s.x - viewW / 2;
    let cy = s.y - viewH / 2;
    cx = Math.max(0, Math.min(MAP.width - viewW, cx));
    cy = Math.max(0, Math.min(MAP.height - viewH, cy));
    if (viewW >= MAP.width) cx = (MAP.width - viewW) / 2;
    if (viewH >= MAP.height) cy = (MAP.height - viewH) / 2;
    return { zoom, cx, cy, viewW, viewH };
  }

  /** Convert a canvas pixel to a map point (for mouse clicks). */
  function toMap(state, px, py) {
    const cam = camera(state);
    return { x: cam.cx + px / cam.zoom, y: cam.cy + py / cam.zoom };
  }

  function drawWorld(state, time) {
    const cam = camera(state);
    const { zoom, cx, cy } = cam;
    ctx.save();
    if (state.shake > 0) {
      const m = state.shake * 7;
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }
    ctx.fillStyle = PALETTE.space;
    ctx.fillRect(-20, -20, width + 40, height + 40);
    ctx.scale(zoom, zoom);
    ctx.translate(-cx, -cy);

    // Nebula washes.
    for (const n of state.nebulas) {
      const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.radius);
      const col = n.hue === 0 ? '27,42,94' : '61,30,92';
      g.addColorStop(0, `rgba(${col},${n.alpha})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(n.x - n.radius, n.y - n.radius, n.radius * 2, n.radius * 2);
    }
    // Stars.
    for (const st of state.stars) {
      const tw = 0.55 + 0.45 * Math.sin(time * 1.4 + st.twinkle);
      ctx.globalAlpha = tw;
      ctx.fillStyle = PALETTE.star;
      ctx.fillRect(st.x, st.y, st.size, st.size);
    }
    ctx.globalAlpha = 1;

    // Map edge: the surveyed region's boundary.
    ctx.strokeStyle = 'rgba(120,150,220,0.25)';
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 14]);
    ctx.strokeRect(30, 30, MAP.width - 60, MAP.height - 60);
    ctx.setLineDash([]);

    // Home beacon where the survey starts.
    ctx.save();
    ctx.translate(MAP.width / 2, MAP.height - 180);
    ctx.strokeStyle = 'rgba(125,255,176,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = PALETTE.data;
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('HOME BEACON', 0, 44);
    ctx.restore();

    // Fuel pods.
    for (const p of state.pods) {
      if (p.taken) continue;
      const bob = Math.sin(p.bob) * 3;
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.fillStyle = 'rgba(87,217,119,0.18)';
      ctx.beginPath(); ctx.arc(0, 0, PODS.radius + 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PALETTE.fuel;
      roundRect(ctx, -7, -10, 14, 20, 4); ctx.fill();
      ctx.fillStyle = '#0d1526';
      ctx.fillRect(-7, -2, 14, 3);
      ctx.restore();
    }

    // Asteroids.
    for (const r of state.rocks) {
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(r.angle);
      ctx.fillStyle = '#5d6474';
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        const rr = r.radius * (0.8 + 0.2 * Math.sin(i * 2.7));
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath(); ctx.arc(-r.radius * 0.3, -r.radius * 0.3, r.radius * 0.25, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Nav target line.
    if (state.navTarget) {
      const t = state.navTarget;
      ctx.save();
      ctx.strokeStyle = 'rgba(242,201,76,0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(state.ship.x, state.ship.y);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = PALETTE.gold;
      ctx.beginPath(); ctx.arc(t.x, t.y, t.radius + 14, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // Planets and anomalies.
    for (const t of state.targets) {
      drawTarget(state, t, time);
    }

    // The ship.
    drawShip(state, time);

    // Particles and floating text.
    for (const p of state.particles) {
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.colour;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const f of state.floats) {
      if (!f.active) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      ctx.fillStyle = f.colour;
      ctx.font = `bold 15px ${FONT}`;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawTarget(state, t, time) {
    ctx.save();
    ctx.translate(t.x, t.y);
    if (t.kind === KIND_PLANET) {
      const g = ctx.createRadialGradient(-t.radius * 0.35, -t.radius * 0.35, t.radius * 0.1, 0, 0, t.radius);
      g.addColorStop(0, lighten(t.colour));
      g.addColorStop(1, t.colour);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, t.radius, 0, Math.PI * 2); ctx.fill();
      // Surface bands.
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, t.radius, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = -2; i <= 2; i += 1) {
        ctx.fillRect(-t.radius, i * t.radius * 0.42 + Math.sin(t.spin + i) * 4, t.radius * 2, t.radius * 0.16);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath(); ctx.arc(-t.radius * 0.4, -t.radius * 0.45, t.radius * 0.28, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      if (t.ring) {
        ctx.strokeStyle = 'rgba(238,242,255,0.5)';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(0, 0, t.radius * 1.5, t.radius * 0.42, -0.35, 0, Math.PI * 2); ctx.stroke();
      }
    } else {
      // Anomaly: a pulsing halo with a bright core.
      const pulse = 0.7 + 0.3 * Math.sin(time * 2 + t.spin);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, t.radius * pulse);
      g.addColorStop(0, 'rgba(197,140,255,0.85)');
      g.addColorStop(0.5, 'rgba(197,140,255,0.25)');
      g.addColorStop(1, 'rgba(197,140,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, t.radius * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e9d5ff';
      ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(233,213,255,0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, 16 + 4 * Math.sin(time * 3), 0, Math.PI * 2); ctx.stroke();
    }
    // Charted tick or scan ring.
    if (t.charted) {
      ctx.strokeStyle = PALETTE.ok;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, t.radius + 8, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = PALETTE.ok;
      ctx.beginPath(); ctx.arc(t.radius * 0.75, -t.radius * 0.75, 11, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0d1526';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(t.radius * 0.75 - 5, -t.radius * 0.75);
      ctx.lineTo(t.radius * 0.75 - 1, -t.radius * 0.75 + 4);
      ctx.lineTo(t.radius * 0.75 + 6, -t.radius * 0.75 - 5);
      ctx.stroke();
    } else if (state.scanTarget === t) {
      ctx.strokeStyle = PALETTE.helium;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, t.radius + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t.scanProgress);
      ctx.stroke();
    }
    // Name label.
    ctx.fillStyle = t.charted ? PALETTE.ok : PALETTE.text;
    ctx.font = `bold 14px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(t.name, 0, t.radius + 22);
    if (!t.charted) {
      ctx.fillStyle = RESOURCE_COLOUR[t.resource];
      ctx.font = `12px ${FONT}`;
      ctx.fillText(RESOURCE_SHORT[t.resource], 0, t.radius + 38);
    }
    ctx.restore();
  }

  function lighten(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, ((n >> 16) & 255) + 70);
    const g = Math.min(255, ((n >> 8) & 255) + 70);
    const b = Math.min(255, (n & 255) + 70);
    return `rgb(${r},${g},${b})`;
  }

  function drawShip(state, time) {
    const s = state.ship;
    ctx.save();
    ctx.translate(s.x, s.y);
    if (state.flare === 'burn') {
      ctx.fillStyle = 'rgba(255,120,60,0.12)';
      ctx.beginPath(); ctx.arc(0, 0, 60, 0, Math.PI * 2); ctx.fill();
    }
    if (s.invulnerable > 0 && Math.floor(time * 12) % 2 === 0) ctx.globalAlpha = 0.45;
    ctx.rotate(s.angle);
    // Engine flame while thrusting.
    if (s.thrusting) {
      const flick = 14 + Math.random() * 10;
      ctx.fillStyle = PALETTE.flame;
      ctx.beginPath();
      ctx.moveTo(-SHIP.radius, -6);
      ctx.lineTo(-SHIP.radius - flick, 0);
      ctx.lineTo(-SHIP.radius, 6);
      ctx.closePath(); ctx.fill();
    }
    // Hull: a swept survey ship.
    ctx.fillStyle = PALETTE.ship;
    ctx.beginPath();
    ctx.moveTo(SHIP.radius + 8, 0);
    ctx.lineTo(-SHIP.radius * 0.7, -SHIP.radius * 0.75);
    ctx.lineTo(-SHIP.radius * 0.35, 0);
    ctx.lineTo(-SHIP.radius * 0.7, SHIP.radius * 0.75);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7dd7ff';
    ctx.beginPath(); ctx.arc(2, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Scan beam while scanning.
    if (state.scanTarget) {
      const t = state.scanTarget;
      ctx.save();
      ctx.strokeStyle = 'rgba(125,215,255,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(t.x, t.y); ctx.stroke();
      ctx.fillStyle = PALETTE.helium;
      ctx.font = `bold 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(`SCANNING ${Math.floor(t.scanProgress * 100)}%`, s.x, s.y - 30);
      ctx.restore();
    }
  }

  function drawHud(state, best) {
    const pad = 14;
    const barW = 210;
    const barH = 22;
    ctx.fillStyle = 'rgba(13,21,38,0.82)';
    roundRect(ctx, pad - 6, pad - 6, width - 2 * pad + 12, 62, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudLine;
    ctx.lineWidth = 1;
    ctx.stroke();
    bar(ctx, pad, pad + 2, barW, barH, state.fuel / 100, PALETTE.fuel, 'FUEL', `${Math.ceil(state.fuel)}`);
    bar(ctx, pad, pad + 30, barW, barH, state.hull / 100, PALETTE.hull, 'HULL', `${Math.ceil(state.hull)}`);
    // Resources.
    let x = pad + barW + 22;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const key of ['helium', 'exotic', 'data', 'relic']) {
      ctx.fillStyle = RESOURCE_COLOUR[key];
      ctx.beginPath(); ctx.arc(x + 6, pad + 12, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 13px ${FONT}`;
      ctx.fillText(`${RESOURCE_SHORT[key]} ${state[key]}`, x + 15, pad + 12);
      x += 92;
    }
    // Credits, progress, time.
    const right = width - pad;
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 17px ${FONT}`;
    ctx.fillText(`${state.credits} cr`, right, pad + 12);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText(`Charted ${state.charted}/8`, right, pad + 34);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `13px ${FONT}`;
    ctx.fillText(best > 0 ? `${formatTime(state.elapsed)}   Best ${best} cr` : formatTime(state.elapsed), right, pad + 52);
    // Objective line.
    const next = state.charted >= 8 ? 'Survey complete!' : nextObjective(state);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText(`▸ ${next}`, pad, pad + 76);
    // Flare warning.
    if (state.flare === 'calm' && state.flareWarned) {
      ctx.fillStyle = PALETTE.danger;
      ctx.font = `bold 16px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('⚠ SOLAR FLARE INBOUND — SHELTER NEAR A PLANET ⚠', width / 2, pad + 104);
    } else if (state.flare === 'burn') {
      ctx.fillStyle = PALETTE.danger;
      ctx.font = `bold 16px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('☀ SOLAR FLARE — STAY IN A PLANET\u2019S SHADOW ☀', width / 2, pad + 104);
    }
  }

  function nextObjective(state) {
    if (state.scanTarget) return `Scanning ${state.scanTarget.name}… hold steady!`;
    if (state.fuel < 25) return 'Fuel low — grab a green fuel pod before it runs out!';
    const t = state.targets.find((o) => !o.charted);
    if (!t) return 'Survey complete!';
    const d = Math.round(Math.hypot(state.ship.x - t.x, state.ship.y - t.y));
    return `Next: ${t.name} — ${d}m away. Fly close and hold E to scan.`;
  }

  function drawLog(state) {
    const w = 300;
    const h = 132;
    const x = width - w - 14;
    const y = height - h - 14 - 132;
    ctx.fillStyle = 'rgba(13,21,38,0.82)';
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudLine;
    ctx.stroke();
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('DISCOVERY LOG', x + 12, y + 20);
    ctx.font = `12px ${FONT}`;
    const entries = state.log.slice(0, 5);
    entries.forEach((line, i) => {
      ctx.fillStyle = i === 0 ? PALETTE.text : PALETTE.muted;
      ctx.fillText(`• ${line}`, x + 12, y + 42 + i * 17, w - 24);
    });
  }

  function drawMinimap(state) {
    const w = 180;
    const h = 120;
    const x = width - w - 14;
    const y = height - h - 14;
    const sx = w / MAP.width;
    const sy = h / MAP.height;
    ctx.fillStyle = 'rgba(13,21,38,0.82)';
    roundRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudLine;
    ctx.stroke();
    for (const t of state.targets) {
      ctx.fillStyle = t.charted ? PALETTE.ok : RESOURCE_COLOUR[t.resource];
      ctx.beginPath(); ctx.arc(x + t.x * sx, y + t.y * sy, t.charted ? 3 : 4.5, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of state.pods) {
      if (p.taken) continue;
      ctx.fillStyle = PALETTE.fuel;
      ctx.fillRect(x + p.x * sx - 2, y + p.y * sy - 2, 4, 4);
    }
    ctx.fillStyle = PALETTE.ship;
    ctx.beginPath();
    ctx.arc(x + state.ship.x * sx, y + state.ship.y * sy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.ship;
    ctx.beginPath(); ctx.arc(x + state.ship.x * sx, y + state.ship.y * sy, 7, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `11px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('STAR MAP', x + 8, y + 14);
  }

  function panel(title, lines, accent, buttonLabel) {
    const w = 560;
    const h = 330 + lines.length * 0;
    const x = (width - w) / 2;
    const y = (height - h) / 2 - 20;
    ctx.fillStyle = 'rgba(7,11,24,0.88)';
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = `bold 34px ${FONT}`;
    ctx.fillText(title, width / 2, y + 56);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `16px ${FONT}`;
    lines.forEach((line, i) => {
      ctx.fillText(line, width / 2, y + 96 + i * 26);
    });
    // Button.
    const bw = 260;
    const bh = 48;
    const bx = (width - bw) / 2;
    const by = y + h - 66;
    ctx.fillStyle = accent;
    roundRect(ctx, bx, by, bw, bh, 10);
    ctx.fill();
    ctx.fillStyle = '#0d1526';
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillText(buttonLabel, width / 2, by + 31);
    return { id: 'primary', x: bx, y: by, w: bw, h: bh };
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(7,11,24,0.62)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 52px ${FONT}`;
    ctx.fillText('STARLIGHT', width / 2, height / 2 - 168);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 52px ${FONT}`;
    ctx.fillText('CARTOGRAPHER', width / 2, height / 2 - 112);
    ctx.fillStyle = PALETTE.helium;
    ctx.font = `19px ${FONT}`;
    ctx.fillText('Chart every world and anomaly in the sector — before your fuel or hull gives out.', width / 2, height / 2 - 74);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `16px ${FONT}`;
    const lines = [
      'WASD / Arrow keys — thrust      E or Space — scan (hold near a site, slow down)',
      'Click a planet or anomaly — set nav target      P / Esc — pause      R — restart',
      'Fuel pods refill your tanks. Asteroids hurt. Solar flares burn — shelter near a planet.',
      'Survey all 8 sites to win. Fuel out or hull at zero ends the run.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, width / 2, height / 2 - 34 + i * 26));
    if (best > 0) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `bold 16px ${FONT}`;
      ctx.fillText(`Best survey so far: ${best} credits`, width / 2, height / 2 + 82);
    }
    const bw = 300;
    const bh = 54;
    const bx = (width - bw) / 2;
    const by = height / 2 + 108;
    ctx.fillStyle = PALETTE.gold;
    roundRect(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = '#0d1526';
    ctx.font = `bold 21px ${FONT}`;
    ctx.fillText('LAUNCH SURVEY', width / 2, by + 35);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `14px ${FONT}`;
    ctx.fillText('or press Space', width / 2, by + 80);
    return [{ id: 'primary', x: bx, y: by, w: bw, h: bh }];
  }

  function drawPaused(state) {
    ctx.fillStyle = 'rgba(7,11,24,0.6)';
    ctx.fillRect(0, 0, width, height);
    const btn = panel('PAUSED', [
      `Charted ${state.charted}/8 sites · ${state.credits} credits · ${formatTime(state.elapsed)}`,
      'Press P or Esc to keep flying, or R to restart the survey.',
    ], PALETTE.helium, 'RESUME  (P)');
    return [btn];
  }

  function drawWon(state, best) {
    ctx.fillStyle = 'rgba(7,11,24,0.55)';
    ctx.fillRect(0, 0, width, height);
    const lines = [
      `All 8 sites charted in ${formatTime(state.elapsed)} — the sector is mapped!`,
      `${state.credits} credits earned · He-3 ${state.helium} · Exotic ${state.exotic} · Data ${state.data} · Relic ${state.relic}`,
      `Fuel left ${Math.ceil(state.fuel)} · Hull ${Math.ceil(state.hull)} · Best ${best} credits`,
      'The Cartographer\u2019s atlas is complete. Fly it again for a faster survey.',
    ];
    const btn = panel('SURVEY COMPLETE!', lines, PALETTE.ok, 'FLY AGAIN  (R)');
    return [btn];
  }

  function drawLost(state, best) {
    ctx.fillStyle = 'rgba(7,11,24,0.62)';
    ctx.fillRect(0, 0, width, height);
    const reason = state.loseReason === 'fuel'
      ? 'Out of fuel, adrift among the stars.'
      : 'Hull breached — the Cartographer is lost.';
    const lines = [
      reason,
      `Charted ${state.charted}/8 sites · ${state.credits} credits · ${formatTime(state.elapsed)}`,
      'Watch the fuel gauge, grab green pods, shelter from flares.',
    ];
    const btn = panel('SURVEY LOST', lines, PALETTE.danger, 'TRY AGAIN  (R)');
    return [btn];
  }

  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  /** Paint one frame. Returns the clickable buttons for this screen. */
  function draw(state, screen, best, time) {
    resize();
    drawWorld(state, time);
    if (screen === SCREEN_TITLE) return drawTitle(state, best);
    drawHud(state, best);
    drawLog(state);
    drawMinimap(state);
    if (screen === SCREEN_PAUSED) return drawPaused(state);
    if (screen === SCREEN_WON) return drawWon(state, best);
    if (screen === SCREEN_LOST) return drawLost(state, best);
    return [];
  }

  return { draw, resize, toMap, camera };
}
