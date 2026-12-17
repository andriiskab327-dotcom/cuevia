(function () {
  const PREFIX = "cuevia-8b-";
  let peer = null, conn = null, handlers = {};

  function bind(c) {
    conn = c;
    c.on("data", d => c === conn && d && typeof d.t === "string" && handlers.message(d));
    const gone = () => {
      if (c !== conn) return;
      conn = null;
      handlers.close();
    };
    c.on("close", gone);
    c.on("error", gone);
    c.on("iceStateChanged", s => (s === "failed" || s === "disconnected" || s === "closed") && gone());
  }

  function host(h) {
    close();
    handlers = h;
    const abc = "abcdefghjkmnpqrstuvwxyz23456789";
    let code = "";
    for (let i = 0; i < 6; i++) code += abc[Math.floor(Math.random() * abc.length)];
    peer = new Peer(PREFIX + code);
    peer.on("open", () => h.ready(code));
    peer.on("connection", c => {
      c.on("open", () => bind(c));
    });
    peer.on("disconnected", () => peer && !peer.destroyed && peer.reconnect());
    peer.on("error", e => h.error(e.type));
  }

  function join(code, h) {
    close();
    handlers = h;
    peer = new Peer();
    peer.on("open", () => {
      const c = peer.connect(PREFIX + code, { reliable: true });
      c.on("open", () => {
        bind(c);
        h.ready(code);
      });
    });
    peer.on("error", e => h.error(e.type));
  }

  function send(m) {
    if (conn && conn.open) conn.send(m);
  }

  function close() {
    const p = peer;
    peer = null;
    conn = null;
    if (p) p.destroy();
  }

  window.addEventListener("pagehide", close);
  window.Net = { host, join, send, close, get connected() { return !!(conn && conn.open); } };
})();
