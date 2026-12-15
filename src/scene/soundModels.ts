import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { SoundId } from '../types'
import { addEdges, addInkOutline, autoOutline, toonMat, softCircleTexture } from './ink'

export interface SoundModel {
  group: THREE.Group
  /** Pure function of the object's own clock `t` (seconds) so it freezes cleanly when muted. */
  animate: (t: number, ts: number, energy: number) => void
  /** 0 = full colour, 1 = fully dimmed / desaturated. */
  setDim: (d: number) => void
  /** Optional light; the scene re-parents it so toggling visibility never changes light count. */
  light?: THREE.PointLight
  lightLocal?: THREE.Vector3
  /** Multiplier (≈0.6–1.4) the scene applies to the light's base intensity. */
  lightFlicker: number
}

interface MatRec {
  mat: THREE.Material & { color: THREE.Color; emissive?: THREE.Color; emissiveIntensity?: number }
  base: THREE.Color
  baseEmissive: number
}

const TMP = new THREE.Color()

class Kit {
  readonly group = new THREE.Group()
  private recs: MatRec[] = []
  private extraDim: Array<(d: number) => void> = []

  mat(
    color: THREE.ColorRepresentation,
    o: { emissive?: THREE.ColorRepresentation; ei?: number; rough?: number; opacity?: number; flat?: boolean; side?: THREE.Side } = {},
  ) {
    const m = toonMat(color, { side: o.side ?? THREE.FrontSide })
    if (o.emissive !== undefined) {
      m.emissive = new THREE.Color(o.emissive)
      m.emissiveIntensity = o.ei ?? 1
    }
    if (o.opacity !== undefined && o.opacity < 1) {
      m.transparent = true
      m.opacity = o.opacity
      m.depthWrite = false
    }
    this.register(m)
    return m
  }

  register(m: THREE.MeshToonMaterial | THREE.MeshBasicMaterial) {
    this.recs.push({
      mat: m as MatRec['mat'],
      base: m.color.clone(),
      baseEmissive: (m as THREE.MeshToonMaterial).emissiveIntensity ?? 0,
    })
  }

  onDim(fn: (d: number) => void) {
    this.extraDim.push(fn)
  }

  mesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    parent: THREE.Object3D = this.group,
  ) {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    parent.add(m)
    autoOutline(m)
    return m
  }

  box(w: number, h: number, d: number, r: number, mat: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D) {
    const m = this.mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)), mat, x, y, z, parent)
    if (Math.min(w, h, d) > 0.1) addEdges(m, 1.5)
    return m
  }

  cyl(rt: number, rb: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, seg = 20, parent?: THREE.Object3D) {
    return this.mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, parent)
  }

  sphere(r: number, mat: THREE.Material, x = 0, y = 0, z = 0, ws = 16, hs = 12, parent?: THREE.Object3D) {
    return this.mesh(new THREE.SphereGeometry(r, ws, hs), mat, x, y, z, parent)
  }

  setDim = (d: number) => {
    for (const r of this.recs) {
      const l = r.base.r * 0.299 + r.base.g * 0.587 + r.base.b * 0.114
      TMP.setRGB(l, l, l)
      r.mat.color.copy(r.base).lerp(TMP, d * 0.85).multiplyScalar(1 - 0.38 * d)
      if (r.mat.emissive) r.mat.emissiveIntensity = r.baseEmissive * (1 - d)
    }
    this.extraDim.forEach((f) => f(d))
  }
}

const frac = (v: number) => v - Math.floor(v)

