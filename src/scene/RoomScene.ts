import * as THREE from 'three'
import { buildRoom, type Room } from './roomProps'
import { inkUniforms, setInkResolution } from './ink'
import { buildSoundModel, type SoundModel } from './soundModels'
import {
  SOUND_IDS,
  SOUND_META,
  type ObjectStates,
  type RoomTheme,
  type SceneCallbacks,
  type SoundId,
} from '../types'

const BOUND = 3.3
const EXCLUSION = 1.1
const LIFT_Y = 0.45
const CLICK_PX = 5

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

/** Keep an (x,z) inside the room and outside the desk exclusion circle. */
export function constrainToRoom(x: number, z: number): [number, number] {
  x = clamp(x, -BOUND, BOUND)
  z = clamp(z, -BOUND, BOUND)
  const d = Math.hypot(x, z)
  if (d < EXCLUSION) {
    if (d < 1e-4) return [0, EXCLUSION]
    const k = EXCLUSION / d
    return [x * k, z * k]
  }
  return [x, z]
}

function radialTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.55, 'rgba(255,255,255,0.55)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

interface Obj {
  id: SoundId
  model: SoundModel
  anchor: THREE.Group
  body: THREE.Group
  proxy: THREE.Mesh
  accent: THREE.Color
  shadow: THREE.Mesh
  glow: THREE.Mesh
  ring: THREE.Mesh
  ripples: THREE.Mesh[]

  active: boolean
  muted: boolean
  volume: number
  applied: { x: number; z: number; volume: number; muted: boolean; active: boolean }

  x: number
  z: number
  tx: number
  tz: number
  y: number
  vy: number
  s: number
  vs: number
  q: number
  vq: number
  dim: number
  lastDim: number
  vol: number
  clock: number
  anim: number
  rippleFade: number
  lightFade: number
  hover: number
  lifted: boolean
  tiltX: number
  tiltZ: number
  /** 0..1 flash on scroll-resize: brightens rings */
  pulse: number
}

interface ThemeColors {
  skyTop: THREE.Color
  skyBottom: THREE.Color
  hemiSky: THREE.Color
  hemiGround: THREE.Color
  sun: THREE.Color
  lamp: THREE.Color
  floor: THREE.Color
  wall: THREE.Color
  hemiIntensity: number
  sunIntensity: number
  lampIntensity: number
  exposure: number
}

const makeColors = (t: RoomTheme): ThemeColors => ({
  skyTop: new THREE.Color(t.skyTop),
  skyBottom: new THREE.Color(t.skyBottom),
  hemiSky: new THREE.Color(t.hemiSky),
  hemiGround: new THREE.Color(t.hemiGround),
  sun: new THREE.Color(t.sunColor),
  lamp: new THREE.Color(t.lampColor),
  floor: new THREE.Color(t.floor),
  wall: new THREE.Color(t.wall),
  hemiIntensity: t.hemiIntensity,
  sunIntensity: t.sunIntensity,
  lampIntensity: t.lampIntensity,
  exposure: t.exposure,
})

