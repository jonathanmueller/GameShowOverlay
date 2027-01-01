// Gong, im Browser erzeugt: kein Tondokument nötig.
const PARTIALS = [[1, 1, 5], [1.49, .6, 4.2], [2.03, .5, 3.4], [2.71, .4, 2.6], [3.77, .25, 1.8], [5.12, .15, 1.1], [7.3, .08, .6]];

export function strike(ctx, at = ctx.currentTime) {
  const out = ctx.createGain();
  out.gain.value = .32;
  out.connect(ctx.destination);
  for (const [ratio, level, seconds] of PARTIALS) for (const detune of [-4, 5]) {
    const tone = ctx.createOscillator(), gain = ctx.createGain();
    tone.frequency.value = 147 * ratio;
    tone.detune.value = detune;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level / 2, at + .008);
    gain.gain.exponentialRampToValueAtTime(.0001, at + seconds);
    tone.connect(gain).connect(out);
    tone.start(at);
    tone.stop(at + seconds);
  }
}

let ctx;
export function gong() {
  ctx ??= new AudioContext();
  ctx.resume().then(() => strike(ctx));
}
