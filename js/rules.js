(function (root) {
  const P = typeof module !== "undefined" ? require("./physics.js") : root.Physics;
  const { W, H, R, D } = P;

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function ball(n, x, y) {
    return { n, x, y, vx: 0, vy: 0, qx: 0, qy: 0, s: 0, on: true };
  }

  function shuffle(a, rnd) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function rack(seed) {
    const rnd = rng(seed);
    const solids = shuffle([1, 2, 3, 4, 5, 6, 7], rnd);
    const stripes = shuffle([9, 10, 11, 12, 13, 14, 15], rnd);
    const a = solids.pop(), b = stripes.pop();
    const rest = shuffle(solids.concat(stripes), rnd);
    const corners = rnd() < 0.5 ? [a, b] : [b, a];
    const balls = [ball(0, W * 0.25, H / 2)];
    let k = 0;
    for (let row = 0; row < 5; row++) {
      for (let i = 0; i <= row; i++) {
        let n;
        if (row === 2 && i === 1) n = 8;
        else if (row === 4 && i === 0) n = corners[0];
        else if (row === 4 && i === 4) n = corners[1];
        else n = rest[k++];
        balls.push(ball(n, W * 0.72 + row * (D * 0.8661 + 0.3) + (rnd() - 0.5) * 0.2, H / 2 + (i - row / 2) * (D + 0.3) + (rnd() - 0.5) * 0.2));
      }
    }
    balls.sort((p, q) => p.n - q.n);
    return balls;
  }

  function newGame(seed, breaker) {
    return {
      balls: rack(seed), seed, turn: breaker, groups: [null, null], isBreak: true,
      inHand: "kitchen", member: 0, winner: null, shots: 0, message: ""
    };
  }

  function group(n) { return n === 0 || n === 8 ? null : n < 8 ? "solid" : "stripe"; }

  function remaining(balls, g) {
    return balls.filter(b => b.on && group(b.n) === g).map(b => b.n);
  }

  function targets(game, team) {
    const g = game.groups[team];
    if (!g) {
      const open = game.balls.filter(b => b.on && group(b.n)).map(b => b.n);
      return open.length ? open : [8];
    }
    const own = remaining(game.balls, g);
    return own.length ? own : [8];
  }

  function freeSpot(balls, x, y) {
    return x >= R && x <= W - R && y >= R && y <= H - R &&
      balls.every(b => !b.on || b.n === 0 || (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) > D * D + 1);
  }

  function placeCue(game, x, y) {
    const max = game.inHand === "kitchen" ? W * 0.25 : W - R;
    x = Math.max(R, Math.min(max, x));
    y = Math.max(R, Math.min(H - R, y));
    if (!freeSpot(game.balls, x, y)) return false;
    const c = game.balls[0];
    c.x = x;
    c.y = y;
    c.on = true;
    return true;
  }

  function respotCue(game) {
    const c = game.balls[0];
    c.on = true;
    for (let dx = 0; dx < W * 0.75; dx += D) {
      for (let dy = 0; dy < H / 2; dy += D / 2) {
        for (const y of [H / 2 + dy, H / 2 - dy]) {
          if (freeSpot(game.balls, W * 0.25 - Math.min(dx, W * 0.2) + Math.max(0, dx - W * 0.2), y)) {
            c.x = W * 0.25 - Math.min(dx, W * 0.2) + Math.max(0, dx - W * 0.2);
            c.y = y;
            return;
          }
        }
      }
    }
  }

  function resolve(game, ev) {
    const team = game.turn, other = 1 - team;
    const potted = ev.potted.map(p => p.n);
    const g = game.groups[team];
    const before = g ? remaining(game.balls, g).length + potted.filter(n => group(n) === g).length : null;
    const out = { foul: null, keep: false, win: null, rerack: false, assigned: null };

    if (potted.includes(0)) out.foul = "scratch";
    else if (ev.first === null) out.foul = "miss";
    else if (!game.isBreak) {
      if (!g && ev.first === 8 && game.balls.some(b => group(b.n) && (b.on || potted.includes(b.n)))) out.foul = "eight-first";
      else if (g && before > 0 && group(ev.first) !== g) out.foul = "wrong-ball";
      else if (g && before === 0 && ev.first !== 8) out.foul = "wrong-ball";
      else if (!potted.length && !ev.railAfter) out.foul = "no-rail";
    }

    game.shots++;
    if (potted.includes(8)) {
      if (game.isBreak) {
        out.rerack = true;
        return out;
      }
      const legal = !out.foul && g && before === 0;
      out.win = legal ? team : other;
      game.winner = out.win;
      return out;
    }

    const mine = potted.filter(n => group(n));
    if (!out.foul && !game.isBreak && !g && mine.length) {
      const first = group(mine[0]);
      game.groups[team] = first;
      game.groups[other] = first === "solid" ? "stripe" : "solid";
      out.assigned = first;
    }
    if (!out.foul) {
      if (game.isBreak) out.keep = mine.length > 0;
      else out.keep = mine.some(n => group(n) === game.groups[team]);
    }
    game.isBreak = false;
    game.inHand = false;
    if (potted.includes(0)) respotCue(game);
    if (!out.keep) {
      if (team === 0) game.member ^= 1;
      game.turn = other;
      if (out.foul) game.inHand = "any";
    }
    return out;
  }

  const api = { rng, newGame, rack, group, remaining, targets, freeSpot, placeCue, resolve };
  if (typeof module !== "undefined") module.exports = api;
  else root.Rules = api;
})(typeof self !== "undefined" ? self : this);
