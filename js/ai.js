(function (root) {
  const node = typeof module !== "undefined";
  const P = node ? require("./physics.js") : root.Physics;
  const Rules = node ? require("./rules.js") : root.Rules;
  const { W, H, R, D, POCKETS } = P;

  const LEVELS = {
    easy: { time: 500, list: 8, powers: 1, spins: [0], noise: 0.75, pnoise: 0.07, position: 0, banks: false, safety: false, robust: 0, pick: 3 },
    medium: { time: 900, list: 12, powers: 2, spins: [0, 0.5], noise: 0.33, pnoise: 0.04, position: 0.4, banks: false, safety: false, robust: 0, pick: 1 },
    hard: { time: 2200, list: 18, powers: 3, spins: [0, 0.6, -0.6], noise: 0.11, pnoise: 0.015, position: 1, banks: true, safety: true, robust: 3, pick: 1 },
    insane: { time: 5000, list: 40, powers: 4, spins: [0, 0.35, -0.35, 0.8, -0.8], noise: 0, pnoise: 0, position: 1.4, banks: true, safety: true, robust: 2, pick: 1 }
  };

  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

  function clear(balls, ax, ay, bx, by, skip, width) {
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey || 1;
    for (const b of balls) {
      if (!b.on || b.n === 0 || b.n === skip) continue;
      let t = ((b.x - ax) * ex + (b.y - ay) * ey) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = b.x - ax - ex * t, dy = b.y - ay - ey * t;
      if (dx * dx + dy * dy < width * width) return false;
    }
    return true;
  }

  function line(balls, cue, t, ax, ay, pocket) {
    let dx = ax - t.x, dy = ay - t.y;
    const d2 = Math.hypot(dx, dy);
    dx /= d2;
    dy /= d2;
    const gx = t.x - dx * D, gy = t.y - dy * D;
    if (gx < R - 2 || gx > W - R + 2 || gy < R - 2 || gy > H - R + 2) return null;
    let ux = gx - cue.x, uy = gy - cue.y;
    const d1 = Math.hypot(ux, uy) || 1;
    ux /= d1;
    uy /= d1;
    const cos = ux * dx + uy * dy;
    if (cos < 0.18) return null;
    if (!clear(balls, cue.x, cue.y, gx, gy, t.n, D - 1)) return null;
    const entry = pocket === 1 || pocket === 4 ? Math.max(0, (Math.abs(dy) - 0.4) / 0.6) : 1;
    if (entry === 0) return null;
    const ease = cos * cos * entry / ((1 + d1 / 1400) * (1 + d2 / 700));
    return { n: t.n, pocket, ux, uy, d1, d2, cos, ease };
  }

  function direct(balls, ids) {
    const cue = balls[0], out = [];
    for (const t of balls) {
      if (!t.on || !ids.includes(t.n)) continue;
      for (let p = 0; p < 6; p++) {
        const k = POCKETS[p];
        if (!clear(balls, t.x, t.y, k.ax, k.ay, t.n, D - 4)) continue;
        const c = line(balls, cue, t, k.ax, k.ay, p);
        if (c) out.push(c);
      }
    }
    return out.sort((a, b) => b.ease - a.ease);
  }

  function banks(balls, ids) {
    const cue = balls[0], out = [];
    const mirrors = [["y", R], ["y", H - R], ["x", R], ["x", W - R]];
    for (const t of balls) {
      if (!t.on || !ids.includes(t.n)) continue;
      for (let p = 0; p < 6; p++) {
        for (const [axis, v] of mirrors) {
          const k = POCKETS[p];
          const ax = axis === "x" ? 2 * v - k.ax : k.ax, ay = axis === "y" ? 2 * v - k.ay : k.ay;
          const f = axis === "x" ? (v - t.x) / (ax - t.x) : (v - t.y) / (ay - t.y);
          if (!(f > 0.02 && f < 0.98)) continue;
          const hx = t.x + (ax - t.x) * f, hy = t.y + (ay - t.y) * f;
          if (!clear(balls, t.x, t.y, hx, hy, t.n, D - 4) || !clear(balls, hx, hy, k.ax, k.ay, t.n, D - 4)) continue;
          const c = line(balls, cue, t, ax, ay, -1);
          if (c) {
            c.ease *= 0.35;
            c.bank = true;
            out.push(c);
          }
        }
      }
    }
    return out.sort((a, b) => b.ease - a.ease);
  }

  function basePower(c) {
    const vo = Math.sqrt(520 * c.d2) + 320;
    const vc = vo / Math.max(0.3, c.cos);
    const v = Math.sqrt(vc * vc + 900 * c.d1) + 120;
    return Math.max(0.05, Math.min(1, (v - 150) / 4850));
  }

  function rotate(dx, dy, rad) {
    const c = Math.cos(rad), s = Math.sin(rad);
    return [dx * c - dy * s, dx * s + dy * c];
  }

  function copy(game) {
    return {
      balls: P.clone(game.balls), turn: game.turn, groups: game.groups.slice(), isBreak: game.isBreak,
      inHand: game.inHand, member: game.member, winner: null, shots: game.shots
    };
  }

  function quality(game, team) {
    if (!game.balls[0].on) return 0;
    const list = direct(game.balls, Rules.targets(game, team));
    let q = 0;
    for (let i = 0; i < Math.min(3, list.length); i++) q += list[i].ease / (i * 2 + 1);
    return q;
  }

  function evaluate(game, shot, lv) {
    const g = copy(game), team = g.turn;
    if (shot.cue) {
      g.balls[0].x = shot.cue.x;
      g.balls[0].y = shot.cue.y;
    }
    P.strike(g.balls[0], shot);
    const ev = P.newEvents();
    P.run(g.balls, ev);
    const r = Rules.resolve(g, ev);
    if (r.win !== null) return r.win === team ? 100000 : -100000;
    if (r.rerack) return 0;
    const own = g.groups[team] ? 7 - Rules.remaining(g.balls, g.groups[team]).length : ev.potted.length;
    if (r.keep) return 1000 + own * 30 + quality(g, team) * 600 * lv.position - shot.power * 20;
    const opp = quality(g, 1 - team);
    let score = own * 30 - opp * 500 * lv.position;
    if (r.foul) score -= 900 + (lv.position ? 300 : 0);
    return score;
  }

  function overlaps(balls, x, y) {
    return !Rules.freeSpot(balls, x, y);
  }

  function handSpots(game, ids) {
    const out = [];
    const balls = game.balls;
    for (const t of balls) {
      if (!t.on || !ids.includes(t.n)) continue;
      for (let p = 0; p < 6; p++) {
        const k = POCKETS[p];
        if (!clear(balls, t.x, t.y, k.ax, k.ay, t.n, D - 4)) continue;
        let dx = k.ax - t.x, dy = k.ay - t.y;
        const d2 = Math.hypot(dx, dy);
        dx /= d2;
        dy /= d2;
        for (const [dist, turn] of [[220, 0], [220, 0.35], [220, -0.35], [420, 0.15], [420, -0.15], [110, 0]]) {
          const [rx, ry] = rotate(dx, dy, turn);
          const x = t.x - dx * D - rx * dist, y = t.y - dy * D - ry * dist;
          if (overlaps(balls, x, y)) continue;
          const c = line(balls, { x, y }, t, k.ax, k.ay, p);
          if (c) {
            c.cue = { x, y };
            out.push(c);
            break;
          }
        }
      }
    }
    return out.sort((a, b) => b.ease - a.ease);
  }

  function breakShot(game, lv, rnd) {
    const start = now();
    let best = null, bestScore = -1e9, i = 0;
    const apex = { x: W * 0.72, y: H / 2 };
    do {
      const cue = i === 0 ? { x: W * 0.25, y: H / 2 + 40 } : { x: W * (0.12 + rnd() * 0.13), y: H / 2 + (rnd() - 0.5) * H * 0.7 };
      let dx = apex.x - cue.x, dy = apex.y - cue.y + (i === 0 ? 0 : (rnd() - 0.5) * D * 1.4);
      const d = Math.hypot(dx, dy);
      const shot = { cue, dx: dx / d, dy: dy / d, power: i === 0 ? 1 : 0.82 + rnd() * 0.18, sx: 0, sy: i === 0 ? 0 : (rnd() - 0.5) * 0.8 };
      const s = evaluate(game, shot, lv);
      if (s > bestScore) {
        bestScore = s;
        best = shot;
      }
      i++;
    } while (lv.position >= 1 && now() - start < lv.time * 0.7 && i < 300);
    return best;
  }

  function jitter(shot, lv, rnd, scale) {
    const g = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
    const [dx, dy] = rotate(shot.dx, shot.dy, g() * scale * Math.PI / 180);
    return { cue: shot.cue, dx, dy, power: Math.max(0.03, Math.min(1, shot.power * (1 + g() * lv.pnoise))), sx: shot.sx, sy: shot.sy };
  }

  function choose(game, level, seed) {
    const lv = LEVELS[level], rnd = Rules.rng(seed === undefined ? (Math.random() * 1e9) | 0 : seed);
    const start = now(), left = () => now() - start < lv.time;
    if (game.isBreak) return jitter(breakShot(game, lv, rnd), lv, rnd, lv.noise * 0.3);

    const team = game.turn, ids = Rules.targets(game, team), balls = game.balls;
    let cands = game.inHand ? handSpots(game, ids) : direct(balls, ids);
    if (game.inHand && !cands.length) cands = direct(balls, ids);
    if (lv.banks && !game.inHand && (cands.length < 3 || cands[0].ease < 0.12)) cands = cands.concat(banks(balls, ids));
    cands = cands.slice(0, lv.list);

    const results = [];
    const tryShot = shot => {
      const score = evaluate(game, shot, lv);
      results.push({ shot, score });
      return score;
    };
    const factors = [1.15, 1.55, 0.92, 2.3].slice(0, lv.powers);
    const offsets = [0];
    for (const f of factors) {
      for (const sy of lv.spins) {
        for (const c of cands) {
          if (!left() && results.length) break;
          for (const off of c.bank ? [0, 0.6, -0.6, 1.4, -1.4] : offsets) {
            const [dx, dy] = rotate(c.ux, c.uy, off * Math.PI / 180);
            tryShot({ cue: c.cue, dx, dy, power: Math.min(1, basePower(c) * f), sx: 0, sy });
          }
        }
      }
    }

    let best = results.reduce((m, r) => (r.score > m ? r.score : m), -1e9);
    if (best < 900) {
      const until = now() + lv.time * 0.6;
      const cue = balls[0];
      if (game.inHand && !results.length) {
        for (let i = 0; i < 200; i++) {
          const x = R + rnd() * (W - D), y = R + rnd() * (H - D);
          if (!overlaps(balls, x, y)) {
            game = Object.assign(copy(game), {});
            game.balls[0].x = x;
            game.balls[0].y = y;
            break;
          }
        }
      }
      const origin = game.balls[0];
      const at = game.inHand && cands.length ? cands[0].cue : undefined;
      const from = at || origin;
      const aims = [];
      for (const t of balls) {
        if (!t.on || !ids.includes(t.n)) continue;
        const a = Math.atan2(t.y - from.y, t.x - from.x), d = Math.hypot(t.x - from.x, t.y - from.y);
        const half = Math.asin(Math.min(1, D / d));
        for (const k of [0, 0.5, -0.5, 0.85, -0.85]) aims.push(a + half * k);
      }
      if (lv.safety) for (let i = 0; i < 90; i++) aims.push(i * Math.PI / 45);
      const powers = lv.safety ? [0.2, 0.36, 0.55, 0.8] : [0.32];
      let n = 0;
      for (const power of powers) {
        for (const a of aims) {
          if (n > 8 && now() > until) break;
          tryShot({ cue: at, dx: Math.cos(a), dy: Math.sin(a), power, sx: 0, sy: 0 });
          n++;
        }
      }
      if (!results.length) tryShot({ dx: 1, dy: 0, power: 0.5, sx: 0, sy: 0 });
    }

    results.sort((a, b) => b.score - a.score);
    let chosen = results[0];
    if (lv.robust) {
      let top = -1e9;
      for (const r of results.slice(0, 8)) {
        if (r.score >= 100000 && lv.noise === 0) {
          chosen = r;
          break;
        }
        let sum = r.score;
        for (let i = 0; i < lv.robust; i++) sum += evaluate(game, jitter(r.shot, lv, rnd, Math.max(lv.noise, 0.06)), lv);
        if (sum > top) {
          top = sum;
          chosen = r;
        }
      }
    } else if (lv.pick > 1) {
      const good = results.filter(r => r.score >= results[0].score - 200).slice(0, lv.pick);
      chosen = good[Math.floor(rnd() * good.length)];
    }
    let shot = chosen.shot;
    if (!shot.cue && game.inHand) shot = Object.assign({ cue: { x: game.balls[0].x, y: game.balls[0].y } }, shot);
    return lv.noise ? jitter(shot, lv, rnd, lv.noise) : shot;
  }

  const api = { LEVELS, choose, direct, clear };
  if (node) module.exports = api;
  else root.AI = api;
})(typeof self !== "undefined" ? self : this);
