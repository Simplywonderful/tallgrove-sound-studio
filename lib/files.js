import lame from "@breezystack/lamejs";
import { SR } from "./dsp.js";
const Mp3Encoder = lame.Mp3Encoder ?? lame.default?.Mp3Encoder;

const pcm = (x) => { const y = new Int16Array(x.length); for (let i = 0; i < x.length; i++) y[i] = Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))); return y; };
export function toWav(L, R) {
  const a = pcm(L), b = pcm(R), d = Buffer.alloc(44 + a.length * 4);
  d.write("RIFF", 0); d.writeUInt32LE(36 + a.length * 4, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(2, 22);
  d.writeUInt32LE(SR, 24); d.writeUInt32LE(SR * 4, 28); d.writeUInt16LE(4, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(a.length * 4, 40);
  const out = new Int16Array(d.buffer, d.byteOffset + 44, a.length * 2); for (let i = 0; i < a.length; i++) { out[2 * i] = a[i]; out[2 * i + 1] = b[i]; }
  return d;
}
/** Reads PCM WAV (16, 24 or 32-bit, or float), mono or stereo. */
export function fromWav(b) {
  if (b.length < 44 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WAVE") throw new Error("Not a WAV file");
  let p = 12, fmt = null;
  while (p + 8 <= b.length) {
    const id = b.toString("latin1", p, p + 4), n = b.readUInt32LE(p + 4), q = p + 8;
    if (id === "fmt ") { fmt = { type: b.readUInt16LE(q), ch: b.readUInt16LE(q + 2), rate: b.readUInt32LE(q + 4), bits: b.readUInt16LE(q + 14) }; if (fmt.type === 0xfffe) fmt.type = b.readUInt16LE(q + 24); }
    else if (id === "data" && fmt) {
      const by = fmt.bits / 8, count = Math.floor(Math.min(n, b.length - q) / (by * fmt.ch)), chans = Array.from({ length: fmt.ch }, () => new Float32Array(count));
      const read = fmt.type === 3 ? (o) => b.readFloatLE(o) : fmt.bits === 16 ? (o) => b.readInt16LE(o) / 32768 : fmt.bits === 24 ? (o) => b.readIntLE(o, 3) / 8388608 : (o) => b.readInt32LE(o) / 2147483648;
      for (let i = 0; i < count; i++) for (let c = 0; c < fmt.ch; c++) chans[c][i] = read(q + (i * fmt.ch + c) * by);
      return { L: chans[0], R: chans[1] ?? chans[0].slice(), rate: fmt.rate };
    }
    p = q + n + (n & 1);
  }
  throw new Error("The WAV file has no sound in it");
}
/** The encoder comes out about 0.35 dB quiet, so the input is raised by that much. */
const MP3_GAIN = 1.041;
export function toMp3(L, R, kbps) {
  const up = (x) => pcm(x.map((v) => v * MP3_GAIN)), e = new Mp3Encoder(2, SR, kbps), a = up(L), b = up(R), out = [];
  for (let i = 0; i < a.length; i += 11520) { const c = e.encodeBuffer(a.subarray(i, i + 11520), b.subarray(i, i + 11520)); if (c.length) out.push(Buffer.from(c)); }
  const z = e.flush(); if (z.length) out.push(Buffer.from(z)); return Buffer.concat(out);
}
export async function decodeAudio(b) {
  if (b.toString("latin1", 0, 4) === "RIFF") return fromWav(b);
  const { MPEGDecoder } = await import("mpg123-decoder"); const d = new MPEGDecoder(); await d.ready;
  try { const r = d.decode(b); if (!r.samplesDecoded) throw new Error("The file has no sound in it"); return { L: Float32Array.from(r.channelData[0]), R: Float32Array.from(r.channelData[1] ?? r.channelData[0]), rate: r.sampleRate }; } finally { d.free(); }
}
/** Changes the sample rate with a windowed-sinc filter. */
export function resample(x, from, to = SR) {
  if (from === to) return x;
  const k = from / to, n = Math.round(x.length * to / from), y = new Float32Array(n), cut = Math.min(1, 1 / k) * 0.96, W = 16;
  for (let i = 0; i < n; i++) { const c = i * k, a = Math.ceil(c - W), z = Math.floor(c + W); let s = 0; for (let j = Math.max(0, a); j <= z && j < x.length; j++) { const t = c - j, p = Math.PI * t * cut; s += x[j] * cut * (t === 0 ? 1 : Math.sin(p) / p) * (0.5 + 0.5 * Math.cos(Math.PI * t / W)); } y[i] = s; }
  return y;
}
export const TALLGROVE_MAX = 2 * 1024 * 1024;
/** The best MP3 quality that still fits Tallgrove's 2 MB upload limit, or null when it is too long. */
export const tallgroveKbps = (sec) => [192, 160, 128, 112, 96].find((k) => (k * 125) * (sec + 0.2) < TALLGROVE_MAX - 4096) ?? null;