/* ------------------------------------------------------------------ */
/* 1. Rainy window                                                     */
/* ------------------------------------------------------------------ */
function buildRain(): SoundModel {
  const k = new Kit()
  const wood = k.mat('#c98f58')
  const woodDark = k.mat('#a8713f')
  const pane = k.mat('#8ec5ff', { emissive: '#60A5FA', ei: 0.7, rough: 0.2 })
  const cloudMat = k.mat('#f1f5f9', { emissive: '#cbd5e1', ei: 0.25 })
  const dropMat = k.mat('#dbeeff', { emissive: '#9ccbff', ei: 1.2, opacity: 0.95 })

  // stand
  k.box(0.95, 0.09, 0.42, 0.04, woodDark, 0, 0.045, 0)
  k.box(0.1, 0.25, 0.1, 0.03, woodDark, -0.32, 0.2, -0.02)
  k.box(0.1, 0.25, 0.1, 0.03, woodDark, 0.32, 0.2, -0.02)
  // frame (four chunky bars) around the glowing pane
  const fy = 0.78
  k.box(0.86, 0.12, 0.14, 0.04, wood, 0, fy - 0.5, 0)
  k.box(0.86, 0.12, 0.14, 0.04, wood, 0, fy + 0.5, 0)
  k.box(0.12, 1.0, 0.14, 0.04, wood, -0.37, fy, 0)
  k.box(0.12, 1.0, 0.14, 0.04, wood, 0.37, fy, 0)
  k.box(0.62, 0.9, 0.04, 0.01, pane, 0, fy, 0)
  // mullions
  k.box(0.62, 0.05, 0.08, 0.015, wood, 0, fy, 0.01)
  k.box(0.05, 0.9, 0.08, 0.015, wood, 0, fy, 0.01)
  // sill
  k.box(1.0, 0.06, 0.24, 0.025, woodDark, 0, fy - 0.57, 0.08)

  // little cloud on top
  const cloud = new THREE.Group()
  cloud.position.set(0, 1.5, 0)
  k.group.add(cloud)
  k.sphere(0.16, cloudMat, -0.17, 0, 0, 14, 10, cloud)
  k.sphere(0.21, cloudMat, 0, 0.06, 0, 14, 10, cloud)
  k.sphere(0.15, cloudMat, 0.19, -0.01, 0, 14, 10, cloud)

  // falling pills
  const drops: THREE.Mesh[] = []
  const dx = [-0.2, 0.06, 0.24]
  for (let i = 0; i < 3; i++) {
    const d = k.mesh(new THREE.CapsuleGeometry(0.028, 0.07, 4, 8), dropMat, dx[i], 1, 0.09)
    d.castShadow = false
    drops.push(d)
  }

  // diagonal cartoon rain streaks (count / length scale with energy)
  const streakMat = new THREE.MeshBasicMaterial({ color: '#a9d6ff' })
  const streakGeo = new THREE.BoxGeometry(0.014, 0.2, 0.014)
  const streaks: THREE.Mesh[] = []
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(streakGeo, streakMat)
    m.rotation.z = -0.3
    k.group.add(m)
    streaks.push(m)
  }
  // splash rings on the windowsill
  const splashMat = new THREE.MeshBasicMaterial({ color: '#d6ecff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
  const splashGeo = new THREE.RingGeometry(0.75, 1, 20)
  const splashes: { m: THREE.Mesh; x: number; z: number; mat: THREE.MeshBasicMaterial }[] = []
  for (let i = 0; i < 4; i++) {
    const mat = splashMat.clone()
    const m = new THREE.Mesh(splashGeo, mat)
    m.rotation.x = -Math.PI / 2
    k.group.add(m)
    splashes.push({ m, x: -0.34 + i * 0.23, z: 0.04 + (i % 2) * 0.1, mat })
  }

  const model: SoundModel = {
    group: k.group,
    lightFlicker: 1,
    setDim: k.setDim,
    animate: (t, ts, en) => {
      drops.forEach((d, i) => {
        const p = frac(ts * 0.65 + i / 3)
        d.position.y = 1.18 - p * 0.82
        d.position.x = dx[i] + Math.sin(ts * 2 + i) * 0.015
        const s = Math.min(1, p * 8) * Math.min(1, (1 - p) * 8)
        d.scale.setScalar(Math.max(0.001, s))
      })
      const live = Math.round(streaks.length * (0.3 + 0.7 * en))
      streaks.forEach((m, i) => {
        const p = frac(ts * (1.1 + (i % 3) * 0.25) + i * 0.381)
        m.position.set(0.85 - p * 0.55 - (i % 6) * 0.2, 1.75 - p * 1.55, 0.2 + (i % 5) * 0.09)
        const s = i < live ? 0.6 + en * 0.9 : 0
        m.scale.set(s, Math.max(0.001, s), s)
      })
      splashes.forEach((sp, i) => {
        const p = frac(ts * 1.6 + i * 0.27)
        const r = 0.02 + p * 0.1 * (0.6 + en)
        sp.m.position.set(sp.x, 0.246, sp.z)
        sp.m.scale.setScalar(r)
        sp.mat.opacity = (1 - p) * 0.8 * Math.min(1, en * 3)
      })
      cloud.position.y = 1.5 + Math.sin(t * 1.2) * 0.03
      cloud.position.x = Math.sin(t * 0.6) * 0.04
    },
  }
  return model
}

/* ------------------------------------------------------------------ */
/* 2. Fireplace                                                        */
/* ------------------------------------------------------------------ */
function buildFireplace(): SoundModel {
  const k = new Kit()
  const stone = k.mat('#b4aca3')
  const stoneDark = k.mat('#8b837a')
  const soot = k.mat('#2b211c')
  const log = k.mat('#8a5a34')
  const logEnd = k.mat('#c9a06b')
  const flameO = k.mat('#ff8a1f', { emissive: '#ff6a00', ei: 1.4, flat: true })
  const flameY = k.mat('#ffd23f', { emissive: '#ffb800', ei: 1.6, flat: true })
  const flameR = k.mat('#ff5a2a', { emissive: '#ff3d00', ei: 1.3, flat: true })

  // hearth body
  k.box(0.26, 0.72, 0.56, 0.05, stone, -0.38, 0.36, 0)
  k.box(0.26, 0.72, 0.56, 0.05, stone, 0.38, 0.36, 0)
  k.box(1.02, 0.24, 0.56, 0.05, stone, 0, 0.6, 0)
  k.box(0.56, 0.5, 0.1, 0.02, soot, 0, 0.27, -0.22)
  k.box(0.58, 0.05, 0.5, 0.02, stoneDark, 0, 0.025, 0)
  // mantel
  k.box(1.16, 0.1, 0.68, 0.04, stoneDark, 0, 0.77, 0.02)
  // a couple of accent bricks
  for (let i = 0; i < 3; i++) {
    k.box(0.1, 0.07, 0.04, 0.015, stoneDark, -0.38, 0.15 + i * 0.2, 0.29)
    k.box(0.1, 0.07, 0.04, 0.015, stoneDark, 0.38, 0.25 + i * 0.2, 0.29)
  }

  // crossed logs
  const logGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.5, 10)
  for (const s of [1, -1]) {
    const l = k.mesh(logGeo, s > 0 ? log : logEnd, 0, 0.11, 0.02)
    l.rotation.z = Math.PI / 2
    l.rotation.y = s * 0.45
    l.rotation.x = s * 0.1
  }

  // flames
  const flames: { m: THREE.Mesh; x: number; z: number; base: number; ph: number }[] = []
  const specs: [THREE.Material, number, number, number, number][] = [
    [flameO, -0.1, 0.03, 0.34, 0],
    [flameY, 0.02, 0.06, 0.4, 1.7],
    [flameR, 0.12, 0.0, 0.3, 3.1],
  ]
  for (const [m, x, z, h, ph] of specs) {
    const geo = new THREE.ConeGeometry(0.095, h, 5)
    geo.translate(0, h / 2, 0)
    const f = k.mesh(geo, m, x, 0.15, z)
    f.castShadow = false
    flames.push({ m: f, x, z, base: 1, ph })
  }

  // rising ember cubes + warm pulsing floor light
  const emberMat = new THREE.MeshBasicMaterial({ color: '#ffb347' })
  const emberMat2 = new THREE.MeshBasicMaterial({ color: '#ff6a2b' })
  const emberGeo = new THREE.BoxGeometry(0.04, 0.04, 0.04)
  const embers: THREE.Mesh[] = []
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(emberGeo, i % 3 === 0 ? emberMat2 : emberMat)
    k.group.add(m)
    embers.push(m)
  }
  const poolMat = new THREE.MeshBasicMaterial({
    color: '#ff8a3d',
    map: softCircleTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1.25, 32), poolMat)
  pool.rotation.x = -Math.PI / 2
  pool.position.set(0, 0.02, 0.55)
  k.group.add(pool)

  const light = new THREE.PointLight('#ff8a3d', 4, 7, 2)
  const model: SoundModel = {
    group: k.group,
    light,
    lightLocal: new THREE.Vector3(0, 0.38, 0.3),
    lightFlicker: 1,
    setDim: k.setDim,
    animate: (_t, t, en) => {
      const live = Math.round(embers.length * (0.3 + 0.7 * en))
      embers.forEach((m, i) => {
        const p = frac(t * (0.35 + (i % 4) * 0.07) + i * 0.173)
        m.position.set(-0.15 + ((i * 37) % 10) / 33 + Math.sin(t * 2 + i * 1.7) * 0.08 * p, 0.2 + p * 1.25, 0.03 + Math.sin(i * 2.1) * 0.08)
        m.rotation.set(t * 2 + i, t * 3 + i, 0)
        const s = i < live ? (1 - p * p) * Math.min(1, p * 10) * (0.7 + en * 0.8) : 0
        m.scale.setScalar(Math.max(0.001, s))
      })
      poolMat.opacity = (0.22 + 0.1 * Math.sin(t * 6) + 0.08 * Math.sin(t * 14.7)) * Math.min(1, en * 2.5)
      pool.scale.setScalar(0.8 + en * 0.5)
      flames.forEach((f, i) => {
        const w = Math.sin(t * 9 + f.ph) * 0.5 + Math.sin(t * 15.3 + f.ph * 2) * 0.5
        f.m.scale.set(1 + w * 0.12, 1 + w * 0.28 + 0.1, 1 + w * 0.12)
        f.m.position.y = 0.15 + Math.sin(t * 5 + f.ph) * 0.012
        f.m.rotation.y = t * (1.4 + i * 0.5)
        f.m.position.x = f.x + Math.sin(t * 3 + f.ph) * 0.012
      })
      model.lightFlicker = 0.85 + Math.sin(t * 11) * 0.1 + Math.sin(t * 23.7) * 0.07 + Math.sin(t * 5.3) * 0.08
    },
  }
  return model
}

