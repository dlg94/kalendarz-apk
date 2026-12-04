/* Dźwięki powiadomień generowane w przeglądarce (Web Audio) – bez plików, działają offline. ES5.
   Przeglądarki pozwalają grać dopiero po dotknięciu strony – stąd unlock() przy pierwszym kliknięciu. */
var KalSound = (function () {
  'use strict';
  var ctx = null;
  function get() {
    if (!ctx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      try { ctx = new C(); } catch (e) { return null; }
    }
    return ctx;
  }
  function unlock() {
    var c = get();
    if (!c) return;
    if (c.state === 'suspended' && c.resume) c.resume();
    // krótki cichy dźwięk – starsze Androidy odblokowują audio dopiero po odtworzeniu czegoś w geście
    var b = c.createBuffer(1, 1, 22050), s = c.createBufferSource();
    s.buffer = b; s.connect(c.destination);
    if (s.start) s.start(0); else if (s.noteOn) s.noteOn(0);
  }
  function ready() { var c = get(); return !!c && c.state === 'running'; }

  function note(c, freq, at, len, type, vol) {
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol || 0.5, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g); g.connect(c.destination);
    if (o.start) { o.start(at); o.stop(at + len + 0.05); } else { o.noteOn(at); o.noteOff(at + len + 0.05); }
  }

  // Każdy dźwięk: funkcja (c, t) grająca jeden raz od chwili t, zwraca długość w sekundach.
  var SOUNDS = {
    dingdong: { name: 'Ding-dong (dzwonek do drzwi)', play: function (c, t) {
      note(c, 1318.5, t, 0.6); note(c, 987.8, t + 0.28, 0.8); return 1.0; } },
    chime: { name: 'Trzy tony w górę', play: function (c, t) {
      note(c, 784, t, 0.35); note(c, 988, t + 0.15, 0.35); note(c, 1175, t + 0.3, 0.6); return 0.9; } },
    beep: { name: 'Krótki sygnał (bip-bip)', play: function (c, t) {
      note(c, 1000, t, 0.12, 'square', 0.25); note(c, 1000, t + 0.2, 0.12, 'square', 0.25); return 0.45; } },
    bell: { name: 'Dzwon', play: function (c, t) {
      note(c, 660, t, 1.6, 'sine', 0.5); note(c, 1320, t, 1.0, 'sine', 0.2); note(c, 1980, t, 0.6, 'sine', 0.1); return 1.6; } },
    alarm: { name: 'Alarm (dwa tony)', play: function (c, t) {
      for (var i = 0; i < 4; i++) note(c, i % 2 ? 660 : 880, t + i * 0.22, 0.2, 'sawtooth', 0.2); return 0.9; } }
  };

  function play(name, repeat) {
    var c = get();
    if (!c) return false;
    if (c.state === 'suspended' && c.resume) c.resume();
    var s = SOUNDS[name] || SOUNDS.dingdong, t = c.currentTime + 0.05;
    repeat = Math.max(1, Math.min(10, repeat || 1));
    for (var i = 0; i < repeat; i++) t += s.play(c, t) + 0.25;
    return true;
  }
  function list() {
    var out = [];
    for (var k in SOUNDS) if (SOUNDS.hasOwnProperty(k)) out.push({ id: k, name: SOUNDS[k].name });
    return out;
  }
  // zgodność: chime() = domyślny dźwięk 2 razy
  function chime() { return play('dingdong', 2); }
  return { unlock: unlock, ready: ready, play: play, chime: chime, list: list };
})();
