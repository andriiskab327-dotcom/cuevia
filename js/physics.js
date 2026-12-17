(function (root) {
  const W = 2540, H = 1270, R = 28.575, D = 2 * R;
  const CG = 84, MG = 66;
  const POCKETS = [
    { x: -14, y: -14, r: 50, ax: 10, ay: 10 },
    { x: W / 2, y: -38, r: 52, ax: W / 2, ay: -6 },
    { x: W + 14, y: -14, r: 50, ax: W - 10, ay: 10 },
    { x: -14, y: H + 14, r: 50, ax: 10, ay: H - 10 },
    { x: W / 2, y: H + 38, r: 52, ax: W / 2, ay: H + 6 },
    { x: W + 14, y: H + 14, r: 50, ax: W - 10, ay: H - 10 }
  ];
  const WALLS = [];
  function wall(a, b, c, d) { WALLS.push([a, b, c, d]); }
  for (const [y, o] of [[0, -1], [H, 1]]) {
    wall(CG, y, W / 2 - MG, y);
    wall(W / 2 + MG, y, W - CG, y);
    wall(CG, y, CG - 40, y + o * 40);
    wall(W / 2 - MG, y, W / 2 - MG + 13, y + o * 40);
    wall(W / 2 + MG, y, W / 2 + MG - 13, y + o * 40);
    wall(W - CG, y, W - CG + 40, y + o * 40);
  }
  for (const [x, o] of [[0, -1], [W, 1]]) {
    wall(x, CG, x, H - CG);
    wall(x, CG, x + o * 40, CG - 40);
    wall(x, H - CG, x + o * 40, H - CG + 40);
  }

  function clone(balls) {
    const out = new Array(balls.length);
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      out[i] = { n: b.n, x: b.x, y: b.y, vx: b.vx, vy: b.vy, qx: b.qx, qy: b.qy, s: b.s, on: b.on };
    }
    return out;
  }

  function newEvents() {
    return { first: null, railAfter: false, potted: [], cushions: 0, sounds: null };
  }

  function strike(cue, shot) {
    const speed = 150 + shot.power * 4850;
    cue.vx = shot.dx * speed;
    cue.vy = shot.dy * speed;
    cue.qx = cue.vx * shot.sy * 1.2;
    cue.qy = cue.vy * shot.sy * 1.2;
    cue.s = shot.sx * speed * 0.55;
  }

  function isMoving(b) {
    return b.on && (b.vx !== 0 || b.vy !== 0 || b.qx !== 0 || b.qy !== 0);
  }

  function moving(balls) {
    for (let i = 0; i < balls.length; i++) if (isMoving(balls[i])) return true;
    return false;
  }

  function stepSize(balls) {
    let m = 0;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (!b.on) continue;
      const v = b.vx * b.vx + b.vy * b.vy;
      if (v > m) m = v;
    }
    m = Math.sqrt(m);
    return m * (1 / 240) > 8 ? 8 / m : 1 / 240;
  }

  function cloth(b, dt) {
    const ux = b.vx - b.qx, uy = b.vy - b.qy;
    const u = Math.sqrt(ux * ux + uy * uy);
    if (u > 6) {
      const a = 1900 * dt;
      if (u <= a * 3.5) {
        const fx = b.vx - ux * 2 / 7, fy = b.vy - uy * 2 / 7;
        b.vx = b.qx = fx;
        b.vy = b.qy = fy;
      } else {
        const nx = ux / u, ny = uy / u;
        b.vx -= nx * a;
        b.vy -= ny * a;
        b.qx += nx * a * 2.5;
        b.qy += ny * a * 2.5;
      }
    } else {
      const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      const nv = v - (170 + 0.14 * v) * dt;
      if (nv <= 4) {
        b.vx = b.vy = b.qx = b.qy = 0;
      } else {
        const k = nv / v;
        b.vx *= k;
        b.vy *= k;
        b.qx = b.vx;
        b.qy = b.vy;
      }
    }
    if (b.s !== 0) {
      const d = 500 * dt;
      b.s = b.s > d ? b.s - d : b.s < -d ? b.s + d : 0;
    }
  }

  function pot(b, i, ev) {
    b.on = false;
    b.vx = b.vy = b.qx = b.qy = b.s = 0;
    ev.potted.push({ n: b.n, p: i });
    if (ev.sounds) ev.sounds.push(["pocket", 1]);
  }

  function walls(b, ev) {
    if (b.x > 45 && b.x < W - 45 && b.y > 45 && b.y < H - 45) return;
    for (let i = 0; i < 6; i++) {
      const p = POCKETS[i];
      const dx = b.x - p.x, dy = b.y - p.y;
      if (dx * dx + dy * dy < p.r * p.r) return pot(b, i, ev);
    }
    if (b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) {
      let best = 0, bd = 1e18;
      for (let i = 0; i < 6; i++) {
        const dx = b.x - POCKETS[i].x, dy = b.y - POCKETS[i].y;
        if (dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = i; }
      }
      return pot(b, best, ev);
    }
    for (let i = 0; i < WALLS.length; i++) {
      const w = WALLS[i];
      const ex = w[2] - w[0], ey = w[3] - w[1];
      let t = ((b.x - w[0]) * ex + (b.y - w[1]) * ey) / (ex * ex + ey * ey);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = b.x - w[0] - ex * t, dy = b.y - w[1] - ey * t;
      const d2 = dx * dx + dy * dy;
      if (d2 >= R * R || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      b.x += nx * (R - d);
      b.y += ny * (R - d);
      const vn = b.vx * nx + b.vy * ny;
      if (vn >= 0) continue;
      let tx = b.vx - vn * nx, ty = b.vy - vn * ny;
      const grip = Math.min(1, -vn / 600);
      tx = tx * 0.88 + ny * b.s * 0.42 * grip;
      ty = ty * 0.88 - nx * b.s * 0.42 * grip;
      b.vx = tx - nx * vn * 0.76;
      b.vy = ty - ny * vn * 0.76;
      const qn = b.qx * nx + b.qy * ny;
      b.qx = (b.qx - qn * nx) * 0.85 - qn * nx * 0.3;
      b.qy = (b.qy - qn * ny) * 0.85 - qn * ny * 0.3;
      b.s *= 0.6;
      ev.cushions++;
      if (ev.first !== null) ev.railAfter = true;
      if (ev.sounds && vn < -80) ev.sounds.push(["rail", Math.min(1, -vn / 3000)]);
    }
  }

  function step(balls, dt, ev) {
    const n = balls.length;
    for (let i = 0; i < n; i++) {
      const b = balls[i];
      if (!isMoving(b)) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      cloth(b, dt);
    }
    for (let i = 0; i < n; i++) {
      const a = balls[i];
      if (!a.on) continue;
      for (let j = i + 1; j < n; j++) {
        const b = balls[j];
        if (!b.on) continue;
        const dx = b.x - a.x;
        if (dx > D || dx < -D) continue;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= D * D || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        const push = (D - d) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel <= 0) continue;
        const imp = rel * 0.975;
        a.vx -= imp * nx;
        a.vy -= imp * ny;
        b.vx += imp * nx;
        b.vy += imp * ny;
        if (ev.first === null && (a.n === 0 || b.n === 0)) ev.first = a.n === 0 ? b.n : a.n;
        if (ev.sounds && rel > 30) ev.sounds.push(["ball", Math.min(1, rel / 3000)]);
      }
    }
    for (let i = 0; i < n; i++) {
      const b = balls[i];
      if (b.on && (b.vx !== 0 || b.vy !== 0)) walls(b, ev);
    }
  }

  function run(balls, ev) {
    let t = 0;
    while (t < 40 && moving(balls)) {
      const dt = stepSize(balls);
      step(balls, dt, ev);
      t += dt;
    }
    halt(balls);
    return ev;
  }

  function halt(balls) {
    for (const b of balls) b.vx = b.vy = b.qx = b.qy = b.s = 0;
  }

  const api = { W, H, R, D, POCKETS, WALLS, clone, newEvents, strike, moving, stepSize, step, run, halt };
  if (typeof module !== "undefined") module.exports = api;
  else root.Physics = api;
})(typeof self !== "undefined" ? self : this);
