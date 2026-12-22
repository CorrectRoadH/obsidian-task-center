// Synthesizes the soundtrack, so the film carries no licensed audio. Event times match index.html.
export function soundtrack(seconds) {
  const R = 48000, N = Math.round(R * seconds), ch = [new Float64Array(N), new Float64Array(N)];
  const add = (at, len, f, gain, pan = 0) => {
    const s = Math.round(at * R);
    for (let i = 0; i < len * R && s + i < N; i++) { const v = f(i / R, len) * gain; ch[0][s + i] += v * (1 - pan); ch[1][s + i] += v * (1 + pan); }
  };
  const hz = (n) => 440 * 2 ** ((n - 69) / 12), sin = (f, t) => Math.sin(2 * Math.PI * f * t);
  const pad = (n) => (t, d) => Math.min(1, t / .5) * Math.min(1, (d - t) / .8) * (sin(hz(n), t) + sin(hz(n) * 1.003, t) + .25 * sin(hz(n) * 2, t));
  const pluck = (n) => (t) => Math.min(1, t / .004) * Math.exp(-t * 5) * (sin(hz(n), t) + .3 * sin(hz(n) * 2, t) * Math.exp(-t * 6));
  let seed = 1; const noise = () => (seed = seed * 16807 % 2147483647) / 1073741823 - 1;
  const tick = (t) => Math.exp(-t * 160) * (.6 * noise() + sin(1900, t));
  const thud = (t) => Math.exp(-t * 26) * sin(150 - 160 * Math.min(t, .3), t) + Math.exp(-t * 190) * noise() * .5;
  const chords = [[0, [45, 57, 60, 64]], [1.9, [41, 57, 60, 65]], [4.6, [43, 59, 62, 67]], [7.45, [48, 55, 64, 67]], [9.55, [43, 59, 62, 67]], [12.3, [41, 57, 60, 65]], [14.6, [48, 55, 64, 72]]];
  chords.forEach(([at, notes], i) => {
    const end = chords[i + 1]?.[0] ?? seconds;
    notes.forEach((n, k) => add(at, Math.min(end - at + .8, seconds - at), pad(n), .024, (k - 1.5) * .22));
    if (at < 14) for (let q = 0, x = at; x < end - .05; q++, x += .25) add(x, .9, pluck(notes[1 + [0, 2, 1, 2][q % 4]] + 12), .036, q % 2 ? .3 : -.3);
  });
  for (let i = 0; i < 16; i++) add(.35 + i * .069, .04, tick, .03 + .01 * noise());
  add(1.6, .1, tick, .07);
  [5.5, 6.3, 6.85].forEach((t) => add(t, .3, thud, .13));
  [7.9, 8.5].forEach((t, i) => add(t, 1.2, pluck([76, 79][i]), .06));
  [9.75, 10.25, 10.75, 11.25].forEach((t, i) => { add(t + .75, .4, thud, .17); add(t + .75, 1.2, pluck([72, 76, 79, 84][i]), .05); });
  add(14.8, 2.6, pluck(72), .08); add(14.9, 2.5, pluck(79), .06);
  const peak = ch.reduce((m, c) => c.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0), b = Buffer.alloc(44 + N * 4);
  b.write("RIFF"); b.writeUInt32LE(36 + N * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(R, 24); b.writeUInt32LE(R * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) for (const c of [0, 1]) b.writeInt16LE(Math.trunc(ch[c][i] / peak * .7 * Math.min(1, (seconds - i / R) / .9) * 32767), 44 + i * 4 + c * 2);
  return b;
}