/* ------------------------------------------------------------------ */
/* 3. Turntable                                                        */
/* ------------------------------------------------------------------ */
function buildVinyl(): SoundModel {
  const k = new Kit()
  const body = k.mat('#c9b8ff')
  const bodyDark = k.mat('#a58bf2')
  const platter = k.mat('#4b4563')
  const disc = k.mat('#17141f', { rough: 0.35 })
  const label = k.mat('#f9a8d4', { emissive: '#f472b6', ei: 0.25 })
  const white = k.mat('#fdf4ff')
  const metal = k.mat('#e5e7eb', { rough: 0.35 })

  k.box(1.05, 0.18, 0.82, 0.06, body, 0, 0.12, 0)
  k.box(1.05, 0.04, 0.82, 0.02, bodyDark, 0, 0.03, 0)
  const feet: [number, number][] = [[-0.42, -0.32], [0.42, -0.32], [-0.42, 0.32], [0.42, 0.32]]
  feet.forEach(([x, z]) => k.cyl(0.06, 0.07, 0.05, bodyDark, x, 0.025, z, 12))

  k.cyl(0.34, 0.34, 0.03, platter, -0.12, 0.225, 0.02, 32)
  const spinner = new THREE.Group()
  spinner.position.set(-0.12, 0.25, 0.02)
  k.group.add(spinner)
  k.cyl(0.31, 0.31, 0.025, disc, 0, 0, 0, 40, spinner)
  k.cyl(0.105, 0.105, 0.032, label, 0, 0, 0, 24, spinner)
  k.box(0.035, 0.01, 0.08, 0.004, white, 0, 0.02, -0.045, spinner)
  // shiny groove rings
  for (const r of [0.2, 0.26]) {
    const ring = k.mesh(new THREE.TorusGeometry(r, 0.004, 4, 40), platter, 0, 0.014, 0, spinner)
    ring.rotation.x = Math.PI / 2
    ring.castShadow = false
  }
  k.cyl(0.015, 0.015, 0.05, metal, 0, 0.02, 0, 8, spinner)

  // tonearm
  const pivot = new THREE.Group()
  pivot.position.set(0.38, 0.24, -0.27)
  pivot.rotation.y = 0.55
  k.group.add(pivot)
  k.cyl(0.055, 0.06, 0.07, metal, 0, 0, 0, 16, pivot)
  const arm = k.cyl(0.012, 0.012, 0.52, metal, 0, 0.05, 0.26, 8, pivot)
  arm.rotation.x = Math.PI / 2
  k.box(0.06, 0.03, 0.09, 0.012, bodyDark, 0, 0.05, 0.54, pivot)
  k.cyl(0.02, 0.02, 0.12, metal, 0, 0.05, -0.1, 8, pivot).rotation.x = Math.PI / 2

  // knob + button
  k.cyl(0.04, 0.04, 0.04, white, 0.38, 0.23, 0.28, 14)
  k.box(0.07, 0.02, 0.04, 0.008, label, 0.23, 0.215, 0.32)

  // cel-shaded music notes drifting up off the record
  const noteCols = ['#c4b5fd', '#f9a8d4', '#fde68a', '#a7f3d0'].map((c) => k.mat(c, { emissive: c, ei: 0.35 }))
  const notes: THREE.Group[] = []
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group()
    const m = noteCols[i % noteCols.length]
    const head = k.sphere(0.055, m, 0, 0, 0, 12, 8, g)
    head.scale.set(1.3, 0.9, 1)
    head.castShadow = false
    addInkOutline(head, 0.014)
    const stem = k.cyl(0.013, 0.013, 0.2, m, 0.065, 0.1, 0, 6, g)
    stem.castShadow = false
    const flag = k.box(0.1, 0.03, 0.02, 0.008, m, 0.1, 0.19, 0, g)
    flag.rotation.z = -0.5
    flag.castShadow = false
    k.group.add(g)
    notes.push(g)
  }

  return {
    group: k.group,
    lightFlicker: 1,
    setDim: k.setDim,
    animate: (t, ts, en) => {
      const live = Math.round(notes.length * (0.35 + 0.65 * en))
      notes.forEach((g, i) => {
        const p = frac(ts * (0.2 + (i % 3) * 0.03) + i / notes.length)
        g.position.set(-0.12 + Math.sin(ts * 1.4 + i * 1.9) * 0.14 + (i % 3 - 1) * 0.12, 0.45 + p * 1.1, 0.02 + Math.cos(i * 2.3) * 0.12)
        g.rotation.z = Math.sin(ts * 2 + i) * 0.35
        const env = Math.min(1, p * 6) * Math.min(1, (1 - p) * 3)
        g.scale.setScalar(Math.max(0.001, i < live ? env * (0.7 + en * 0.8) * Math.min(1, en * 4) : 0))
      })
      spinner.rotation.y = -t * 3.4
      pivot.rotation.y = 0.55 + Math.sin(t * 0.4) * 0.012 + Math.sin(t * 3.4) * 0.004
    },
  }
}

