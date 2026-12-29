// Tiny WebAudio sound kit: no assets, everything is synthesised.
// Granite click on collision, a soft ice hiss while a stone slides,
// and a two-note chime when an end is scored. M toggles mute.

export class SoundKit {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.hissGain = null;
  }

  // Browsers require a user gesture before audio may start; the game
  // calls this on the first click or key press.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // Looping filtered noise = stone sliding on pebbled ice.
    const length = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.6;
    this.hissGain = this.ctx.createGain();
    this.hissGain.gain.value = 0;
    source.connect(filter).connect(this.hissGain).connect(this.ctx.destination);
    source.start();
  }

  setHiss(level) {
    if (!this.ctx || !this.hissGain) return;
    const target = this.muted ? 0 : Math.min(0.14, Math.max(0, level));
    this.hissGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  click(impact) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1900, now);
    osc.frequency.exponentialRampToValueAtTime(700, now + 0.07);
    const volume = Math.min(0.35, 0.05 + impact / 900);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  chime(good) {
    if (!this.ctx || this.muted) return;
    const notes = good ? [659.25, 987.77] : [392, 311.13];
    notes.forEach((freq, i) => {
      const start = this.ctx.currentTime + i * 0.16;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.6);
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.setHiss(0);
    return this.muted;
  }
}
