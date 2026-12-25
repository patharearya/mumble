// Two soft notes. They go up when Claude needs you, and down when it's finished.
chrome.runtime.onMessage.addListener(msg => {
  if (msg.type !== 'sound') return;
  const ctx = new AudioContext(), notes = msg.kind === 'finished' ? [660, 495] : [523, 784];
  notes.forEach((f, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.13;
    o.type = 'triangle'; o.frequency.setValueAtTime(f * 0.94, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.26);
  });
  setTimeout(() => ctx.close(), 800);
});