/* ------------------------------------------------------------------ */
/* 4. Coffee cup                                                       */
/* ------------------------------------------------------------------ */
function buildCafe(): SoundModel {
  const k = new Kit()
  const ceramic = k.mat('#fff7ed', { rough: 0.35, side: THREE.DoubleSide })
  const saucer = k.mat('#fde9c9', { rough: 0.4 })
  const coffee = k.mat('#6b4226', { rough: 0.25 })
  const face = k.mat('#2b1d14')
  const blush = k.mat('#fda4af')
  const steamMat = k.mat('#ffffff', { opacity: 0.6 })

  const sp = new THREE.CylinderGeometry(0.5, 0.4, 0.06, 32)
  k.mesh(sp, saucer, 0, 0.03, 0)
  k.cyl(0.3, 0.3, 0.01, saucer, 0, 0.065, 0, 28)

  const prof = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.31, 0.08),
    new THREE.Vector2(0.36, 0.3),
    new THREE.Vector2(0.37, 0.52),
    new THREE.Vector2(0.335, 0.52),
    new THREE.Vector2(0.325, 0.3),
    new THREE.Vector2(0.27, 0.07),
    new THREE.Vector2(0.001, 0.05),
  ]
  const cup = k.mesh(new THREE.LatheGeometry(prof, 32), ceramic, 0, 0.07, 0)
  cup.receiveShadow = true
  k.cyl(0.33, 0.33, 0.01, coffee, 0, 0.07 + 0.45, 0, 32)
  const handle = k.mesh(new THREE.TorusGeometry(0.13, 0.045, 10, 20), ceramic, 0.4, 0.07 + 0.28, 0)
  handle.scale.set(0.9, 1.1, 1)
  // face
  k.sphere(0.028, face, -0.1, 0.07 + 0.3, 0.352, 10, 8).scale.set(1, 1.3, 0.5)
  k.sphere(0.028, face, 0.1, 0.07 + 0.3, 0.352, 10, 8).scale.set(1, 1.3, 0.5)
  k.sphere(0.04, blush, -0.18, 0.07 + 0.25, 0.335, 10, 8).scale.set(1, 0.65, 0.4)
  k.sphere(0.04, blush, 0.18, 0.07 + 0.25, 0.335, 10, 8).scale.set(1, 0.65, 0.4)
  const smile = k.mesh(new THREE.TorusGeometry(0.035, 0.011, 6, 12, Math.PI), face, 0, 0.07 + 0.26, 0.362)
  smile.rotation.z = Math.PI

  // thick, curly cartoon steam puffs (opaque + inked, they shrink away instead of fading)
  const puffMat = k.mat('#fffaf0')
  const steam: { m: THREE.Mesh; curl: number; i: number }[] = []
  for (let c = 0; c < 2; c++) {
    for (let i = 0; i < 5; i++) {
      const s = k.sphere(0.1 - i * 0.004, puffMat, 0, 0.8, 0, 12, 8)
      s.castShadow = false
      steam.push({ m: s, curl: c, i })
    }
  }

  return {
    group: k.group,
    lightFlicker: 1,
    setDim: k.setDim,
    animate: (_t, t, en) => {
      const show = Math.min(1, en * 4)
      steam.forEach((sp) => {
        const p = frac(t * 0.3 + sp.i / 5 + sp.curl * 0.5)
        const a = p * 9 + sp.curl * Math.PI + sp.i
        const amp = 0.05 + p * 0.1
        sp.m.position.set(Math.sin(a) * amp + (sp.curl - 0.5) * 0.14, 0.62 + p * 0.8, Math.cos(a) * amp * 0.6)
        const env = Math.sin(Math.PI * Math.min(1, p * 1.05))
        const live = sp.i < Math.round(2 + 3 * en) ? 1 : 0
        sp.m.scale.setScalar(Math.max(0.001, (0.55 + p * 0.9) * env * live * (0.7 + en * 0.7) * show))
      })
    },
  }
}

