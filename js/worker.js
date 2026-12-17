importScripts("physics.js", "rules.js", "ai.js");
onmessage = e => {
  const { id, game, level } = e.data;
  postMessage({ id, shot: AI.choose(game, level) });
};
