import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { addEdges, autoOutline, softCircleTexture, toonMat } from './ink'

export interface Room {
  group: THREE.Group
  floorMat: THREE.MeshToonMaterial
  wallMat: THREE.MeshToonMaterial
  lamp: THREE.PointLight
  lampBulb: THREE.MeshToonMaterial
  screen: THREE.MeshToonMaterial
  /** sun-tinted light shaft + floor pool materials */
  fxSun: THREE.MeshBasicMaterial[]
  /** lamp-tinted pool on the desk */
  fxLamp: THREE.MeshBasicMaterial[]
  windowMat: THREE.MeshToonMaterial
  /** t = smooth clock, ts = 12fps stepped clock */
  update: (t: number, ts: number) => void
}

const std = (color: THREE.ColorRepresentation, _rough = 0.75, extra: THREE.MeshToonMaterialParameters = {}) => toonMat(color, extra)

function woodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 512, 512)
  const planks = 8
  const w = 512 / planks
  let seed = 7
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < planks; i++) {
    const shade = 0.9 + r() * 0.1
    g.fillStyle = `rgba(110,70,30,${(1 - shade) * 1.6})`
    g.fillRect(i * w, 0, w, 512)
    // butt joints
    const j = 120 + r() * 280
    g.fillStyle = 'rgba(80,50,25,0.22)'
    g.fillRect(i * w, j, w, 2)
    // grain
    for (let n = 0; n < 7; n++) {
      g.fillStyle = `rgba(110,70,30,${0.04 + r() * 0.05})`
      g.fillRect(i * w + r() * w, 0, 1 + r() * 1.5, 512)
    }
  }
  g.fillStyle = 'rgba(80,50,25,0.4)'
  for (let i = 0; i <= planks; i++) g.fillRect(i * w - 1, 0, 2, 512)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function screenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 160
  const g = c.getContext('2d')!
  g.fillStyle = '#16203a'
  g.fillRect(0, 0, 256, 160)
  const cols = ['#7dd3fc', '#f9a8d4', '#a7f3d0', '#fde68a', '#c4b5fd']
  let seed = 3
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  let y = 14
  while (y < 148) {
    const indent = Math.floor(r() * 3) * 18
    let x = 14 + indent
    const segs = 1 + Math.floor(r() * 3)
    for (let s = 0; s < segs; s++) {
      const len = 20 + r() * 60
      g.fillStyle = cols[Math.floor(r() * cols.length)]
      g.fillRect(x, y, len, 7)
      x += len + 8
    }
    y += 16
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function buildRoom(): Room {
  const group = new THREE.Group()
  const add = <T extends THREE.Object3D>(o: T, parent: THREE.Object3D = group) => {
    parent.add(o)
    return o
  }
  const rbox = (w: number, h: number, d: number, r: number, mat: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)), mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    return add(m, parent)
  }
  const cyl = (rt: number, rb: number, h: number, mat: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D, seg = 20) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    return add(m, parent)
  }
  const ball = (r: number, mat: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    return add(m, parent)
  }
  /** capsule spanning two points */
  const limb = (a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material) => {
    const len = a.distanceTo(b)
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.001, len - radius * 2), 6, 12), mat)
    m.position.copy(a).add(b).multiplyScalar(0.5)
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
    m.castShadow = true
    m.receiveShadow = true
    return add(m)
  }

  /* ---------------- island: slab + floor + walls ---------------- */
  const floorMat = std('#D9B382', 0.8, { map: woodTexture() })
  const slabMat = std('#8C6239', 0.9)
  const wallMat = std('#e8dcc6', 0.95)
  const trimMat = std('#f6efe2', 0.8)

  rbox(8.5, 0.62, 8.5, 0.12, slabMat, 0, -0.55, 0)
  rbox(8, 0.24, 8, 0.06, floorMat, 0, -0.12, 0)

  const wallL = rbox(0.25, 4.2, 8.25, 0.04, wallMat, -4.125, 2.1, -0.125)
  const wallB = rbox(8, 4.2, 0.25, 0.04, wallMat, 0, 2.1, -4.125)
  wallL.castShadow = false
  wallB.castShadow = false
  rbox(0.07, 0.26, 8, 0.02, trimMat, -3.96, 0.13, 0)
  rbox(8, 0.26, 0.07, 0.02, trimMat, 0, 0.13, -3.96)
  // wall caps
  rbox(0.33, 0.1, 8.33, 0.03, slabMat, -4.125, 4.22, -0.125)
  rbox(8.08, 0.1, 0.33, 0.03, slabMat, 0, 4.22, -4.125)

  // picture frames
  const frameMat = std('#a8713f')
  const artA = std('#fcd5b5', 0.9, { emissive: '#fcd5b5', emissiveIntensity: 0.12 })
  const artB = std('#b8d8c8', 0.9, { emissive: '#b8d8c8', emissiveIntensity: 0.12 })
  const hill = std('#f08a7e', 0.9)
  rbox(1.2, 0.85, 0.06, 0.02, frameMat, -1.6, 2.6, -3.94)
  rbox(1.04, 0.69, 0.02, 0.01, artA, -1.6, 2.6, -3.91)
  const sun = new THREE.Mesh(new THREE.CircleGeometry(0.14, 20), hill)
  sun.position.set(-1.45, 2.72, -3.895)
  add(sun)
  const frame2 = new THREE.Group()
  frame2.position.set(-3.94, 2.5, 1.3)
  frame2.rotation.y = Math.PI / 2
  add(frame2)
  rbox(0.8, 1.0, 0.06, 0.02, frameMat, 0, 0, 0, frame2)
  rbox(0.66, 0.86, 0.02, 0.01, artB, 0, 0, 0.03, frame2)
  const leafArt = new THREE.Mesh(new THREE.CircleGeometry(0.2, 6), std('#5aa57a', 0.9))
  leafArt.position.set(0, 0, 0.045)
  frame2.add(leafArt)

  // string lights
  const bulbMat = std('#fff1c1', 0.4, { emissive: '#ffd27a', emissiveIntensity: 1.6 })
  const bulbs: THREE.Mesh[] = []
  for (let i = 0; i < 9; i++) {
    const u = i / 8
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), bulbMat)
    m.position.set(-3.6 + u * 7.2, 3.95 - Math.sin(u * Math.PI) * 0.28, -3.88)
    add(m)
    bulbs.push(m)
  }
  const wirePts = Array.from({ length: 25 }, (_, i) => {
    const u = i / 24
    return new THREE.Vector3(-3.6 + u * 7.2, 3.95 - Math.sin(u * Math.PI) * 0.28 + 0.05, -3.88)
  })
  add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePts), 48, 0.008, 4), std('#3a3030')))

  /* ---------------- rug ---------------- */
  cyl(1.9, 1.9, 0.012, std('#e9a99f', 0.95), 0, 0.006, 0.1, undefined, 48).castShadow = false
  cyl(1.45, 1.45, 0.014, std('#f6d6c5', 0.95), 0, 0.007, 0.1, undefined, 48).castShadow = false

  /* ---------------- desk ---------------- */
  const deskWood = std('#c98f58')
  const deskDark = std('#a8713f')
  rbox(1.5, 0.08, 0.7, 0.03, deskWood, 0, 0.75, -0.55)
  for (const sx of [-1, 1]) {
    rbox(0.08, 0.72, 0.62, 0.02, deskDark, sx * 0.67, 0.36, -0.55)
  }
  rbox(1.26, 0.28, 0.04, 0.015, deskDark, 0, 0.55, -0.85)
  rbox(0.4, 0.22, 0.5, 0.02, deskDark, 0.4, 0.58, -0.55)
  ball(0.025, std('#fbbf24', 0.4), 0.4, 0.58, -0.28)

  // laptop
  const laptopMat = std('#d9dee6', 0.4)
  rbox(0.52, 0.025, 0.36, 0.012, laptopMat, 0, 0.8, -0.45)
  const lid = new THREE.Group()
  lid.position.set(0, 0.815, -0.62)
  lid.rotation.x = -0.32
  add(lid)
  rbox(0.52, 0.36, 0.018, 0.012, laptopMat, 0, 0.18, 0, lid)
  const screen = std('#ffffff', 0.3, { map: screenTexture(), emissive: '#ffffff', emissiveIntensity: 1.0 })
  screen.emissiveMap = screen.map
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.3), screen)
  disp.position.set(0, 0.18, 0.0105)
  lid.add(disp)

  // mug
  const mugMat = std('#fff7ed', 0.35)
  cyl(0.055, 0.05, 0.1, mugMat, 0.52, 0.84, -0.35)
  cyl(0.046, 0.046, 0.005, std('#5a3720', 0.3), 0.52, 0.892, -0.35)
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.01, 6, 12), mugMat)
  handle.position.set(0.58, 0.84, -0.35)
  add(handle)

  // lamp
  const lampMat = std('#f4a261', 0.5)
  const lampBulb = std('#fff1c1', 0.4, { emissive: '#ffd27a', emissiveIntensity: 2 })
  cyl(0.085, 0.095, 0.03, lampMat, -0.6, 0.805, -0.7)
  limb(new THREE.Vector3(-0.6, 0.82, -0.7), new THREE.Vector3(-0.54, 1.12, -0.62), 0.012, lampMat)
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.17, 20, 1, true), std('#f9b872', 0.6, { side: THREE.DoubleSide }))
  shade.position.set(-0.52, 1.17, -0.6)
  shade.castShadow = true
  add(shade)
  ball(0.045, lampBulb, -0.52, 1.1, -0.6).castShadow = false
  const lamp = new THREE.PointLight('#ffb347', 8, 7, 2)
  lamp.position.set(-0.52, 1.08, -0.55)
  add(lamp)

  /* ---------------- chair ---------------- */
  const chairMat = std('#3aa6a0', 0.7)
  const chairDark = std('#2b7f7a', 0.7)
  const metal = std('#6b7280', 0.4)
  cyl(0.04, 0.04, 0.4, metal, 0, 0.28, 0.5)
  rbox(0.58, 0.1, 0.54, 0.05, chairMat, 0, 0.5, 0.5)
  const back = rbox(0.54, 0.52, 0.08, 0.04, chairMat, 0, 0.86, 0.8)
  back.rotation.x = 0.12
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    const leg = rbox(0.04, 0.035, 0.3, 0.012, chairDark, Math.sin(a) * 0.15, 0.1, 0.5 + Math.cos(a) * 0.15)
    leg.rotation.y = a
    ball(0.03, metal, Math.sin(a) * 0.3, 0.04, 0.5 + Math.cos(a) * 0.3)
  }

  /* ---------------- character (faces -z toward the desk) ---------------- */
  const skin = std('#f2c9a0', 0.7)
  const hoodie = std('#fb7185', 0.8)
  const pants = std('#475569', 0.85)
  const hair = std('#3b2a20', 0.8)
  const shoes = std('#f8fafc', 0.7)
  const cupMat = std('#fbbf24', 0.5, { emissive: '#fbbf24', emissiveIntensity: 0.25 })
  const padMat = std('#4b5563', 0.9)

  const person = new THREE.Group()
  add(person)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.34, 8, 16), hoodie)
  torso.position.set(0, 0.98, 0.5)
  torso.rotation.x = -0.1
  torso.scale.set(1.05, 1, 0.85)
  torso.castShadow = true
  person.add(torso)
  const head = new THREE.Group()
  head.position.set(0, 1.46, 0.46)
  person.add(head)
  ball(0.21, skin, 0, 0, 0, head)
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.225, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), hair)
  hairCap.position.set(0, 0.01, 0.025)
  hairCap.rotation.x = 0.12
  hairCap.castShadow = true
  head.add(hairCap)
  ball(0.028, std('#2b2b2b'), -0.075, 0.0, -0.195, head)
  ball(0.028, std('#2b2b2b'), 0.075, 0.0, -0.195, head)
  ball(0.03, std('#fda4af'), -0.13, -0.05, -0.16, head).scale.set(1, 0.6, 0.4)
  ball(0.03, std('#fda4af'), 0.13, -0.05, -0.16, head).scale.set(1, 0.6, 0.4)
  // chunky headphones
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.028, 10, 28, Math.PI), cupMat)
  band.position.set(0, 0.0, 0)
  band.castShadow = true
  head.add(band)
  for (const sx of [-1, 1]) {
    const cup = cyl(0.115, 0.115, 0.09, cupMat, sx * 0.255, 0, 0, head, 24)
    cup.rotation.z = Math.PI / 2
    const pad = cyl(0.1, 0.1, 0.03, padMat, sx * 0.205, 0, 0, head, 24)
    pad.rotation.z = Math.PI / 2
  }
  // arms: shoulders to keyboard
  limb(new THREE.Vector3(-0.23, 1.08, 0.46), new THREE.Vector3(-0.14, 0.87, -0.2), 0.055, hoodie)
  limb(new THREE.Vector3(0.23, 1.08, 0.46), new THREE.Vector3(0.14, 0.87, -0.2), 0.055, hoodie)
  ball(0.05, skin, -0.14, 0.86, -0.27)
  ball(0.05, skin, 0.14, 0.86, -0.27)
  // legs
  for (const sx of [-1, 1]) {
    limb(new THREE.Vector3(sx * 0.13, 0.62, 0.5), new THREE.Vector3(sx * 0.14, 0.62, 0.0), 0.085, pants)
    limb(new THREE.Vector3(sx * 0.14, 0.6, 0.0), new THREE.Vector3(sx * 0.14, 0.1, -0.02), 0.07, pants)
    rbox(0.14, 0.08, 0.24, 0.035, shoes, sx * 0.14, 0.05, -0.08)
  }

  /* ---------------- lived-in props (all outside the drag zone) ---------------- */
  let seed = 11
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }

  // bookshelf against the left wall
  const shelfWood = std('#b9814f')
  const shelf = new THREE.Group()
  shelf.position.set(-3.76, 0, -1.95)
  add(shelf)
  for (const sz of [-1, 1]) rbox(0.46, 2.18, 0.07, 0.02, shelfWood, 0, 1.09, sz * 0.745, shelf)
  rbox(0.04, 2.18, 1.5, 0.01, shelfWood, -0.21, 1.09, 0, shelf)
  const boardYs = [0.04, 0.6, 1.12, 1.64, 2.16]
  boardYs.forEach((y) => rbox(0.46, 0.07, 1.57, 0.02, shelfWood, 0, y, 0, shelf))
  const bookCols = ['#e76f51', '#f4a261', '#e9c46a', '#2a9d8f', '#6a9bd1', '#b388eb', '#f28482', '#84a59d']
  const bookMats = bookCols.map((c) => std(c))
  for (const base of [0.075, 0.635, 1.155]) {
    let z = -0.68
    while (z < 0.5) {
      if (rnd() < 0.14) {
        z += 0.14
        continue
      }
      const w = 0.06 + rnd() * 0.06
      const h = 0.28 + rnd() * 0.16
      rbox(0.3, h, w, 0.012, bookMats[Math.floor(rnd() * bookMats.length)], 0, base + h / 2, z + w / 2, shelf)
      z += w + 0.01
    }
    const lean = rbox(0.3, 0.38, 0.07, 0.012, bookMats[Math.floor(rnd() * bookMats.length)], 0, base + 0.19 + 0.03, 0.64, shelf)
    lean.rotation.x = -0.3
  }
  // tiny succulent on top
  const potMat = std('#d9794a')
  const succ = new THREE.Group()
  succ.position.set(0, 2.2, 0.35)
  shelf.add(succ)
  cyl(0.085, 0.065, 0.12, potMat, 0, 0.06, 0, succ)
  const leafGeo = new THREE.ConeGeometry(0.04, 0.2, 5)
  const succMats = ['#6fcf97', '#4cb87a', '#8be0a8'].map((c) => std(c))
  const succLeaves: THREE.Mesh[] = []
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2
    const pivot = new THREE.Group()
    pivot.position.set(0, 0.12, 0)
    pivot.rotation.y = a
    succ.add(pivot)
    const lf = new THREE.Mesh(leafGeo, succMats[i % 3])
    lf.position.set(0.05, 0.08, 0)
    lf.rotation.z = -0.65 - (i % 2) * 0.25
    lf.castShadow = true
    pivot.add(lf)
    succLeaves.push(lf)
  }

  // cat bed with a sleeping cat in the back corner
  const bedMat = std('#e8a5a0')
  const bedIn = std('#fff0dc')
  const cat = new THREE.Group()
  cat.position.set(-3.5, 0, -3.5)
  add(cat)
  cyl(0.4, 0.42, 0.1, bedMat, 0, 0.05, 0, cat, 28)
  const bedRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.1, 10, 28), bedMat)
  bedRing.rotation.x = Math.PI / 2
  bedRing.position.y = 0.13
  bedRing.castShadow = true
  bedRing.receiveShadow = true
  cat.add(bedRing)
  cyl(0.3, 0.3, 0.07, bedIn, 0, 0.1, 0, cat, 28)
  const furMat = std('#f2a65a')
  const furLight = std('#fff3e0')
  const catBody = ball(0.17, furMat, 0, 0.26, 0, cat)
  catBody.scale.set(1.35, 0.8, 1)
  const catHead = ball(0.11, furMat, 0.2, 0.25, 0.1, cat)
  ball(0.045, furLight, 0.27, 0.22, 0.17, cat).scale.set(1, 0.7, 0.8)
  for (const ez of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.08, 4), furMat)
    ear.position.set(0.2, 0.35, 0.1 + ez * 0.06)
    ear.castShadow = true
    cat.add(ear)
  }
  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 8, 16, Math.PI * 1.1), furMat)
  tail.rotation.x = Math.PI / 2
  tail.rotation.z = 0.5
  tail.position.set(-0.05, 0.2, 0.04)
  tail.castShadow = true
  cat.add(tail)

  // stacked crates in the right back corner
  const crateA = std('#c28a55')
  const crateB = std('#d79d66')
  const crateSlat = std('#9c6a3c')
  rbox(0.64, 0.5, 0.64, 0.03, crateA, 3.4, 0.25, -3.5)
  rbox(0.66, 0.07, 0.66, 0.02, crateSlat, 3.4, 0.1, -3.5)
  rbox(0.66, 0.07, 0.66, 0.02, crateSlat, 3.4, 0.4, -3.5)
  const crate2 = rbox(0.5, 0.4, 0.5, 0.03, crateB, 3.36, 0.7, -3.48)
  crate2.rotation.y = 0.35
  const blanket = cyl(0.09, 0.09, 0.4, std('#e76f51'), 3.34, 1.0, -3.48, undefined, 14)
  blanket.rotation.z = Math.PI / 2
  blanket.rotation.y = 0.35

  // window in the back wall, moonlit / sunlit by theme
  const windowMat = std('#d6ebff', 0.4, { emissive: '#cfe6ff', emissiveIntensity: 0.9 })
  const winWood = std('#f1e6d3')
  rbox(1.5, 0.1, 0.1, 0.03, winWood, 2.0, 3.25, -3.92)
  rbox(1.5, 0.1, 0.1, 0.03, winWood, 2.0, 1.65, -3.92)
  rbox(0.1, 1.7, 0.1, 0.03, winWood, 1.25, 2.45, -3.92)
  rbox(0.1, 1.7, 0.1, 0.03, winWood, 2.75, 2.45, -3.92)
  rbox(1.4, 0.05, 0.06, 0.015, winWood, 2.0, 2.45, -3.92)
  rbox(0.05, 1.6, 0.06, 0.015, winWood, 2.0, 2.45, -3.92)
  rbox(1.4, 1.6, 0.03, 0.005, windowMat, 2.0, 2.45, -3.97).castShadow = false
  rbox(1.7, 0.07, 0.24, 0.025, winWood, 2.0, 1.58, -3.86)

  // light shaft + floor pool coming through that window
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fff1c2',
    vertexColors: true,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
  const winPts: [number, number][] = [[1.3, 3.2], [2.7, 3.2], [2.7, 1.7], [1.3, 1.7]]
  const W = winPts.map(([x, y]) => new THREE.Vector3(x, y, -3.93))
  const F = winPts.map(([x, y]) => new THREE.Vector3(x + 0.25 * y, 0.02, -3.93 + 0.85 * y))
  const bp: number[] = []
  const bc: number[] = []
  const pushV = (v: THREE.Vector3, c: number) => {
    bp.push(v.x, v.y, v.z)
    bc.push(c, c, c)
  }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    const quad: [THREE.Vector3, number][] = [[W[i], 0.9], [W[j], 0.9], [F[j], 0.12], [W[i], 0.9], [F[j], 0.12], [F[i], 0.12]]
    quad.forEach(([v, c]) => pushV(v, c))
  }
  const beamGeo = new THREE.BufferGeometry()
  beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3))
  beamGeo.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3))
  const beam = new THREE.Mesh(beamGeo, beamMat)
  beam.renderOrder = 4
  group.add(beam)

  const poolMat = new THREE.MeshBasicMaterial({
    color: '#fff1c2',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
  const bil = (u: number, v: number) =>
    new THREE.Vector3()
      .addScaledVector(F[0], (1 - u) * (1 - v))
      .addScaledVector(F[1], u * (1 - v))
      .addScaledVector(F[2], u * v)
      .addScaledVector(F[3], (1 - u) * v)
  const pp: number[] = []
  for (const [u0, u1] of [[0.03, 0.47], [0.53, 0.97]]) {
    for (const [v0, v1] of [[0.03, 0.47], [0.53, 0.97]]) {
      const a = bil(u0, v0), b = bil(u1, v0), c = bil(u1, v1), d = bil(u0, v1)
      for (const v of [a, b, c, a, c, d]) pp.push(v.x, v.y, v.z)
    }
  }
  const poolGeo = new THREE.BufferGeometry()
  poolGeo.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3))
  const pool = new THREE.Mesh(poolGeo, poolMat)
  pool.renderOrder = 3
  group.add(pool)

  // cel-shaded pool of warm light on the desk under the lamp
  const deskPoolMat = new THREE.MeshBasicMaterial({
    color: '#ffb347',
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const deskPoolIn = deskPoolMat.clone()
  deskPoolIn.opacity = 0.24
  for (const [r, m] of [[0.34, deskPoolMat], [0.2, deskPoolIn]] as [number, THREE.MeshBasicMaterial][]) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 28), m)
    disc.rotation.x = -Math.PI / 2
    disc.scale.set(1.25, 1, 1)
    disc.position.set(-0.48, 0.795, -0.6)
    disc.renderOrder = 3
    group.add(disc)
  }

  // drifting dust motes + fireflies that catch the light
  const glowTex = softCircleTexture()
  const makePoints = (n: number, size: number, color: string, yMin: number, yMax: number) => {
    const base = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      base[i * 3] = -3.7 + rnd() * 7.4
      base[i * 3 + 1] = yMin + rnd() * (yMax - yMin)
      base[i * 3 + 2] = -3.7 + rnd() * 7.4
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3))
    const mat = new THREE.PointsMaterial({
      size,
      map: glowTex,
      color,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    })
    const pts = new THREE.Points(geo, mat)
    pts.frustumCulled = false
    group.add(pts)
    return { base, geo, mat }
  }
  const dust = makePoints(70, 0.085, '#ffe6b0', 0.3, 3.8)
  const flies = makePoints(14, 0.17, '#d6ff8a', 0.5, 2.6)
  const drift = (p: { base: Float32Array; geo: THREE.BufferGeometry }, t: number, amp: number) => {
    const a = p.geo.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < a.count; i++) {
      a.setXYZ(
        i,
        p.base[i * 3] + Math.sin(t * 0.21 + i * 1.7) * amp,
        p.base[i * 3 + 1] + Math.sin(t * 0.33 + i * 2.3) * amp * 0.8 + ((t * 0.04 + i * 0.13) % 1) * 0.3,
        p.base[i * 3 + 2] + Math.cos(t * 0.17 + i * 1.1) * amp,
      )
    }
    a.needsUpdate = true
  }

  /* ---------------- ink: hull outlines + crisp edge lines on everything ---------------- */
  const inkTargets: THREE.Mesh[] = []
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.isInk) inkTargets.push(o as THREE.Mesh)
  })
  for (const m of inkTargets) {
    autoOutline(m)
    if (m.geometry instanceof THREE.BoxGeometry && !(m.material as THREE.Material).transparent) {
      m.geometry.computeBoundingBox()
      const s = m.geometry.boundingBox!.getSize(new THREE.Vector3())
      if (Math.min(s.x, s.y, s.z) > 0.1) addEdges(m, Math.max(s.x, s.y, s.z) > 2 ? 2.2 : 1.5)
    }
  }

  /* ---------------- animation ---------------- */
  const update = (t: number, ts: number) => {
    head.rotation.x = Math.sin(ts * 2.0) * 0.05
    head.rotation.z = Math.sin(ts * 1.0) * 0.04
    head.position.y = 1.46 + Math.sin(ts * 2.0 + 1) * 0.008
    torso.scale.y = 1 + Math.sin(t * 1.4) * 0.012
    screen.emissiveIntensity = 0.95 + Math.sin(t * 2.3) * 0.05
    bulbs.forEach((b, i) => {
      b.scale.setScalar(1 + Math.sin(ts * 1.5 + i) * 0.06)
    })
    catBody.scale.y = 0.8 + Math.sin(t * 1.7) * 0.03
    catHead.position.y = 0.25 + Math.sin(t * 1.7) * 0.006
    tail.rotation.z = 0.5 + Math.sin(t * 0.9) * 0.06
    succLeaves.forEach((l, i) => (l.rotation.z = -0.65 - (i % 2) * 0.25 + Math.sin(t * 1.1 + i) * 0.03))
    beamMat.opacity = 0.28 + Math.sin(t * 0.7) * 0.04
    poolMat.opacity = 0.2 + Math.sin(t * 0.7) * 0.03
    drift(dust, t, 0.35)
    drift(flies, t * 1.3 + 40, 0.55)
    dust.mat.opacity = 0.6 + Math.sin(t * 0.9) * 0.15
    flies.mat.opacity = 0.55 + Math.sin(ts * 3) * 0.25
  }

  return { group, floorMat, wallMat, lamp, lampBulb, screen, fxSun: [beamMat, poolMat], fxLamp: [deskPoolMat, deskPoolIn], windowMat, update }
}