/* ------------------------------------------------------------------ */
/* 5. Mechanical keyboard                                              */
/* ------------------------------------------------------------------ */
function buildKeyboard(): SoundModel {
  const k = new Kit()
  const caseMat = k.mat('#8ee6c4')
  const plate = k.mat('#3b4a46')
  const accent = k.mat('#34D399', { emissive: '#34D399', ei: 0.3 })
  const white = k.mat('#f0fdf4')

  const tilt = new THREE.Group()
  tilt.rotation.x = 0.1
  tilt.position.y = 0.06
  k.group.add(tilt)

  k.box(1.2, 0.12, 0.5, 0.05, caseMat, 0, 0.0, 0, tilt)
  k.box(1.1, 0.04, 0.4, 0.015, plate, 0, 0.06, 0, tilt)
  k.cyl(0.04, 0.04, 0.05, accent, 0.5, 0.08, -0.17, 14, tilt)
  k.cyl(0.04, 0.04, 0.05, white, 0.4, 0.08, -0.17, 14, tilt).scale.setScalar(0.7)

  const cols = 13
  const rows = 5
  const pitch = 0.082
  const keyGeo = new RoundedBoxGeometry(0.07, 0.045, 0.07, 2, 0.015)
  const keyMat = toonMat('#ffffff')
  const keys = new THREE.InstancedMesh(keyGeo, keyMat, cols * rows)
  keys.castShadow = true
  keys.receiveShadow = true
  tilt.add(keys)

  const palette = ['#f0fdf4', '#a7f3d0', '#fbcfe8', '#fde68a', '#bae6fd'].map((c) => new THREE.Color(c))
  const accentCol = new THREE.Color('#34D399')
  const baseColors: THREE.Color[] = []
  for (let i = 0; i < cols * rows; i++) {
    const c = i % cols
    const r = Math.floor(i / cols)
    const isMod = c === 0 || c === cols - 1 || r === 0 && c < 2 || r === rows - 1 && (c < 3 || c > cols - 4)
    baseColors.push(isMod ? accentCol : palette[(c * 3 + r * 2) % palette.length])
    keys.setColorAt(i, baseColors[i])
  }
  const m4 = new THREE.Matrix4()
  const x0 = -((cols - 1) * pitch) / 2
  const z0 = -((rows - 1) * pitch) / 2 + 0.02
  const place = (t: number) => {
    for (let i = 0; i < cols * rows; i++) {
      const c = i % cols
      const r = Math.floor(i / cols)
      const press = Math.pow(Math.max(0, Math.sin(t * 3.1 + i * 7.77 + Math.sin(i) * 3)), 14)
      m4.makeTranslation(x0 + c * pitch, 0.1 - press * 0.02, z0 + r * pitch)
      keys.setMatrixAt(i, m4)
    }
    keys.instanceMatrix.needsUpdate = true
  }
  place(0)

  const gray = new THREE.Color()
  const dimKeys = (d: number) => {
    for (let i = 0; i < baseColors.length; i++) {
      const b = baseColors[i]
      const l = b.r * 0.299 + b.g * 0.587 + b.b * 0.114
      gray.setRGB(l, l, l)
      TMP.copy(b).lerp(gray, d * 0.85).multiplyScalar(1 - 0.38 * d)
      keys.setColorAt(i, TMP)
    }
    if (keys.instanceColor) keys.instanceColor.needsUpdate = true
  }
  k.onDim(dimKeys)

  return {
    group: k.group,
    lightFlicker: 1,
    setDim: k.setDim,
    animate: (t) => {
      place(t)
      tilt.position.y = 0.06 + Math.sin(t * 2.2) * 0.004
    },
  }
}

