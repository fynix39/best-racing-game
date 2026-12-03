// Synthesised sound: no audio files, everything is an oscillator or
// filtered noise built at run time. One job: make the race audible.
export function makeAudio() {
  const audio = {
    ctx: null,
    master: null,
    engineOsc: null,
    engineGain: null,
    noiseBuf: null,
    muted: false,
    started: false,
  };

  audio.ensure = function ensure() {
    if (audio.ctx) return true;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      audio.ctx = new Ctx();
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = 0.5;
      audio.master.connect(audio.ctx.destination);
      // One shared noise buffer for drift, boost and dust.
      const len = audio.ctx.sampleRate * 1;
      audio.noiseBuf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
      const data = audio.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      // The engine hum: a sawtooth whose pitch follows the speed.
      audio.engineOsc = audio.ctx.createOscillator();
      audio.engineOsc.type = 'sawtooth';
      audio.engineOsc.frequency.value = 60;
      audio.engineGain = audio.ctx.createGain();
      audio.engineGain.gain.value = 0;
      const filter = audio.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      audio.engineOsc.connect(filter);
      filter.connect(audio.engineGain);
      audio.engineGain.connect(audio.master);
      audio.engineOsc.start();
      audio.started = true;
      return true;
    } catch {
      return false;
    }
  };

  audio.setEngine = function setEngine(speedRatio, boosting, drifting) {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime;
    const freq = 55 + speedRatio * 165 + (boosting ? 40 : 0);
    audio.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    const level = 0.05 + speedRatio * 0.06 + (drifting ? 0.02 : 0);
    audio.engineGain.gain.setTargetAtTime(level, t, 0.08);
  };

  audio.beep = function beep(freq, dur, when = 0) {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime + when;
    const osc = audio.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = freq;
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  };

  audio.countdown = function countdown() {
    audio.beep(440, 0.12, 0);
    audio.beep(440, 0.12, 1);
    audio.beep(440, 0.12, 2);
    audio.beep(880, 0.35, 3);
  };

  audio.whoosh = function whoosh() {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime;
    const src = audio.ctx.createBufferSource();
    src.buffer = audio.noiseBuf;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(400, t);
    filter.frequency.exponentialRampToValueAtTime(2400, t + 0.35);
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.master);
    src.start(t);
    src.stop(t + 0.45);
  };

  audio.drift = function drift(on) {
    if (!audio.ctx || audio.muted) return;
    if (on && !audio.driftSrc) {
      const src = audio.ctx.createBufferSource();
      src.buffer = audio.noiseBuf;
      src.loop = true;
      const filter = audio.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1200;
      const gain = audio.ctx.createGain();
      gain.gain.value = 0.05;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(audio.master);
      src.start();
      audio.driftSrc = src;
      audio.driftGain = gain;
    } else if (!on && audio.driftSrc) {
      try { audio.driftSrc.stop(); } catch { /* already stopped */ }
      audio.driftSrc = null;
    }
  };

  audio.fanfare = function fanfare() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, i) => audio.beep(freq, 0.22, i * 0.13));
  };

  audio.toggleMute = function toggleMute() {
    audio.muted = !audio.muted;
    if (audio.master) audio.master.gain.value = audio.muted ? 0 : 0.5;
    return audio.muted;
  };

  return audio;
}
