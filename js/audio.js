(function () {
  let ctx = null, noise = null, muted = localStorage.getItem("cuevia-muted") === "1", last = 0;

  function unlock() {
    if (!ctx) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return;
      ctx = new A();
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    }
    if (ctx.state === "suspended") ctx.resume();
  }

  function play(type, vol) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    if (type !== "pocket" && type !== "win" && t - last < 0.012) return;
    last = t;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    if (type === "win") {
      [523, 659, 784, 1047].forEach((f, i) => {
        const o = ctx.createOscillator(), a = ctx.createGain();
        o.frequency.value = f;
        a.gain.setValueAtTime(0.0001, t + i * 0.12);
        a.gain.exponentialRampToValueAtTime(0.18, t + i * 0.12 + 0.02);
        a.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.6);
        o.connect(a);
        a.connect(ctx.destination);
        o.start(t + i * 0.12);
        o.stop(t + i * 0.12 + 0.7);
      });
      return;
    }
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    src.buffer = noise;
    const conf = { ball: ["bandpass", 3200, 0.05, 0.9], rail: ["lowpass", 500, 0.12, 0.8], cue: ["bandpass", 1500, 0.08, 1], pocket: ["lowpass", 260, 0.2, 1] }[type];
    f.type = conf[0];
    f.frequency.value = conf[1];
    gain.gain.setValueAtTime(Math.max(0.05, vol) * conf[3], t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + conf[2]);
    src.connect(f);
    f.connect(gain);
    src.start(t);
    src.stop(t + conf[2]);
  }

  window.Sound = {
    unlock, play,
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      localStorage.setItem("cuevia-muted", muted ? "1" : "0");
      return muted;
    }
  };
})();