export class RoomScene {
  private container: HTMLElement
  private cb: SceneCallbacks
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100)
  private room: Room
  private hemi: THREE.HemisphereLight
  private sun: THREE.DirectionalLight
  private objs = new Map<SoundId, Obj>()
  private glowTex = radialTexture()

  private raycaster = new THREE.Raycaster()
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  private ndc = new THREE.Vector2()
  private tmpV = new THREE.Vector3()
  private hit = new THREE.Vector3()

  private ts = 0
  private pointerIn = false
  private pnx = 0
  private pny = 0
  private px = 0
  private py = 0

  private drag: { id: SoundId; sx: number; sy: number; offX: number; offZ: number; active: boolean; pointerId: number } | null = null
  private hoveredId: SoundId | null = null
  private lastHover: { id: SoundId; vol: number; muted: boolean; sx: number; sy: number } | null = null

  private cur: ThemeColors
  private tgt: ThemeColors
  private lastBg = ''

  private raf = 0
  private last = performance.now()
  private time = 0
  private ro: ResizeObserver
  private disposed = false

  constructor(container: HTMLElement, cb: SceneCallbacks, theme: RoomTheme) {
    this.container = container
    this.cb = cb

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    const r = this.renderer
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    r.setClearColor(0x000000, 0)
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFSoftShadowMap
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = theme.exposure
    r.domElement.style.display = 'block'
    r.domElement.style.touchAction = 'none'
    r.domElement.style.outline = 'none'
    container.appendChild(r.domElement)

    this.cur = makeColors(theme)
    this.tgt = makeColors(theme)

    this.camera.position.set(10, 10, 10)
    this.camera.lookAt(0, 0.8, 0)

    this.hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, theme.hemiIntensity)
    this.scene.add(this.hemi)
    this.sun = new THREE.DirectionalLight(theme.sunColor, theme.sunIntensity)
    this.sun.position.set(6, 11, 5)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    const sc = this.sun.shadow.camera
    sc.left = -7.5
    sc.right = 7.5
    sc.top = 7.5
    sc.bottom = -7.5
    sc.near = 1
    sc.far = 30
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.03
    this.scene.add(this.sun)

    this.room = buildRoom()
    this.scene.add(this.room.group)

    SOUND_IDS.forEach((id) => this.createObject(id))

    // Compile every shader variant while everything is visible, then hide inactive objects.
    this.updateTheme(1, true)
    r.compile(this.scene, this.camera)
    this.objs.forEach((o) => {
      o.s = 0
      o.anchor.visible = false
    })

    const el = r.domElement
    el.addEventListener('pointerdown', this.onDown)
    el.addEventListener('pointermove', this.onMove)
    el.addEventListener('pointerup', this.onUp)
    el.addEventListener('pointercancel', this.onCancel)
    el.addEventListener('pointerleave', this.onLeave)
    el.addEventListener('wheel', this.onWheel, { passive: false })

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(container)
    this.resize()

    this.raf = requestAnimationFrame(this.loop)
  }

  /* ------------------------------------------------------------------ */
  /* construction                                                        */
  /* ------------------------------------------------------------------ */

  private createObject(id: SoundId) {
    const model = buildSoundModel(id)
    const accent = new THREE.Color(SOUND_META[id].accent)
    const anchor = new THREE.Group()
    const body = new THREE.Group()
    anchor.add(body)
    model.group.rotation.y = Math.PI / 4 // face the camera
    body.add(model.group)
    this.scene.add(anchor)

    if (model.light) this.scene.add(model.light)

    const proxy = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.5, 10), new THREE.MeshBasicMaterial({ visible: false }))
    proxy.position.y = 0.7
    proxy.userData.id = id
    body.add(proxy)

    const decal = (geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, map: THREE.Texture | null, y: number, order: number) => {
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
      )
      m.rotation.x = -Math.PI / 2
      m.position.y = y
      m.renderOrder = order
      anchor.add(m)
      return m
    }
    const shadow = decal(new THREE.CircleGeometry(0.75, 28), 0x000000, this.glowTex, 0.015, 1)
    const glow = decal(new THREE.CircleGeometry(1, 40), accent, this.glowTex, 0.02, 2)
    const ring = decal(new THREE.RingGeometry(0.9, 1, 56), accent, null, 0.025, 3)
    const ripples = [0, 1].map(() => decal(new THREE.RingGeometry(0.94, 1, 72), accent, null, 0.02, 2))

    const o: Obj = {
      id,
      model,
      anchor,
      body,
      proxy,
      accent,
      shadow,
      glow,
      ring,
      ripples,
      active: false,
      muted: false,
      volume: 0.6,
      applied: { x: 0, z: 0, volume: 0.6, muted: false, active: false },
      x: 0,
      z: 2,
      tx: 0,
      tz: 2,
      y: 0,
      vy: 0,
      s: 1,
      vs: 0,
      q: 0,
      vq: 0,
      dim: 0,
      lastDim: 0,
      vol: 0.6,
      clock: Math.random() * 10,
      anim: 1,
      rippleFade: 0,
      lightFade: 0,
      hover: 0,
      lifted: false,
      tiltX: 0,
      tiltZ: 0,
      pulse: 0,
    }
    this.objs.set(id, o)
  }

  /* ------------------------------------------------------------------ */
  /* public API                                                          */
  /* ------------------------------------------------------------------ */

  /** Push React state into the scene. Only changed fields are applied, so user gestures are never overwritten by stale echoes. */
  apply(states: ObjectStates) {
    for (const id of SOUND_IDS) {
      const st = states[id]
      const o = this.objs.get(id)
      if (!st || !o) continue
      const a = o.applied
      if (st.active !== a.active) {
        a.active = st.active
        o.active = st.active
        if (st.active) {
          // pop in where it belongs instead of gliding from a stale spot
          const [cx, cz] = constrainToRoom(st.x, st.z)
          o.x = o.tx = cx
          o.z = o.tz = cz
          a.x = st.x
          a.z = st.z
          o.s = 0
          o.vs = 0
          o.q = 0.25
          o.clock = Math.random() * 10
        }
      }
      if (st.muted !== a.muted) {
        a.muted = st.muted
        o.muted = st.muted
      }
      if (st.volume !== a.volume) {
        a.volume = st.volume
        o.volume = st.volume
      }
      if (st.x !== a.x || st.z !== a.z) {
        a.x = st.x
        a.z = st.z
        if (!(this.drag && this.drag.id === id && this.drag.active)) {
          const [cx, cz] = constrainToRoom(st.x, st.z)
          o.tx = cx
          o.tz = cz
        }
      }
    }
  }

  setTheme(theme: RoomTheme) {
    this.tgt = makeColors(theme)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    const el = this.renderer.domElement
    el.removeEventListener('pointerdown', this.onDown)
    el.removeEventListener('pointermove', this.onMove)
    el.removeEventListener('pointerup', this.onUp)
    el.removeEventListener('pointercancel', this.onCancel)
    el.removeEventListener('pointerleave', this.onLeave)
    el.removeEventListener('wheel', this.onWheel)
    this.scene.traverse((obj) => {
      const m = obj as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
      else mat?.dispose()
    })
    this.glowTex.dispose()
    this.renderer.dispose()
    el.remove()
  }

  /* ------------------------------------------------------------------ */
  /* sizing                                                              */
  /* ------------------------------------------------------------------ */

  private resize() {
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    this.renderer.setSize(w, h)
    setInkResolution(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio())
    const aspect = w / h
    this.camera.aspect = aspect
    // keep the whole diorama in frame at any aspect ratio (FOV stays 30)
    this.camera.zoom = Math.min(0.72, 0.62 * aspect)
    this.camera.updateProjectionMatrix()
  }

  /* ------------------------------------------------------------------ */
  /* input                                                               */
  /* ------------------------------------------------------------------ */

  private setNdc(e: { clientX: number; clientY: number }) {
    const rect = this.renderer.domElement.getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width
    const y = (e.clientY - rect.top) / rect.height
    this.ndc.set(x * 2 - 1, -(y * 2 - 1))
    this.pnx = this.ndc.x
    this.pny = this.ndc.y
  }

  private pick(): SoundId | null {
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const proxies: THREE.Object3D[] = []
    this.objs.forEach((o) => {
      if (o.active && o.s > 0.2) proxies.push(o.proxy)
    })
    if (!proxies.length) return null
    const hits = this.raycaster.intersectObjects(proxies, false)
    return hits.length ? (hits[0].object.userData.id as SoundId) : null
  }

  private floorPoint(): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.ndc, this.camera)
    return this.raycaster.ray.intersectPlane(this.plane, this.hit)
  }

  private updateCursor() {
    const el = this.renderer.domElement
    if (this.drag?.active) el.style.cursor = 'grabbing'
    else if (this.hoveredId) el.style.cursor = 'grab'
    else el.style.cursor = 'default'
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    this.pointerIn = true
    this.setNdc(e)
    const id = this.pick()
    if (!id) return
    const o = this.objs.get(id)!
    const p = this.floorPoint()
    this.drag = {
      id,
      sx: e.clientX,
      sy: e.clientY,
      offX: p ? o.x - p.x : 0,
      offZ: p ? o.z - p.z : 0,
      active: false,
      pointerId: e.pointerId,
    }
    this.hoveredId = id
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    this.updateCursor()
  }

  private onMove = (e: PointerEvent) => {
    this.pointerIn = true
    this.setNdc(e)
    const d = this.drag
    if (d) {
      const o = this.objs.get(d.id)!
      if (!d.active && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) >= CLICK_PX) {
        d.active = true
        o.lifted = true
        o.q = 0.16 // little stretch as it is picked up
        this.updateCursor()
      }
      if (d.active) {
        const p = this.floorPoint()
        if (p) {
          const [cx, cz] = constrainToRoom(p.x + d.offX, p.z + d.offZ)
          o.tx = cx
          o.tz = cz
        }
      }
      return
    }
    this.hoveredId = this.pick()
    this.updateCursor()
  }

  private finishDrag(click: boolean) {
    const d = this.drag
    if (!d) return
    const o = this.objs.get(d.id)!
    this.drag = null
    try {
      this.renderer.domElement.releasePointerCapture(d.pointerId)
    } catch {
      /* ignore */
    }
    if (d.active) {
      o.lifted = false
      o.applied.x = o.tx
      o.applied.z = o.tz
      this.cb.onObjectChange(d.id, { x: o.tx, z: o.tz })
    } else if (click) {
      o.muted = !o.muted
      o.applied.muted = o.muted
      o.q = o.muted ? -0.2 : 0.2
      this.cb.onObjectChange(d.id, { muted: o.muted })
    }
    this.hoveredId = this.pick()
    this.updateCursor()
  }

  private onUp = (e: PointerEvent) => {
    this.setNdc(e)
    this.finishDrag(true)
  }

  private onCancel = () => this.finishDrag(false)

  private onLeave = () => {
    this.pointerIn = false
    if (!this.drag) {
      this.hoveredId = null
      this.updateCursor()
    }
  }

  private onWheel = (e: WheelEvent) => {
    this.setNdc(e)
    const id = this.drag?.id ?? this.pick()
    if (!id) return
    e.preventDefault()
    const o = this.objs.get(id)!
    let dy = e.deltaY
    if (e.deltaMode === 1) dy *= 16
    else if (e.deltaMode === 2) dy *= 100
    dy = clamp(dy, -120, 120)
    const v = clamp(o.volume - dy * 0.0009, 0.1, 1)
    if (v === o.volume) return
    // snappy elastic kick on top of the scale spring + bright ring flash
    o.vs += (v - o.volume) * 1.3 * 260
    o.pulse = 1
    o.volume = v
    o.applied.volume = v
    this.hoveredId = id
    this.cb.onObjectChange(id, { volume: v })
  }

  /* ------------------------------------------------------------------ */
  /* frame                                                               */
  /* ------------------------------------------------------------------ */

  private loop = (now: number) => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(0.05, Math.max(0.0001, (now - this.last) / 1000))
    this.last = now
    this.time += dt
    // 12fps stop-motion clock (Spider-Verse boil) for ink, flames, rain, wobble
    this.ts = Math.floor(this.time * 12) / 12
    inkUniforms.uTime.value = this.ts
    try {
      this.step(dt)
      this.renderer.render(this.scene, this.camera)
    } catch (err) {
      // never let one bad frame kill the loop
      console.error('RoomScene frame error', err)
    }
  }

  private step(dt: number) {
    this.updateTheme(dt, false)
    this.room.update(this.time, this.ts)
    this.updateCamera(dt)
    this.objs.forEach((o) => this.stepObject(o, dt))
    this.emitHover()
  }

  private updateCamera(dt: number) {
    const dragging = !!this.drag?.active
    const tx = dragging || !this.pointerIn ? 0 : this.pnx
    const ty = dragging || !this.pointerIn ? 0 : this.pny
    const k = damp(2.5, dt)
    this.px += (tx - this.px) * k
    this.py += (ty - this.py) * k
    const sway = 0.4
    // right vector of the iso view is (1,0,-1)/sqrt2
    const rx = this.px * sway * Math.SQRT1_2
    this.camera.position.set(10 + rx, 10 + this.py * sway * 0.75, 10 - rx)
    this.camera.lookAt(0, 0.8, 0)
  }

  private updateTheme(dt: number, snap: boolean) {
    const k = snap ? 1 : damp(2.2, dt)
    const c = this.cur
    const t = this.tgt
    c.skyTop.lerp(t.skyTop, k)
    c.skyBottom.lerp(t.skyBottom, k)
    c.hemiSky.lerp(t.hemiSky, k)
    c.hemiGround.lerp(t.hemiGround, k)
    c.sun.lerp(t.sun, k)
    c.lamp.lerp(t.lamp, k)
    c.floor.lerp(t.floor, k)
    c.wall.lerp(t.wall, k)
    c.hemiIntensity += (t.hemiIntensity - c.hemiIntensity) * k
    c.sunIntensity += (t.sunIntensity - c.sunIntensity) * k
    c.lampIntensity += (t.lampIntensity - c.lampIntensity) * k
    c.exposure += (t.exposure - c.exposure) * k

    this.hemi.color.copy(c.hemiSky)
    this.hemi.groundColor.copy(c.hemiGround)
    this.hemi.intensity = c.hemiIntensity
    this.sun.color.copy(c.sun)
    this.sun.intensity = c.sunIntensity
    this.room.lamp.color.copy(c.lamp)
    this.room.lamp.intensity = c.lampIntensity * (0.97 + Math.sin(this.time * 7.3) * 0.015 + Math.sin(this.time * 2.1) * 0.015)
    this.room.lampBulb.emissive.copy(c.lamp)
    this.room.floorMat.color.copy(c.floor)
    this.room.wallMat.color.copy(c.wall)
    this.renderer.toneMappingExposure = c.exposure
    // window light shaft / floor pool take the sun colour; desk pool takes the lamp colour
    const night = 1 - THREE.MathUtils.clamp(c.sunIntensity / 1.5, 0, 1) * 0.5
    this.room.fxSun.forEach((m) => m.color.copy(c.sun))
    this.room.fxLamp.forEach((m) => m.color.copy(c.lamp))
    this.room.windowMat.emissive.copy(c.skyBottom).lerp(c.sun, 0.35)
    this.room.windowMat.emissiveIntensity = 0.8 * night + 0.3

    const bg = `linear-gradient(180deg, #${c.skyTop.getHexString()} 0%, #${c.skyBottom.getHexString()} 100%)`
    if (bg !== this.lastBg) {
      this.lastBg = bg
      this.container.style.background = bg
    }
  }

  private stepObject(o: Obj, dt: number) {
    const dragging = this.drag?.id === o.id && this.drag.active

    // target scale ties physical size to volume
    const baseScale = 0.55 + o.volume * 1.3
    const ts = !o.active ? 0 : o.muted ? baseScale * 0.84 : baseScale

    // spring: bouncy pop-in / resize
    const fs = (ts - o.s) * 190 - o.vs * 9.5
    o.vs += fs * dt
    o.s += o.vs * dt
    if (!o.active && o.s < 0.003 && Math.abs(o.vs) < 0.05) {
      o.s = 0
      o.vs = 0
    }
    o.anchor.visible = o.s > 0.002 || o.active
    if (!o.anchor.visible) {
      o.rippleFade = 0
      o.lightFade = 0
      if (o.model.light) o.model.light.intensity = 0
      this.setDecalOpacity(o, 0)
      return
    }
    const sSafe = Math.max(0.001, o.s)

    // position (lerp). Fast while dragging, gentle glide for presets.
    const prevX = o.x
    const prevZ = o.z
    const rate = dragging ? 18 : 5.5
    const kp = damp(rate, dt)
    o.x += (o.tx - o.x) * kp
    o.z += (o.tz - o.z) * kp

    // lift / bounce
    const tyLift = o.lifted ? LIFT_Y : 0
    o.vy += ((tyLift - o.y) * 230 - o.vy * 17) * dt
    o.y += o.vy * dt
    if (o.y < 0) {
      const impact = -o.vy
      o.y = 0
      o.vy = impact > 0.3 ? impact * 0.3 : 0
      if (impact > 0.6) o.q = -Math.min(0.32, impact * 0.12)
    }

    // squash & stretch spring
    o.vq += (-o.q * 260 - o.vq * 11) * dt
    o.q += o.vq * dt

    // tilt toward the direction of motion
    const vx = (o.x - prevX) / dt
    const vz = (o.z - prevZ) / dt
    const tiltTz = clamp(-vx * 0.09, -0.4, 0.4)
    const tiltTx = clamp(vz * 0.09, -0.4, 0.4)
    const kt = damp(10, dt)
    o.tiltZ += (tiltTz - o.tiltZ) * kt
    o.tiltX += (tiltTx - o.tiltX) * kt

    o.anchor.position.set(o.x, 0, o.z)
    o.body.position.y = o.y
    o.body.rotation.set(o.tiltX, 0, o.tiltZ)
    const sxz = sSafe * (1 - o.q * 0.5)
    o.body.scale.set(sxz, sSafe * (1 + o.q), sxz)

    // dim / idle animation clock (frozen when muted)
    const wantDim = o.muted ? 1 : 0
    o.dim += (wantDim - o.dim) * damp(8, dt)
    if (Math.abs(o.dim - o.lastDim) > 0.002) {
      o.lastDim = o.dim
      o.model.setDim(o.dim)
    }
    o.anim += ((o.muted ? 0 : 1) - o.anim) * damp(6, dt)
    o.clock += dt * o.anim
    o.pulse = Math.max(0, o.pulse - dt * 2.2)
    // energy 0..1 drives particle count/size (volume, faded by mute + pop-in)
    const energy = Math.min(1, o.vol * (0.35 + 0.65 * Math.min(1, o.s))) * (1 - o.dim)
    o.model.animate(o.clock, Math.floor(o.clock * 12) / 12, energy)

    // visual volume follows the target smoothly
    o.vol += (o.volume - o.vol) * damp(9, dt)

    // light (fireplace)
    const light = o.model.light
    if (light && o.model.lightLocal) {
      o.lightFade += ((o.active && !o.muted ? 1 : 0) - o.lightFade) * damp(6, dt)
      this.tmpV.copy(o.model.lightLocal)
      o.model.group.localToWorld(this.tmpV)
      light.position.copy(this.tmpV)
      light.intensity = 5.5 * o.model.lightFlicker * o.lightFade * (0.35 + Math.min(1, o.s) * 0.8)
    }

    // hover + decals
    const wantHover = this.hoveredId === o.id && o.active ? 1 : 0
    o.hover += (wantHover - o.hover) * damp(12, dt)
    o.rippleFade += ((o.active && !o.muted ? 1 : 0) - o.rippleFade) * damp(6, dt)
    this.updateDecals(o)

    if (o.active) this.cb.onFrame(o.id, o.x, o.z, o.volume, o.muted)
  }

  private setDecalOpacity(o: Obj, v: number) {
    ;(o.shadow.material as THREE.MeshBasicMaterial).opacity = v
    ;(o.glow.material as THREE.MeshBasicMaterial).opacity = v
    ;(o.ring.material as THREE.MeshBasicMaterial).opacity = v
    o.ripples.forEach((r) => ((r.material as THREE.MeshBasicMaterial).opacity = v))
    o.ripples.forEach((r) => (r.visible = v > 0.002))
  }

  private updateDecals(o: Obj) {
    const s = Math.min(o.s, 2.2)
    const lift = clamp(o.y / LIFT_Y, 0, 1.3)

    // contact shadow
    const sh = o.shadow
    sh.scale.setScalar(Math.max(0.01, s * (1 + lift * 0.35)))
    ;(sh.material as THREE.MeshBasicMaterial).opacity = (0.1 + lift * 0.4) * Math.min(1, o.s * 2)

    // hover glow ring
    const rr = 0.62 * s + 0.12
    o.ring.scale.setScalar(rr)
    o.glow.scale.setScalar(rr * 1.25)
    ;(o.ring.material as THREE.MeshBasicMaterial).opacity = o.hover * 0.9
    ;(o.glow.material as THREE.MeshBasicMaterial).opacity = o.hover * 0.45
    o.ring.visible = o.glow.visible = o.hover > 0.01

    // soundwave ripples
    const maxR = 0.7 + o.vol * 2.4
    const minR = 0.3 + s * 0.3
    o.ripples.forEach((rp, i) => {
      const p = (((o.clock / 3.2 + i * 0.5) % 1) + 1) % 1
      const r = minR + p * (maxR - minR)
      const a = Math.min(1, Math.pow(1 - p, 1.8) * (0.2 + 0.45 * o.vol) * (1 + o.pulse * 1.8) * o.rippleFade * Math.min(1, p * 8))
      rp.scale.setScalar(Math.max(0.01, r))
      ;(rp.material as THREE.MeshBasicMaterial).opacity = a
      rp.visible = a > 0.003
    })
  }

  private emitHover() {
    const id = this.drag?.id ?? this.hoveredId
    const o = id ? this.objs.get(id) : undefined
    if (!id || !o || !o.active || o.s < 0.1) {
      if (this.lastHover) {
        this.lastHover = null
        this.cb.onHover(null)
      }
      return
    }
    this.tmpV.set(o.x, o.y + 1.25 * o.s + 0.15, o.z).project(this.camera)
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    const sx = (this.tmpV.x * 0.5 + 0.5) * w
    const sy = (-this.tmpV.y * 0.5 + 0.5) * h
    const l = this.lastHover
    if (l && l.id === id && l.muted === o.muted && Math.abs(l.vol - o.volume) < 1e-4 && Math.abs(l.sx - sx) < 0.5 && Math.abs(l.sy - sy) < 0.5) return
    this.lastHover = { id, vol: o.volume, muted: o.muted, sx, sy }
    this.cb.onHover({ id, volume: o.volume, muted: o.muted, sx, sy })
  }
}


