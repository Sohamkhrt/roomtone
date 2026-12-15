import type { SoundId } from '../types'

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

interface Noise {
  pink: AudioBuffer
  brown: AudioBuffer
}

type StopFn = () => void
type SynthFactory = (ctx: AudioContext, out: AudioNode, noise: Noise) => StopFn

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12)

/** Collects timeouts so a synth can be shut down cleanly. */
class Timers {
  private ids = new Set<number>()
  private dead = false
  after(ms: number, fn: () => void) {
    if (this.dead) return
    const id = window.setTimeout(() => {
      this.ids.delete(id)
      if (!this.dead) fn()
    }, ms)
    this.ids.add(id)
  }
  clear() {
    this.dead = true
    this.ids.forEach((id) => window.clearTimeout(id))
    this.ids.clear()
  }
}

function makeNoise(ctx: AudioContext): Noise {
  const len = Math.floor(ctx.sampleRate * 6)
  const pink = ctx.createBuffer(1, len, ctx.sampleRate)
  const brown = ctx.createBuffer(1, len, ctx.sampleRate)
  const p = pink.getChannelData(0)
  const b = brown.getChannelData(0)
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
  let last = 0
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1
    // Paul Kellet pink noise
    b0 = 0.99886 * b0 + w * 0.0555179
    b1 = 0.99332 * b1 + w * 0.0750759
    b2 = 0.969 * b2 + w * 0.153852
    b3 = 0.8665 * b3 + w * 0.3104856
    b4 = 0.55 * b4 + w * 0.5329522
    b5 = -0.7616 * b5 - w * 0.016898
    p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
    b6 = w * 0.115926
    // brown noise (leaky integrator)
    last = (last + 0.02 * w) / 1.02
    b[i] = last * 3.5
  }
  return { pink, brown }
}

function loopNoise(ctx: AudioContext, buf: AudioBuffer): AudioBufferSourceNode {
  const s = ctx.createBufferSource()
  s.buffer = buf
  s.loop = true
  s.start(0, Math.random() * buf.duration)
  return s
}

function biquad(ctx: AudioContext, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  return f
}

function gainNode(ctx: AudioContext, v: number): GainNode {
  const g = ctx.createGain()
  g.gain.value = v
  return g
}

/** One-shot filtered noise burst. */
function noiseBurst(
  ctx: AudioContext,
  out: AudioNode,
  noise: AudioBuffer,
  opts: { dur: number; peak: number; type: BiquadFilterType; freq: number; q?: number },
) {
  const now = ctx.currentTime
  const s = ctx.createBufferSource()
  s.buffer = noise
  const f = biquad(ctx, opts.type, opts.freq, opts.q ?? 0.8)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, now)
  g.gain.linearRampToValueAtTime(opts.peak, now + 0.003)
  g.gain.exponentialRampToValueAtTime(0.0001, now + opts.dur)
  s.connect(f).connect(g).connect(out)
  s.start(now, Math.random() * (noise.duration - 1))
  s.stop(now + opts.dur + 0.05)
}

/** One-shot sine blip with exponential decay. */
function blip(
  ctx: AudioContext,
  out: AudioNode,
  opts: { freq: number; toFreq?: number; peak: number; dur: number; attack?: number; when?: number },
) {
  const now = opts.when ?? ctx.currentTime
  const o = ctx.createOscillator()
  o.type = 'sine'
  o.frequency.setValueAtTime(opts.freq, now)
  if (opts.toFreq) o.frequency.exponentialRampToValueAtTime(opts.toFreq, now + opts.dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, now)
  g.gain.linearRampToValueAtTime(opts.peak, now + (opts.attack ?? 0.004))
  g.gain.exponentialRampToValueAtTime(0.0001, now + opts.dur)
  o.connect(g).connect(out)
  o.start(now)
  o.stop(now + opts.dur + 0.05)
}

/* ------------------------------------------------------------------ */
/* the six ambient synths                                              */
/* ------------------------------------------------------------------ */

const rain: SynthFactory = (ctx, out, n) => {
  const t = new Timers()
  const src = loopNoise(ctx, n.pink)
  const lp = biquad(ctx, 'lowpass', 1200, 0.6)
  const bp = biquad(ctx, 'bandpass', 600, 0.35)
  const g = gainNode(ctx, 2.4)
  src.connect(lp).connect(bp).connect(g).connect(out)
  // soft hush underneath so it is not too thin
  const hush = gainNode(ctx, 0.35)
  lp.connect(hush).connect(out)

  const drop = () => {
    const f = rand(650, 1500)
    blip(ctx, out, { freq: f, toFreq: f * 1.6, peak: rand(0.015, 0.04), dur: 0.09 })
    t.after(rand(90, 520), drop)
  }
  t.after(300, drop)

  return () => {
    t.clear()
    src.stop()
  }
}

