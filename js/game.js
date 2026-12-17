(function () {
  const { W, H, R, D } = Physics;
  const $ = s => document.querySelector(s);
  const LEVEL_NAMES = { easy: "Легкий", medium: "Середній", hard: "Важкий", insane: "Дуже важкий" };
  const GROUP_NAMES = { solid: "Суцільні", stripe: "Смугасті" };
  const FOULS = { scratch: "Биток у лузі", miss: "Жодну кулю не зачеплено", "eight-first": "Першою зачеплено восьмірку", "wrong-ball": "Зачеплено чужу кулю", "no-rail": "Жодна куля не торкнулася борту" };

  const table = new Render.Table($("#table"));
  let game = null, config = null, phase = "menu";
  let aim = { dx: 1, dy: 0, power: 0 }, spinPoint = { x: 0, y: 0 };
  let events = null, simTime = 0, last = 0, botAnim = null, ticket = 0, worker = null;
  let role = "local", friendHere = false, incoming = [], pendingSync = null, toastTimer = 0, aimSent = 0, score = [0, 0];
  let botTimer = 0;

  const menu = { mode: "local", level: "medium", first: "us" };

  function remember() {
    localStorage.setItem("cuevia-menu", JSON.stringify({ ...menu, me: $("#name1").value, friend: $("#name2").value }));
  }

  function restore() {
    try {
      const s = JSON.parse(localStorage.getItem("cuevia-menu")) || {};
      if (s.mode) menu.mode = s.mode;
      if (LEVEL_NAMES[s.level]) menu.level = s.level;
      if (s.first) menu.first = s.first;
      $("#name1").value = s.me || "";
      $("#name2").value = s.friend || "";
    } catch (e) {}
  }

  function record() {
    try {
      return JSON.parse(localStorage.getItem("cuevia-record")) || {};
    } catch (e) {
      return {};
    }
  }

  function paintMenu() {
    for (const seg of document.querySelectorAll("[data-seg]")) {
      for (const b of seg.children) b.classList.toggle("on", b.dataset.v === menu[seg.dataset.seg]);
    }
    $("#friendField").hidden = menu.mode !== "local";
    $("#start").textContent = menu.mode === "online" ? "Створити кімнату" : "Грати";
    const r = record()[menu.level];
    $("#record").textContent = r ? "Ваш рахунок на цьому рівні: " + r[0] + " : " + r[1] : "";
    $("#levelNote").textContent = {
      easy: "Уміє забивати, але часом мажить.",
      medium: "Впевнено забиває і думає про наступний удар.",
      hard: "Серії, відіграші, удари від борту. Помилок майже немає.",
      insane: "Не мажить. Дасте помилитися лише раз, і партія його."
    }[menu.level];
  }

  function screen(name) {
    $("#menu").hidden = name !== "menu";
    $("#play").hidden = name !== "play";
    if (name === "play") table.resize();
  }

  function toast(text, ms) {
    const t = $("#toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), ms || 2200);
  }

  function seed() {
    return (Math.random() * 4294967295) >>> 0;
  }

  function actorIndex() {
    return config.names.length > 1 ? game.member : 0;
  }

  function myTurn() {
    if (!game || game.turn !== 0 || game.winner !== null) return false;
    if (role === "local") return true;
    if (role === "host") return actorIndex() === 0 || !friendHere;
    return actorIndex() === 1;
  }

  function canAct() {
    return phase === "aim" && myTurn();
  }

  function setup(newGame) {
    game = newGame;
    events = null;
    botAnim = null;
    pendingSync = null;
    ticket++;
    clearTimeout(botTimer);
    stopWorker();
    table.reset();
    $("#end").hidden = true;
    screen("play");
    nextTurn();
  }

  function startMatch() {
    const breaker = config.first === "bot" ? 1 : 0;
    incoming = [];
    setup(Rules.newGame(seed(), breaker));
    if (role === "host") sendState();
  }

  function sendState() {
    Net.send({ t: "state", game, config, score });
  }

  function defaultAim() {
    const c = game.balls[0];
    let target = null, best = 1e9;
    for (const n of Rules.targets(game, game.turn)) {
      const b = game.balls[n];
      if (!b.on) continue;
      const d = Math.hypot(b.x - c.x, b.y - c.y);
      if (d < best) {
        best = d;
        target = b;
      }
    }
    if (game.isBreak) target = { x: W * 0.72, y: H / 2 };
    if (!target) return;
    const d = Math.hypot(target.x - c.x, target.y - c.y) || 1;
    aim = { dx: (target.x - c.x) / d, dy: (target.y - c.y) / d, power: 0 };
  }

  function nextTurn() {
    hud();
    if (game.winner !== null) return finish();
    phase = "aim";
    spinPoint = { x: 0, y: 0 };
    paintSpin();
    setPower(0);
    defaultAim();
    controls();
    if (game.turn === 1 && role !== "guest") botTurn();
    drain();
  }

  function controls() {
    $("#controls").classList.toggle("off", !canAct());
    if (!canAct()) $("#spinPanel").hidden = true;
  }

  function hud() {
    const us = config.names;
    $("#usName").textContent = us.join(" і ");
    $("#botName").textContent = "Бот";
    $("#score").textContent = score[0] + " : " + score[1];
    for (const team of [0, 1]) {
      const g = game.groups[team];
      const el = team ? $("#botBalls") : $("#usBalls");
      let ids = g ? Rules.remaining(game.balls, g) : [];
      if (g && !ids.length) ids = [8];
      $(team ? "#botGroup" : "#usGroup").textContent = (team ? LEVEL_NAMES[config.level] + " · " : "") + (g ? GROUP_NAMES[g] : "Стіл відкритий");
      el.replaceChildren(...ids.map(n => {
        const s = document.createElement("i");
        const c = "rgb(" + Render.color(n).join(",") + ")";
        s.textContent = n;
        s.style.background = n > 8 ? "linear-gradient(#eee 24%," + c + " 24% 76%,#eee 76%)" : c;
        return s;
      }));
    }
    $("#usCard").classList.toggle("active", game.winner === null && game.turn === 0);
    $("#botCard").classList.toggle("active", game.winner === null && game.turn === 1);
    status();
  }

  function status() {
    if (!game) return;
    let text;
    if (game.winner !== null) text = game.winner === 0 ? "Ви виграли" : "Партію виграв бот";
    else if (game.turn === 1) text = "Бот думає…";
    else {
      const name = config.names[actorIndex()];
      text = myTurn() ? "Хід: " + name : "Б’є " + name;
      if (game.inHand && myTurn()) text += game.inHand === "kitchen" ? " · поставте биток за лінією" : " · перетягніть биток куди завгодно";
    }
    $("#status").textContent = text;
  }

  function stopWorker() {
    if (worker) worker.terminate();
    worker = null;
  }

  function think(done) {
    const id = ++ticket;
    const plain = JSON.parse(JSON.stringify(game));
    const fallback = () => setTimeout(() => id === ticket && done(AI.choose(plain, config.level)), 60);
    try {
      if (!worker) worker = new Worker("js/worker.js");
      worker.onmessage = e => e.data.id === id && id === ticket && done(e.data.shot);
      worker.onerror = () => {
        stopWorker();
        if (id === ticket) fallback();
      };
      worker.postMessage({ id, game: plain, level: config.level });
    } catch (e) {
      fallback();
    }
  }

  function botTurn() {
    phase = "bot";
    controls();
    const started = performance.now();
    think(shot => {
      botTimer = setTimeout(() => {
        if (shot.cue) Rules.placeCue(game, shot.cue.x, shot.cue.y);
        const from = Math.atan2(aim.dy, aim.dx);
        let delta = Math.atan2(shot.dy, shot.dx) - from;
        delta = Math.atan2(Math.sin(delta), Math.cos(delta));
        botAnim = { shot, from, delta, t: 0 };
      }, Math.max(0, 600 - (performance.now() - started)));
    });
  }

  function fire(shot) {
    if (shot.cue) Rules.placeCue(game, shot.cue.x, shot.cue.y);
    Physics.strike(game.balls[0], shot);
    events = Physics.newEvents();
    events.sounds = [];
    simTime = 0;
    botAnim = null;
    phase = "roll";
    Sound.play("cue", 0.3 + shot.power * 0.7);
    $("#spinPanel").hidden = true;
    controls();
  }

  function playerShot(power) {
    if (!canAct()) return;
    const c = game.balls[0];
    const shot = { dx: aim.dx, dy: aim.dy, power, sx: spinPoint.x, sy: -spinPoint.y };
    if (game.inHand) shot.cue = { x: c.x, y: c.y };
    if (role !== "local") Net.send({ t: "shot", n: game.shots, shot });
    fire(shot);
  }

  function settle() {
    Physics.halt(game.balls);
    const team = game.turn;
    const r = Rules.resolve(game, events);
    events = null;
    let msg = "";
    if (r.rerack) {
      const shots = game.shots;
      game = Rules.newGame((game.seed + 7919) >>> 0, team);
      game.shots = shots;
      table.reset();
      msg = "Восьмірка з розбою — розставляємо заново";
    } else if (r.foul && r.win === null) msg = "Фол: " + FOULS[r.foul].toLowerCase() + ". Биток у руці суперника";
    else if (r.assigned) msg = (team ? "Бот грає: " : "Ви граєте: ") + GROUP_NAMES[r.assigned].toLowerCase();
    if (msg) toast(msg, 2800);
    if (r.win !== null) {
      score[r.win]++;
      game.reason = winReason(team, r);
      const all = record();
      all[config.level] = all[config.level] || [0, 0];
      all[config.level][r.win]++;
      localStorage.setItem("cuevia-record", JSON.stringify(all));
    }
    if (role === "host") sendState.sync();
    if (role === "guest" && pendingSync && pendingSync.game.shots >= game.shots) {
      game = pendingSync.game;
      score = pendingSync.score;
      pendingSync = null;
    }
    nextTurn();
  }
  sendState.sync = () => Net.send({ t: "sync", game, score });

  function winReason(shooter, r) {
    if (r.win === shooter) return "Восьмірку забито чисто.";
    return (shooter ? "Бот забив" : "Ваша команда забила") + (r.foul ? " восьмірку з фолом." : " восьмірку зарано.");
  }

  function finish() {
    phase = "end";
    controls();
    const won = game.winner === 0;
    $("#endTitle").textContent = won ? "Перемога." : "Бот переміг.";
    $("#endText").textContent = (game.reason || "") + " Рахунок " + score[0] + " : " + score[1] + ".";
    $("#again").hidden = role === "guest";
    $("#waitHost").hidden = role !== "guest";
    $("#end").hidden = false;
    if (won) Sound.play("win", 1);
  }

  function frame(time) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (time - last) / 1000 || 0);
    last = time;
    if (phase === "menu") return drawHero(dt);
    if (!game) return;
    if (phase === "roll") {
      simTime += dt * 1.15;
      let done = 0;
      let moving = Physics.moving(game.balls);
      while (moving && done < simTime) {
        const h = Physics.stepSize(game.balls);
        const before = events.potted.length;
        const pos = game.balls.map(b => [b.x, b.y]);
        Physics.step(game.balls, h, events);
        table.advance(game.balls, h);
        for (let i = before; i < events.potted.length; i++) {
          const p = events.potted[i];
          table.drop(p.n, p.p, pos[p.n][0], pos[p.n][1]);
        }
        done += h;
        moving = Physics.moving(game.balls);
      }
      simTime -= done;
      for (const [type, vol] of events.sounds.splice(0)) Sound.play(type, vol);
      if (!moving) settle();
    }
    if (botAnim) {
      const a = botAnim;
      a.t += dt;
      const turn = Math.min(1, a.t / 0.7);
      const ease = turn * turn * (3 - 2 * turn);
      const angle = a.from + a.delta * ease;
      const pull = Math.max(0, Math.min(1, (a.t - 0.75) / 0.45));
      aim = { dx: Math.cos(angle), dy: Math.sin(angle), power: pull * a.shot.power };
      if (a.t > 1.35) {
        if (role === "host") Net.send({ t: "shot", n: game.shots, shot: a.shot });
        fire(a.shot);
      }
    }
    if (keys.charging && canAct()) setPower(Math.min(1, aim.power + dt * 0.8));
    const aiming = (phase === "aim" || (phase === "bot" && botAnim)) && game.winner === null;
    table.draw(game.balls, {
      dt,
      aim: aiming ? { dx: aim.dx, dy: aim.dy, power: aim.power, legal: Rules.targets(game, game.turn) } : null,
      hand: canAct() && !!game.inHand
    });
  }

  const hero = { c: $("#hero"), t: 0, clock: 0 };
  function drawHero(dt) {
    hero.t += dt;
    if (hero.t > 0.033) {
      hero.clock += hero.t;
      const o = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      Render.roll(o, Math.cos(hero.clock * 0.7), Math.sin(hero.clock * 0.7), 0.38);
      Render.paint(hero.c, 8, o, 280, false);
      hero.t = 0;
    }
  }

  function setPower(p) {
    aim.power = p;
    $("#powerFill").style.height = p * 100 + "%";
    $("#powerKnob").style.top = p * 100 + "%";
    $("#powerValue").textContent = Math.round(p * 100) + "%";
  }

  function paintSpin() {
    for (const dot of document.querySelectorAll(".dot")) {
      dot.style.left = 50 + spinPoint.x * 38 + "%";
      dot.style.top = 50 + spinPoint.y * 38 + "%";
    }
  }

  function turnAim(deg) {
    if (!canAct()) return;
    const a = Math.atan2(aim.dy, aim.dx) + (deg * Math.PI) / 180;
    aim.dx = Math.cos(a);
    aim.dy = Math.sin(a);
    shareAim();
  }

  function shareAim() {
    if (role === "local" || performance.now() - aimSent < 60) return;
    aimSent = performance.now();
    const c = game.balls[0];
    Net.send({ t: "aim", n: game.shots, dx: aim.dx, dy: aim.dy, power: aim.power, cue: game.inHand ? { x: c.x, y: c.y } : null });
  }

  function drag(el, down, move, up) {
    let id = null;
    el.addEventListener("pointerdown", e => {
      if (id !== null || (e.button && e.pointerType === "mouse")) return;
      if (down(e) === false) return;
      id = e.pointerId;
      el.setPointerCapture(id);
      e.preventDefault();
    });
    el.addEventListener("pointermove", e => e.pointerId === id && move(e));
    const end = e => {
      if (e.pointerId !== id) return;
      id = null;
      if (up) up(e.type === "pointercancel");
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  let grab = false;
  const aimAt = e => {
    if (!canAct()) return;
    const p = table.toWorld(e.clientX, e.clientY);
    const c = game.balls[0];
    if (grab) {
      const max = game.inHand === "kitchen" ? W * 0.25 : W - R;
      const x = Math.max(R, Math.min(max, p.x)), y = Math.max(R, Math.min(H - R, p.y));
      if (Rules.freeSpot(game.balls, x, y)) Rules.placeCue(game, x, y);
    } else {
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d < R) return;
      aim.dx = (p.x - c.x) / d;
      aim.dy = (p.y - c.y) / d;
    }
    shareAim();
  };
  drag($("#table"), e => {
    if (!canAct()) return false;
    $("#spinPanel").hidden = true;
    const p = table.toWorld(e.clientX, e.clientY);
    const c = game.balls[0];
    grab = !!game.inHand && Math.hypot(p.x - c.x, p.y - c.y) < Math.max(R * 2.5, 26 / table.k);
    aimAt(e);
  }, aimAt, () => {
    if (grab && canAct()) defaultAim();
    grab = false;
  });

  const powerAt = e => {
    const r = $("#powerTrack").getBoundingClientRect();
    setPower(Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)));
    shareAim();
  };
  drag($("#power"), e => {
    if (!canAct()) return false;
    powerAt(e);
  }, powerAt, cancelled => {
    const p = aim.power;
    setPower(0);
    if (!cancelled && p > 0.03) playerShot(p);
  });

  const spinAt = e => {
    const r = $("#spinBall").getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width - 0.5) / 0.38, y = ((e.clientY - r.top) / r.height - 0.5) / 0.38;
    const d = Math.hypot(x, y);
    if (d > 1) {
      x /= d;
      y /= d;
    }
    if (d < 0.14) x = y = 0;
    spinPoint = { x, y };
    paintSpin();
  };
  drag($("#spinBall"), spinAt, spinAt);
  $("#spinButton").onclick = () => canAct() && ($("#spinPanel").hidden = !$("#spinPanel").hidden);

  for (const [id, dir] of [["#left", -1], ["#right", 1]]) {
    let timer = 0, held = 0;
    drag($(id), () => {
      held = 0;
      turnAim(dir * 0.1);
      timer = setInterval(() => turnAim(dir * (++held > 15 ? 0.6 : held > 4 ? 0.1 : 0)), 60);
    }, () => {}, () => clearInterval(timer));
  }

  const keys = { charging: false };
  addEventListener("keydown", e => {
    if (phase === "menu" || e.target.tagName === "INPUT") return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      turnAim((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 2 : 0.15));
      e.preventDefault();
    }
    if (e.code === "Space") {
      e.preventDefault();
      if (!e.repeat && canAct()) keys.charging = true;
    }
    if (e.key === "Escape") {
      keys.charging = false;
      setPower(0);
    }
  });
  addEventListener("keyup", e => {
    if (e.code !== "Space" || !keys.charging) return;
    keys.charging = false;
    const p = aim.power;
    setPower(0);
    if (p > 0.03) playerShot(p);
  });
  $("#table").addEventListener("wheel", e => {
    e.preventDefault();
    turnAim(Math.sign(e.deltaY || e.deltaX) * (e.shiftKey ? 1 : 0.12));
  }, { passive: false });

  function drain() {
    while (incoming.length && phase !== "roll") {
      const m = incoming[0];
      if (!game || m.n > game.shots) return;
      incoming.shift();
      if (m.n < game.shots || game.winner !== null) continue;
      if (role === "host" && !(game.turn === 0 && actorIndex() === 1)) continue;
      botAnim = null;
      fire(m.shot);
    }
  }

  const finite = (...v) => v.every(Number.isFinite);
  const validShot = s => s && finite(s.dx, s.dy, s.power, s.sx, s.sy) && s.power >= 0 && s.power <= 1 && Math.abs(Math.hypot(s.dx, s.dy) - 1) < 1e-6 && Math.abs(s.sx) <= 1 && Math.abs(s.sy) <= 1 && (!s.cue || finite(s.cue.x, s.cue.y));

  function onMessage(m) {
    if (m.t === "shot") {
      if (!validShot(m.shot) || !Number.isInteger(m.n)) return;
      incoming.push(m);
      drain();
    } else if (m.t === "aim") {
      if (!game || phase !== "aim" || myTurn() || m.n !== game.shots || !finite(m.dx, m.dy, m.power)) return;
      aim = { dx: m.dx, dy: m.dy, power: m.power };
      if (m.cue && game.inHand && finite(m.cue.x, m.cue.y)) Rules.placeCue(game, m.cue.x, m.cue.y);
    } else if (role === "host" && m.t === "hello") {
      friendHere = true;
      config.names[1] = String(m.name || "").trim().slice(0, 14) || "Друг";
      $("#lobby").hidden = true;
      toast(config.names[1] + " у грі", 2600);
      if (!game) startMatch();
      else {
        hud();
        controls();
        if (phase !== "roll") sendState();
        else sendState.late = true;
      }
    } else if (role === "guest" && m.t === "state") {
      config = m.config;
      score = m.score;
      incoming = [];
      $("#lobby").hidden = true;
      setup(m.game);
    } else if (role === "guest" && m.t === "sync") {
      if (phase === "roll") pendingSync = m;
      else if (game && m.game.shots >= game.shots) {
        game = m.game;
        score = m.score;
        hud();
        controls();
        if (game.winner !== null && phase !== "end") finish();
        drain();
      }
    }
  }

  function netError(type) {
    if (type === "network" || type === "disconnected") return toast("Немає зв’язку із сервером кімнат. Перевірте інтернет", 4000);
    $("#lobbyText").textContent = type === "peer-unavailable" ? "Кімнату не знайдено. Попросіть друга надіслати нове посилання." : "Не вдалося з’єднатися (" + type + "). Спробуйте ще раз або грайте на одному пристрої.";
    $("#join").disabled = false;
  }

  function lobby(title, text) {
    $("#lobby").hidden = false;
    $("#lobbyTitle").textContent = title;
    $("#lobbyText").textContent = text;
    $("#linkRow").hidden = true;
    $("#joinRow").hidden = true;
  }

  function begin() {
    Sound.unlock();
    remember();
    const me = $("#name1").value.trim() || "Гравець";
    score = [0, 0];
    game = null;
    friendHere = false;
    if (menu.mode === "online") {
      if (!window.Peer || !window.RTCPeerConnection) return toast("Цей браузер не підтримує гру онлайн", 3500);
      role = "host";
      config = { level: menu.level, first: menu.first, names: [me, "Друг"] };
      lobby("Запросіть друга.", "Створюємо кімнату…");
      Net.host({
        ready: code => {
          const url = location.origin + location.pathname + "?room=" + code;
          $("#link").value = url;
          $("#linkRow").hidden = false;
          $("#lobbyText").textContent = "Надішліть посилання. Партія почнеться, щойно друг приєднається. Не закривайте цю вкладку.";
        },
        message: onMessage,
        close: () => {
          friendHere = false;
          toast("Друг відключився. Поки що ходите за двох", 4000);
          if (game) {
            hud();
            controls();
          }
        },
        error: netError
      });
    } else {
      role = "local";
      const friend = $("#name2").value.trim();
      const names = menu.mode === "solo" ? [me] : [me, friend || "Друг"];
      config = { level: menu.level, first: menu.first, names };
      startMatch();
    }
  }

  function joinRoom(code) {
    role = "guest";
    lobby("Вас запросили.", "Введіть ім’я і приєднуйтесь до партії проти бота.");
    $("#joinRow").hidden = false;
    $("#join").onclick = () => {
      Sound.unlock();
      if (!window.Peer || !window.RTCPeerConnection) return toast("Цей браузер не підтримує гру онлайн", 3500);
      $("#join").disabled = true;
      $("#lobbyText").textContent = "З’єднуємось…";
      Net.join(code, {
        ready: () => Net.send({ t: "hello", name: $("#joinName").value }),
        message: onMessage,
        close: () => {
          clearTimeout(botTimer);
          ticket++;
          phase = "end";
          controls();
          lobby("Зв’язок втрачено.", "Партія зберігається у друга. Натисніть, щоб повернутися.");
          $("#joinRow").hidden = false;
          $("#join").disabled = false;
        },
        error: netError
      });
    };
  }

  function toMenu() {
    Net.close();
    role = "local";
    game = null;
    phase = "menu";
    ticket++;
    botAnim = null;
    incoming = [];
    keys.charging = false;
    clearTimeout(botTimer);
    stopWorker();
    $("#lobby").hidden = true;
    $("#end").hidden = true;
    $("#confirm").hidden = true;
    if (location.search) history.replaceState(null, "", location.pathname);
    screen("menu");
    paintMenu();
  }

  for (const seg of document.querySelectorAll("[data-seg]")) {
    seg.onclick = e => {
      if (!e.target.dataset.v) return;
      menu[seg.dataset.seg] = e.target.dataset.v;
      paintMenu();
      remember();
    };
  }
  $("#start").onclick = begin;
  $("#again").onclick = () => {
    config.first = config.first === "bot" ? "us" : "bot";
    startMatch();
  };
  $("#toMenu").onclick = toMenu;
  $("#lobbyBack").onclick = toMenu;
  $("#menuButton").onclick = () => ($("#confirm").hidden = false);
  $("#stay").onclick = () => ($("#confirm").hidden = true);
  $("#leave").onclick = toMenu;
  $("#copy").onclick = () => {
    const input = $("#link");
    const ok = () => toast("Посилання скопійовано");
    const old = () => {
      input.select();
      document.execCommand("copy");
      ok();
    };
    if (navigator.clipboard) navigator.clipboard.writeText(input.value).then(ok, old);
    else old();
  };
  $("#sound").onclick = () => {
    Sound.unlock();
    $("#sound").classList.toggle("muted", Sound.toggle());
  };
  $("#sound").classList.toggle("muted", Sound.muted);
  addEventListener("pointerdown", () => Sound.unlock(), { once: true });
  new ResizeObserver(() => !$("#play").hidden && table.resize()).observe($("#stage"));

  setInterval(() => {
    if (sendState.late && phase !== "roll" && game) {
      sendState.late = false;
      sendState();
    }
  }, 300);

  restore();
  paintMenu();
  const room = new URLSearchParams(location.search).get("room");
  if (room && /^[a-z0-9]{6}$/.test(room)) joinRoom(room);
  requestAnimationFrame(frame);
})();
