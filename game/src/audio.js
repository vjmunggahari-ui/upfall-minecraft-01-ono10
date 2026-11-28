// UPFALL sound: every sound synthesized with WebAudio, no audio files.
'use strict';

const AudioSys = {
  ctx: null, muted: false, windNodes: null, pluckTimer: null,
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.startWind();
      return true;
    } catch (e) { return false; }
  },
  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.ctx.suspend();
    if (!m && this.ctx) this.ctx.resume();
  },
  _noiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  },
  startWind() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer(3); src.loop = true;
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 320; filt.Q.value = 0.6;
    const gain = ctx.createGain(); gain.gain.value = 0.045;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 140;
    lfo.connect(lfoGain); lfoGain.connect(filt.frequency); lfo.start();
    src.connect(filt); filt.connect(gain); gain.connect(ctx.destination);
    src.start();
    this.windNodes = { src, gain };
    // sparse plucked notes drifting over the wind
    const pluck = () => {
      if (!this.muted && this.ctx && Math.random() < 0.8) {
        const scale = [220, 261.6, 329.6, 392, 440];
        this.tone(scale[Math.floor(Math.random() * scale.length)], 1.4, 'sine', 0.05, 0.4);
      }
      this.pluckTimer = setTimeout(pluck, 2500 + Math.random() * 4500);
    };
    this.pluckTimer = setTimeout(pluck, 1200);
  },
  tone(freq, dur, type, vol, when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.15, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
  },
  noiseBurst(dur, filterFreq, vol) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this._noiseBuffer(dur + 0.1);
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt); filt.connect(g); g.connect(ctx.destination);
    src.start(t0); src.stop(t0 + dur + 0.05);
  },
  thoom() { // the gravity-flip sound: deep sweep + reversed shimmer
    this.tone(72, 0.55, 'sine', 0.5, 0, 34);
    this.tone(144, 0.4, 'triangle', 0.12, 0.05, 290);
    this.noiseBurst(0.5, 500, 0.22);
  },
  knock() { this.tone(190, 0.07, 'square', 0.12); this.noiseBurst(0.06, 1800, 0.1); },
  thock() { this.tone(320, 0.06, 'sine', 0.14, 0, 240); },
  chime() { this.tone(880, 0.5, 'sine', 0.16); this.tone(1174.7, 0.55, 'sine', 0.14, 0.09); this.tone(1568, 0.7, 'sine', 0.12, 0.18); },
  arpeggio() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.6, 'triangle', 0.16, i * 0.11)); },
  drone() { this.tone(110, 1.1, 'sine', 0.2, 0, 82); this.tone(116.5, 1.1, 'sine', 0.12, 0, 87); },
  fanfare() { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.15, i * 0.1)); },
  fallTone() { this.tone(420, 0.7, 'sawtooth', 0.1, 0, 70); },
};