const fireplace: SynthFactory = (ctx, out, n) => {
  const t = new Timers()
  const src = loopNoise(ctx, n.brown)
  const lp = biquad(ctx, 'lowpass', 180, 0.7)
  const g = gainNode(ctx, 2.6)
  src.connect(lp).connect(g).connect(out)
  // gentle flame "breath" modulation
  const lfo = ctx.createOscillator()
  lfo.frequency.value = 0.23
  const lfoDepth = gainNode(ctx, 0.5)
  lfo.connect(lfoDepth).connect(g.gain)
  lfo.start()

  const crackle = () => {
    const pops = Math.random() < 0.25 ? Math.floor(rand(2, 5)) : 1
    for (let i = 0; i < pops; i++) {
      window.setTimeout(() => {
        noiseBurst(ctx, out, n.pink, {
          dur: rand(0.015, 0.07),
          peak: rand(0.06, 0.26),
          type: 'highpass',
          freq: rand(2300, 3200),
          q: 0.7,
        })
      }, i * rand(25, 70))
    }
    t.after(rand(70, 650), crackle)
  }
  t.after(200, crackle)

  return () => {
    t.clear()
    src.stop()
    lfo.stop()
  }
}

const CHORDS: number[][] = [
  [53, 57, 60, 64], // Fmaj7
  [52, 55, 59, 62], // Em7
  [50, 53, 57, 60], // Dm7
  [48, 52, 55, 59], // Cmaj7
]

const vinyl: SynthFactory = (ctx, out, n) => {
  const t = new Timers()
  // surface hiss
  const hissSrc = loopNoise(ctx, n.pink)
  const hissHp = biquad(ctx, 'highpass', 3500, 0.5)
  const hiss = gainNode(ctx, 0.07)
  hissSrc.connect(hissHp).connect(hiss).connect(out)

  // keys bus: lowpass 900 -> tremolo -> out
  const lp = biquad(ctx, 'lowpass', 900, 0.7)
  const trem = gainNode(ctx, 0.8)
  const tremLfo = ctx.createOscillator()
  tremLfo.frequency.value = 4.6
  const tremDepth = gainNode(ctx, 0.18)
  tremLfo.connect(tremDepth).connect(trem.gain)
  tremLfo.start()
  const keys = gainNode(ctx, 1.1)
  lp.connect(trem).connect(keys).connect(out)

  const note = (freq: number, when: number) => {
    const peak = 0.075
    const end = when + 4.4
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, when)
    env.gain.linearRampToValueAtTime(peak, when + 0.03)
    env.gain.exponentialRampToValueAtTime(peak * 0.55, when + 0.9)
    env.gain.setValueAtTime(peak * 0.55, when + 3.6)
    env.gain.exponentialRampToValueAtTime(0.0001, end)
    env.connect(lp)
    const parts: [OscillatorType, number, number, number][] = [
      ['sine', 1, 0, 1],
      ['triangle', 1, 7, 0.4],
      ['sine', 2, -5, 0.18],
    ]
    for (const [type, mult, cents, level] of parts) {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.value = freq * mult
      o.detune.value = cents
      const lg = gainNode(ctx, level)
      o.connect(lg).connect(env)
      o.start(when)
      o.stop(end + 0.05)
    }
  }

  let chord = 0
  const nextChord = () => {
    const base = ctx.currentTime + 0.05
    CHORDS[chord % CHORDS.length].forEach((m, i) => note(midi(m), base + i * 0.045))
    chord++
    t.after(4000, nextChord)
  }
  nextChord()

  const pop = () => {
    noiseBurst(ctx, out, n.pink, { dur: rand(0.008, 0.03), peak: rand(0.02, 0.07), type: 'highpass', freq: 1800 })
    t.after(rand(250, 1700), pop)
  }
  t.after(500, pop)

  return () => {
    t.clear()
    hissSrc.stop()
    tremLfo.stop()
  }
}

