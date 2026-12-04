// Starlight Cartographer — tiny synthesized sounds, made with the Web Audio
// API at run time. No audio files are shipped: every beep is an oscillator
// shaped by a gain envelope. Mute with M; sound starts only after the first
// user gesture, as browsers require.

export function createSound() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      context = null;
    }
    return context;
  }

  function tone(freq, seconds, type, volume, slideTo) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), ac.currentTime + seconds);
    gain.gain.setValueAtTime(volume, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + seconds);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + seconds);
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    thrust() { tone(70, 0.08, 'sawtooth', 0.03, 55); },
    scanTick() { tone(880, 0.06, 'sine', 0.05, 1320); },
    scanDone() {
      tone(523, 0.12, 'sine', 0.08);
      setTimeout(() => tone(784, 0.18, 'sine', 0.08), 90);
      setTimeout(() => tone(1047, 0.24, 'sine', 0.08), 190);
    },
    hit() { tone(160, 0.25, 'square', 0.1, 60); },
    fuel() { tone(440, 0.1, 'sine', 0.07, 660); },
    flareWarn() { tone(220, 0.4, 'triangle', 0.09, 440); },
    win() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'sine', 0.08), i * 130));
    },
    lose() {
      [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.08), i * 150));
    },
  };
}
