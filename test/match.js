const P = require("../js/physics.js"), Rules = require("../js/rules.js"), AI = require("../js/ai.js");

function play(levels, seed, breaker) {
  let game = Rules.newGame(seed, breaker);
  const stat = [{ shots: 0, keep: 0, foul: 0 }, { shots: 0, keep: 0, foul: 0 }];
  let slowest = 0;
  for (let i = 0; i < 300; i++) {
    const team = game.turn, t = Date.now();
    const shot = AI.choose(game, levels[team], seed * 1000 + i);
    slowest = Math.max(slowest, Date.now() - t);
    if (shot.cue) {
      if (!game.inHand) throw new Error("cue moved without ball in hand");
      if (!Rules.placeCue(game, shot.cue.x, shot.cue.y)) throw new Error("illegal cue spot " + JSON.stringify(shot.cue));
    }
    P.strike(game.balls[0], shot);
    const ev = P.newEvents();
    P.run(game.balls, ev);
    for (const b of game.balls) if (!Number.isFinite(b.x + b.y)) throw new Error("NaN");
    const r = Rules.resolve(game, ev);
    stat[team].shots++;
    if (r.keep || r.win === team) stat[team].keep++;
    if (r.foul) stat[team].foul++;
    if (r.rerack) game = Rules.newGame(seed + 7919 + i, team);
    if (r.win !== null) return { winner: r.win, stat, slowest, shots: i + 1 };
  }
  return { winner: -1, stat, slowest, shots: 300 };
}

const [a = "insane", b = "easy", count = "2"] = process.argv.slice(2);
const wins = [0, 0, 0];
for (let g = 0; g < +count; g++) {
  const r = play([a, b], 100 + g, g % 2);
  wins[r.winner < 0 ? 2 : r.winner]++;
  console.log("game", g, "winner", r.winner, "shots", r.shots, "slowest", r.slowest + "ms", JSON.stringify(r.stat));
}
console.log(a, wins[0], b, wins[1], "unfinished", wins[2]);