const cafe: SynthFactory = (ctx, out, n) => {
  const t = new Timers()
  const src = loopNoise(ctx, n.pink)
  const bp = biquad(ctx, 'bandpass', 450, 1.0)
  const mod = gainNode(ctx, 0.55)
  const lfoA = ctx.createOscillator()
  lfoA.frequency.value = 0.2
  const depthA = gainNode(ctx, 0.25)
  const lfoB = ctx.createOscillator()
  lfoB.frequency.value = 0.35
  const depthB = gainNode(ctx, 0.2)
  lfoA.connect(depthA).connect(mod.gain)
  lfoB.connect(depthB).connect(mod.gain)
  lfoA.start()
  lfoB.start()
  const level = gainNode(ctx, 3.4)
  src.connect(bp).connect(mod).connect(level).connect(out)
  // faint upper murmur
  const bp2 = biquad(ctx, 'bandpass', 1100, 1.4)
  const murmur = gainNode(ctx, 0.5)
  src.connect(bp2).connect(murmur).connect(out)

  const clink = () => {
    blip(ctx, out, { freq: 2400, peak: 0.035, dur: 0.38 })
    blip(ctx, out, { freq: 3610, peak: 0.012, dur: 0.22 })
    t.after(rand(2500, 8500), clink)
  }
  t.after(rand(1500, 4000), clink)

  return () => {
    t.clear()
    src.stop()
    lfoA.stop()
    lfoB.stop()
  }
}

const keyboard: SynthFactory = (ctx, out, n) => {
  const t = new Timers()
  const bus = gainNode(ctx, 1)
  bus.connect(out)

  const key = () => {
    const v = rand(0.65, 1)
    noiseBurst(ctx, bus, n.pink, { dur: 0.035, peak: 0.34 * v, type: 'bandpass', freq: rand(1500, 2200), q: 0.8 })
    const f = 260 * rand(0.92, 1.08)
    blip(ctx, bus, { freq: f, toFreq: 120, peak: 0.3 * v, dur: 0.05, attack: 0.002 })
  }

  const burst = () => {
    const count = Math.floor(rand(3, 8))
    let delay = 0
    for (let i = 0; i < count; i++) {
      window.setTimeout(key, delay)
      delay += rand(65, 190) + (Math.random() < 0.15 ? rand(80, 200) : 0)
    }
    t.after(delay + rand(1200, 4200), burst)
  }
  t.after(400, burst)

  return () => t.clear()
}

const crickets: SynthFactory = (ctx, out) => {
  const t = new Timers()
  const lp = biquad(ctx, 'lowpass', 5200, 0.5)
  const bus = gainNode(ctx, 1)
  lp.connect(bus).connect(out)

  const chirp = (freq: number, peak: number, when: number) => {
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.value = freq
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, when)
    g.gain.linearRampToValueAtTime(peak, when + 0.008)
    g.gain.setValueAtTime(peak, when + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06)
    o.connect(g).connect(lp)
    o.start(when)
    o.stop(when + 0.08)
  }

  const cricket = (baseFreq: number, peak: number, pauseA: number, pauseB: number) => {
    const run = () => {
      const base = ctx.currentTime + 0.02
      const f = baseFreq + rand(-80, 80)
      for (let i = 0; i < 3; i++) chirp(f, peak, base + i * 0.095)
      t.after(rand(pauseA, pauseB), run)
    }
    t.after(rand(100, 900), run)
  }
  cricket(4200, 0.05, 550, 1200)
  cricket(3900, 0.03, 800, 1700)

  return () => t.clear()
}

const SYNTHS: Record<SoundId, SynthFactory> = { rain, fireplace, vinyl, cafe, keyboard, crickets }

/* ------------------------------------------------------------------ */
/* engine                                                              */
/* ------------------------------------------------------------------ */

interface Chain {
  gain: GainNode
  panner: PannerNode
  stop: StopFn
  lastTarget: number
  x: number
  z: number
}