/* ------------------------------------------------------------------ */
/* 6. Potted night plant + fireflies                                   */
/* ------------------------------------------------------------------ */
function buildCrickets(): SoundModel {
  const k = new Kit()
  const pot = k.mat('#c8693f')
  const rim = k.mat('#dd7f52')
  const soil = k.mat('#3a2a20')
  const stem = k.mat('#3f9a55')
  const greens = ['#4ADE80', '#22c55e', '#16a34a', '#86efac'].map((c) => k.mat(c, { flat: true }))
  const fireflyMat = k.mat('#fff59d', { emissive: '#fde047', ei: 2.2 })
  const haloMat = new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.28, depthWrite: false })
  k.register(haloMat)

  k.cyl(0.3, 0.22, 0.38, pot, 0, 0.2, 0, 20)
  k.cyl(0.35, 0.35, 0.09, rim, 0, 0.42, 0, 24)
  k.cyl(0.29, 0.29, 0.02, soil, 0, 0.465, 0, 20)

  const leaves: THREE.Group[] = []
  const count = 8
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (i % 2) * 0.2
    const pivot = new THREE.Group()
    pivot.position.set(0, 0.46, 0)
    pivot.rotation.y = a
    k.group.add(pivot)
    const lean = new THREE.Group()
    const tilt = 0.25 + (i % 3) * 0.28
    lean.rotation.z = -tilt
    pivot.add(lean)
    const len = 0.38 + (i % 3) * 0.14
    k.cyl(0.014, 0.02, len, stem, 0, len / 2, 0, 5, lean)
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 4), greens[i % greens.length])
    leaf.scale.set(0.95, 0.1, 1.25)
    leaf.position.set(0, len + 0.02, 0)
    leaf.rotation.z = tilt * 0.8 + 0.15
    leaf.rotation.y = 0.3
    leaf.castShadow = true
    leaf.receiveShadow = true
    lean.add(leaf)
    // little notch "holes" feel: two tiny dark slits are overkill, keep silhouette clean
    leaves.push(pivot)
  }
  // central upright leaf
  const mid = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), greens[0])
  mid.scale.set(0.5, 1.4, 0.15)
  mid.position.set(0, 0.85, 0)
  mid.castShadow = true
  k.group.add(mid)
  k.cyl(0.015, 0.02, 0.4, stem, 0, 0.66, 0, 5)

  // fireflies
  const flies: { g: THREE.Group; r: number; sp: number; ph: number; h: number }[] = []
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Group()
    k.group.add(g)
    const core = k.sphere(0.04, fireflyMat, 0, 0, 0, 10, 8, g)
    core.castShadow = false
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), haloMat)
    g.add(halo)
    flies.push({ g, r: 0.62 + i * 0.12, sp: 0.55 + i * 0.22, ph: i * 3.1, h: 0.95 + i * 0.2 })
  }

  return {
    group: k.group,
    lightFlicker: 1,
    setDim: k.setDim,
    animate: (t) => {
      leaves.forEach((p, i) => {
        p.rotation.x = Math.sin(t * 0.9 + i * 1.3) * 0.035
      })
      mid.rotation.z = Math.sin(t * 0.8) * 0.05
      flies.forEach((f, i) => {
        const a = t * f.sp + f.ph
        f.g.position.set(Math.cos(a) * f.r, f.h + Math.sin(t * 1.3 + f.ph) * 0.12, Math.sin(a) * f.r)
        const pulse = 0.65 + 0.35 * Math.sin(t * 3 + i * 2)
        f.g.scale.setScalar(0.8 + pulse * 0.4)
      })
    },
  }
}

const BUILDERS: Record<SoundId, () => SoundModel> = {
  rain: buildRain,
  fireplace: buildFireplace,
  vinyl: buildVinyl,
  cafe: buildCafe,
  keyboard: buildKeyboard,
  crickets: buildCrickets,
}

export function buildSoundModel(id: SoundId): SoundModel {
  return BUILDERS[id]()
}






