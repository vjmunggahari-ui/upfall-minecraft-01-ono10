// UPFALL boot: read ?seed= / ?shot= / ?selftest=, start the game.
'use strict';

(function () {
  const params = new URLSearchParams(location.search);
  const seed = parseInt(params.get('seed') || '7', 10) || 7;
  const shot = params.get('shot') || null;
  const selftest = params.get('selftest') === '1';
  window.__UPFALL = Game;
  Game.init(seed, { shot, selftest });
})();