export class SpatialAudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private comp: DynamicsCompressorNode | null = null
  private noise: Noise | null = null
  private chains = new Map<SoundId, Chain>()
  private masterVolume = 0.8
  private masterMuted = false

  get ready() {
    return this.ctx !== null
  }

  /** Must be called from a user gesture the first time. */
  async start(): Promise<void> {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ctx = new Ctor({ latencyHint: 'interactive' })
      this.ctx = ctx
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -20
      comp.knee.value = 24
      comp.ratio.value = 4
      comp.attack.value = 0.01
      comp.release.value = 0.25
      comp.connect(ctx.destination)
      const master = ctx.createGain()
      master.gain.value = this.masterMuted ? 0 : this.masterVolume
      master.connect(comp)
      this.comp = comp
      this.master = master
      this.noise = makeNoise(ctx)
      this.placeListener(ctx)
    }
    if (this.ctx.state !== 'running') {
      try {
        await this.ctx.resume()
      } catch {
        /* resume can be rejected outside a gesture; next gesture retries */
      }
    }
  }

  private placeListener(ctx: AudioContext) {
    const l = ctx.listener
    if (l.positionX) {
      l.positionX.value = 0
      l.positionY.value = 1.0
      l.positionZ.value = 0
      l.forwardX.value = 0
      l.forwardY.value = 0
      l.forwardZ.value = -1
      l.upX.value = 0
      l.upY.value = 1
      l.upZ.value = 0
    } else {
      l.setPosition(0, 1.0, 0)
      l.setOrientation(0, 0, -1, 0, 1, 0)
    }
  }

  private targetGain(volume: number, muted: boolean) {
    return muted ? 0 : volume
  }

  addSource(id: SoundId, x: number, z: number, volume: number, muted: boolean) {
    const ctx = this.ctx
    if (!ctx || !this.master || !this.noise) return
    if (this.chains.has(id)) {
      this.update(id, x, z, volume, muted)
      return
    }
    const panner = ctx.createPanner()
    panner.panningModel = 'HRTF'
    panner.distanceModel = 'inverse'
    panner.refDistance = 1.8
    panner.maxDistance = 15
    panner.rolloffFactor = 1.35
    this.setPannerPos(panner, x, z)
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(panner).connect(this.master)
    const stop = SYNTHS[id](ctx, gain, this.noise)
    const target = this.targetGain(volume, muted)
    gain.gain.setTargetAtTime(target, ctx.currentTime, 0.06)
    this.chains.set(id, { gain, panner, stop, lastTarget: target, x, z })
  }

  private setPannerPos(p: PannerNode, x: number, z: number) {
    if (p.positionX) {
      p.positionX.value = x
      p.positionY.value = 0
      p.positionZ.value = z
    } else {
      p.setPosition(x, 0, z)
    }
  }

  update(id: SoundId, x: number, z: number, volume: number, muted: boolean) {
    const ctx = this.ctx
    const c = this.chains.get(id)
    if (!ctx || !c) return
    if (Math.abs(c.x - x) > 1e-4 || Math.abs(c.z - z) > 1e-4) {
      c.x = x
      c.z = z
      this.setPannerPos(c.panner, x, z)
    }
    const target = this.targetGain(volume, muted)
    if (Math.abs(target - c.lastTarget) > 1e-3) {
      c.lastTarget = target
      // muting/unmuting fades over ~150 ms (3 time constants of 0.05 s)
      const tc = muted || target === 0 ? 0.05 : 0.06
      c.gain.gain.setTargetAtTime(target, ctx.currentTime, tc)
    }
  }

  removeSource(id: SoundId) {
    const ctx = this.ctx
    const c = this.chains.get(id)
    if (!ctx || !c) return
    this.chains.delete(id)
    c.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05)
    window.setTimeout(() => {
      c.stop()
      c.gain.disconnect()
      c.panner.disconnect()
    }, 400)
  }

  hasSource(id: SoundId) {
    return this.chains.has(id)
  }

  setMaster(volume: number, muted: boolean) {
    this.masterVolume = volume
    this.masterMuted = muted
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : volume, this.ctx.currentTime, 0.06)
    }
  }

  /** Gentle wind-chime chord for the end of a Pomodoro. */
  playChime() {
    const ctx = this.ctx
    if (!ctx || !this.comp) return
    const bus = ctx.createGain()
    bus.gain.value = 0.5
    bus.connect(this.comp)
    const now = ctx.currentTime + 0.02
    ;[72, 76, 79, 84, 88].forEach((m, i) => {
      const f = midi(m)
      blip(ctx, bus, { freq: f, peak: 0.09, dur: 3.2, attack: 0.01, when: now + i * 0.22 })
      blip(ctx, bus, { freq: f * 2.01, peak: 0.025, dur: 1.6, attack: 0.01, when: now + i * 0.22 })
    })
    window.setTimeout(() => bus.disconnect(), 6000)
  }

  dispose() {
    this.chains.forEach((c) => {
      c.stop()
      c.gain.disconnect()
      c.panner.disconnect()
    })
    this.chains.clear()
    void this.ctx?.close()
    this.ctx = null
  }
}
