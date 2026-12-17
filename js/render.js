(function () {
  const { W, H, R, D, POCKETS } = Physics;
  const M = 125;
  const COLORS = [[244, 240, 228], [246, 190, 0], [20, 80, 190], [208, 36, 40], [92, 44, 140], [240, 112, 16], [14, 122, 66], [128, 26, 38], [18, 18, 20]];
  const color = n => COLORS[n === 0 ? 0 : n === 8 ? 8 : n < 8 ? n : n - 8];
  const faces = [];

  function face(n) {
    if (faces[n]) return faces[n];
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "#f4f0e4";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#111";
    g.font = "bold " + (n > 9 ? 34 : 42) + "px -apple-system, Helvetica, Arial";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(n), 32, 34);
    if (n === 6 || n === 9) g.fillRect(22, 54, 20, 4);
    return (faces[n] = g.getImageData(0, 0, 64, 64).data);
  }

  const luts = new Map();
  function lut(size) {
    if (luts.has(size)) return luts.get(size);
    const r = size / 2, px = [];
    const l = [-0.45, -0.55, 0.7];
    const ll = Math.hypot(...l);
    const lx = l[0] / ll, ly = l[1] / ll, lz = l[2] / ll;
    const hl = Math.hypot(lx, ly, lz + 1);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let nx = (x + 0.5 - r) / r, ny = (y + 0.5 - r) / r;
        const d = Math.hypot(nx, ny);
        const alpha = Math.min(1, Math.max(0, (1 - d) * r + 0.5));
        if (alpha === 0) continue;
        if (d > 0.999) {
          nx *= 0.999 / d;
          ny *= 0.999 / d;
        }
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const diff = Math.max(0, nx * lx + ny * ly + nz * lz);
        const h = Math.max(0, (nx * lx + ny * ly + nz * (lz + 1)) / hl);
        px.push({ i: (y * size + x) * 4, nx, ny, nz, shade: 0.34 + 0.72 * diff, spec: Math.pow(h, 60) * 210 + Math.pow(1 - nz, 3) * 30, a: alpha * 255 });
      }
    }
    luts.set(size, px);
    return px;
  }

  function orientation(n) {
    const rnd = Rules.rng(n * 977 + 13);
    const o = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    roll(o, rnd() - 0.5, rnd() - 0.5, 0.7);
    spin(o, rnd() * 6);
    return o;
  }

  function roll(o, ux, uy, angle) {
    const len = Math.hypot(ux, uy);
    if (!len || !angle) return;
    ux /= len;
    uy /= len;
    const c = Math.cos(angle), s = Math.sin(angle);
    for (let i = 0; i < 9; i += 3) {
      const av = o[i] * ux + o[i + 1] * uy, az = o[i + 2];
      const nv = av * c + az * s, nz = az * c - av * s;
      o[i] += (nv - av) * ux;
      o[i + 1] += (nv - av) * uy;
      o[i + 2] = nz;
    }
  }

  function spin(o, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    for (let i = 0; i < 9; i += 3) {
      const x = o[i], y = o[i + 1];
      o[i] = x * c - y * s;
      o[i + 1] = x * s + y * c;
    }
  }

  function paint(canvas, n, o, size, portrait) {
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const g = canvas.getContext("2d");
    const img = g.createImageData(size, size);
    const data = img.data, base = color(n), tex = n ? face(n) : null, stripe = n > 8;
    for (const p of lut(size)) {
      const wx = portrait ? p.ny : p.nx, wy = portrait ? -p.nx : p.ny, wz = p.nz;
      const bx = o[0] * wx + o[1] * wy + o[2] * wz;
      const by = o[3] * wx + o[4] * wy + o[5] * wz;
      const bz = o[6] * wx + o[7] * wy + o[8] * wz;
      let r = base[0], gg = base[1], b = base[2];
      if (!n) {
        if (Math.abs(bx) > 0.975 || Math.abs(by) > 0.975 || Math.abs(bz) > 0.975) {
          r = 200;
          gg = 30;
          b = 40;
        }
      } else {
        if (stripe && Math.abs(by) > 0.56) {
          r = 244;
          gg = 240;
          b = 228;
        }
        if (bz > 0.855 || bz < -0.855) {
          const u = ((bz > 0 ? bx : -bx) / 1.04 + 0.5) * 63;
          const v = (by / 1.04 + 0.5) * 63;
          const t = ((v + 0.5) | 0) * 256 + ((u + 0.5) | 0) * 4;
          r = tex[t];
          gg = tex[t + 1];
          b = tex[t + 2];
        }
      }
      data[p.i] = r * p.shade + p.spec;
      data[p.i + 1] = gg * p.shade + p.spec;
      data[p.i + 2] = b * p.shade + p.spec;
      data[p.i + 3] = p.a;
    }
    g.putImageData(img, 0, 0);
  }

  class Table {
    constructor(canvas) {
      this.canvas = canvas;
      this.g = canvas.getContext("2d");
      this.back = document.createElement("canvas");
      this.sprites = [];
      this.k = 1;
      this.reset();
    }

    reset() {
      this.sprites = [];
      for (let n = 0; n < 16; n++) this.sprites.push({ o: orientation(n), c: document.createElement("canvas"), dirty: true });
      this.falling = [];
    }

    resize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      const cw = Math.max(100, rect.width), ch = Math.max(100, rect.height);
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.round(cw * this.dpr);
      this.canvas.height = Math.round(ch * this.dpr);
      this.canvas.style.width = cw + "px";
      this.canvas.style.height = ch + "px";
      this.portrait = ch > cw * 1.05;
      const tw = W + 2 * M, th = H + 2 * M;
      this.k = this.portrait ? Math.min(cw / th, ch / tw) : Math.min(cw / tw, ch / th);
      this.ox = (cw - (this.portrait ? th : tw) * this.k) / 2 + M * this.k;
      this.oy = (ch - (this.portrait ? tw : th) * this.k) / 2 + M * this.k;
      for (const s of this.sprites) s.dirty = true;
      this.drawBack();
    }

    transform(g) {
      const k = this.k * this.dpr, ox = this.ox * this.dpr, oy = this.oy * this.dpr;
      if (this.portrait) g.setTransform(0, k, -k, 0, ox + H * k, oy);
      else g.setTransform(k, 0, 0, k, ox, oy);
    }

    toWorld(cx, cy) {
      const rect = this.canvas.getBoundingClientRect();
      const x = cx - rect.left - this.ox, y = cy - rect.top - this.oy;
      return this.portrait ? { x: y / this.k, y: H - x / this.k } : { x: x / this.k, y: y / this.k };
    }

    drawBack() {
      const b = this.back;
      b.width = this.canvas.width;
      b.height = this.canvas.height;
      const g = b.getContext("2d");
      this.transform(g);
      const box = (x, y, w, h, r) => {
        g.beginPath();
        g.moveTo(x + r, y);
        g.arcTo(x + w, y, x + w, y + h, r);
        g.arcTo(x + w, y + h, x, y + h, r);
        g.arcTo(x, y + h, x, y, r);
        g.arcTo(x, y, x + w, y, r);
        g.closePath();
      };
      const frame = g.createLinearGradient(0, -M, 0, H + M);
      frame.addColorStop(0, "#3a3a3e");
      frame.addColorStop(0.5, "#242427");
      frame.addColorStop(1, "#19191b");
      g.fillStyle = frame;
      box(-M, -M, W + 2 * M, H + 2 * M, 110);
      g.fill();
      g.strokeStyle = "#5a5a60";
      g.lineWidth = 4;
      g.stroke();
      g.fillStyle = "#0d4f8b";
      box(-52, -52, W + 104, H + 104, 50);
      g.fill();
      const felt = g.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, W * 0.65);
      felt.addColorStop(0, "#1a86cf");
      felt.addColorStop(1, "#0e5f9e");
      g.fillStyle = felt;
      g.fillRect(0, 0, W, H);
      for (const p of POCKETS) {
        g.fillStyle = "#8b8d93";
        g.beginPath();
        g.arc(p.x, p.y, p.r + 22, 0, 7);
        g.fill();
        g.fillStyle = "#050506";
        g.beginPath();
        g.arc(p.x, p.y, p.r + 12, 0, 7);
        g.fill();
      }
      g.fillStyle = "#1372b8";
      g.strokeStyle = "#57ade3";
      g.lineWidth = 3;
      const cushion = pts => {
        g.beginPath();
        pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
        g.closePath();
        g.fill();
        g.beginPath();
        g.moveTo(pts[1][0], pts[1][1]);
        g.lineTo(pts[2][0], pts[2][1]);
        g.stroke();
      };
      for (const [y, o] of [[0, -1], [H, 1]]) {
        cushion([[44, y + o * 40], [84, y], [W / 2 - 66, y], [W / 2 - 53, y + o * 40]]);
        cushion([[W / 2 + 53, y + o * 40], [W / 2 + 66, y], [W - 84, y], [W - 44, y + o * 40]]);
      }
      for (const [x, o] of [[0, -1], [W, 1]]) cushion([[x + o * 40, 44], [x, 84], [x, H - 84], [x + o * 40, H - 44]]);
      g.fillStyle = "#c9cbd1";
      for (let i = 1; i < 8; i++) {
        if (i === 4) continue;
        for (const y of [-88, H + 88]) {
          g.beginPath();
          g.arc((W * i) / 8, y, 9, 0, 7);
          g.fill();
        }
      }
      for (let i = 1; i < 4; i++) {
        for (const x of [-88, W + 88]) {
          g.beginPath();
          g.arc(x, (H * i) / 4, 9, 0, 7);
          g.fill();
        }
      }
      g.strokeStyle = "rgba(255,255,255,.22)";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(W * 0.25, 0);
      g.lineTo(W * 0.25, H);
      g.stroke();
      g.fillStyle = "rgba(255,255,255,.3)";
      g.beginPath();
      g.arc(W * 0.72, H / 2, 8, 0, 7);
      g.fill();
    }

    advance(balls, dt) {
      for (const b of balls) {
        if (!b.on) continue;
        const v = Math.hypot(b.qx, b.qy);
        if (v < 1 && !b.s) continue;
        const s = this.sprites[b.n];
        roll(s.o, b.qx, b.qy, (v * dt) / R);
        if (b.s) spin(s.o, (-b.s * dt) / R);
        s.dirty = true;
      }
    }

    drop(n, pocket, x, y) {
      this.falling.push({ n, p: POCKETS[pocket], x, y, t: 0 });
    }

    sprite(n, x, y, scale) {
      const s = this.sprites[n];
      const size = Math.max(8, Math.ceil(D * this.k * this.dpr) + 1);
      if (s.dirty || s.c.width !== size) {
        paint(s.c, n, s.o, size, this.portrait);
        s.dirty = false;
      }
      const g = this.g, w = D * scale;
      g.save();
      g.translate(x, y);
      if (this.portrait) g.rotate(-Math.PI / 2);
      g.drawImage(s.c, -w / 2, -w / 2, w, w);
      g.restore();
    }

    guide(balls, aim) {
      const g = this.g, c = balls[0];
      const { dx, dy } = aim;
      let best = 1e9, hit = null;
      for (const b of balls) {
        if (!b.on || !b.n) continue;
        const rx = b.x - c.x, ry = b.y - c.y;
        const along = rx * dx + ry * dy;
        const off = rx * rx + ry * ry - along * along;
        if (along <= 0 || off > D * D) continue;
        const t = along - Math.sqrt(D * D - off);
        if (t < best) {
          best = t;
          hit = b;
        }
      }
      const tx = dx > 0 ? (W - R - c.x) / dx : dx < 0 ? (R - c.x) / dx : 1e9;
      const ty = dy > 0 ? (H - R - c.y) / dy : dy < 0 ? (R - c.y) / dy : 1e9;
      const wallT = Math.max(0, Math.min(tx, ty));
      if (wallT < best) {
        best = wallT;
        hit = null;
      }
      const gx = c.x + dx * best, gy = c.y + dy * best;
      const bad = hit && aim.legal && !aim.legal.includes(hit.n);
      g.lineWidth = 2 / this.k;
      g.strokeStyle = bad ? "#ff6b60" : "rgba(255,255,255,.9)";
      const seg = (x1, y1, x2, y2) => {
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
      };
      if (best > R) seg(c.x + dx * R, c.y + dy * R, gx - dx * R, gy - dy * R);
      g.beginPath();
      g.arc(gx, gy, R, 0, 7);
      g.stroke();
      if (bad) {
        seg(gx - 16, gy - 16, gx + 16, gy + 16);
        seg(gx + 16, gy - 16, gx - 16, gy + 16);
        return;
      }
      if (hit) {
        let nx = hit.x - gx, ny = hit.y - gy;
        const d = Math.hypot(nx, ny) || 1;
        nx /= d;
        ny /= d;
        const cos = nx * dx + ny * dy;
        seg(hit.x + nx * R, hit.y + ny * R, hit.x + nx * (R + 320 * cos), hit.y + ny * (R + 320 * cos));
        const px = dx - nx * cos, py = dy - ny * cos;
        seg(gx + px * R, gy + py * R, gx + px * 220, gy + py * 220);
      }
    }

    stick(c, aim) {
      const g = this.g;
      g.save();
      g.translate(c.x, c.y);
      g.rotate(Math.atan2(aim.dy, aim.dx));
      const start = -(R + 14 + aim.power * 260);
      const part = (from, to, w1, w2, fill) => {
        g.fillStyle = fill;
        g.beginPath();
        g.moveTo(start - from, -w1);
        g.lineTo(start - to, -w2);
        g.lineTo(start - to, w2);
        g.lineTo(start - from, w1);
        g.fill();
      };
      g.shadowColor = "rgba(0,0,0,.35)";
      g.shadowOffsetY = 6;
      part(0, 14, 7, 7, "#2a6fb0");
      part(14, 45, 7, 7.5, "#f2f0ea");
      part(45, 850, 7.5, 13, "#d9b681");
      part(850, 1300, 13, 16, "#1c1c1f");
      part(1040, 1060, 15, 15.5, "#c9cbd1");
      g.restore();
    }

    draw(balls, view) {
      const g = this.g;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      g.drawImage(this.back, 0, 0);
      this.transform(g);
      const sx = this.portrait ? 9 : 7, sy = this.portrait ? -7 : 9;
      g.fillStyle = "rgba(0,0,0,.28)";
      for (const b of balls) {
        if (!b.on) continue;
        g.beginPath();
        g.arc(b.x + sx, b.y + sy, R * 0.98, 0, 7);
        g.fill();
      }
      this.falling = this.falling.filter(f => f.t < 1);
      for (const f of this.falling) {
        f.t += view.dt * 3.5;
        const t = Math.min(1, f.t);
        g.globalAlpha = 1 - t * 0.9;
        this.sprite(f.n, f.x + (f.p.x - f.x) * t, f.y + (f.p.y - f.y) * t, 1 - t * 0.35);
        g.globalAlpha = 1;
      }
      for (const b of balls) if (b.on) this.sprite(b.n, b.x, b.y, 1);
      if (view.hand && balls[0].on) {
        g.strokeStyle = "rgba(255,255,255,.85)";
        g.lineWidth = 2 / this.k;
        g.setLineDash([14, 10]);
        g.beginPath();
        g.arc(balls[0].x, balls[0].y, R * 2.1, 0, 7);
        g.stroke();
        g.setLineDash([]);
      }
      if (view.aim && balls[0].on) {
        this.guide(balls, view.aim);
        this.stick(balls[0], view.aim);
      }
    }
  }

  window.Render = { Table, paint, orientation, roll, spin, color };
})();
