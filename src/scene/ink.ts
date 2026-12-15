import * as THREE from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'

export const INK = 0x1a1412
export const INK_EDGE = 0x1f1714

/** 4-step cel ramp, nearest-filtered so light snaps into hard painterly bands. */
function makeGradient(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([128, 176, 220, 255]), 4, 1, THREE.RedFormat)
  t.unpackAlignment = 1
  t.minFilter = THREE.NearestFilter
  t.magFilter = THREE.NearestFilter
  t.generateMipmaps = false
  t.needsUpdate = true
  return t
}

export const toonGradient = makeGradient()

export function toonMat(
  color: THREE.ColorRepresentation,
  extra: THREE.MeshToonMaterialParameters = {},
): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient, ...extra })
}

/** Shared clock for the 12fps "boil" in every ink hull (set by the scene, already quantised). */
export const inkUniforms = { uTime: { value: 0 } }

const hullCache = new Map<string, THREE.ShaderMaterial>()

function hullMaterial(thickness: number, color: number): THREE.ShaderMaterial {
  const key = `${thickness.toFixed(4)}-${color}`
  let m = hullCache.get(key)
  if (!m) {
    m = new THREE.ShaderMaterial({
      uniforms: { uThick: { value: thickness }, uColor: { value: new THREE.Color(color) }, uTime: inkUniforms.uTime },
      vertexShader: /* glsl */ `
        uniform float uThick;
        uniform float uTime;
        float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        void main() {
          float f = floor(uTime * 12.0);
          vec3 n = normalize(normal);
          float w = 0.8 + 0.4 * h(position * 5.0 + f);
          vec3 j = (vec3(h(position * 3.0 + f), h(position * 3.0 + f + 7.0), h(position * 3.0 + f + 13.0)) - 0.5) * uThick * 0.45;
          vec3 p = position + n * uThick * w + j;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        void main() { gl_FragColor = vec4(uColor, 1.0); }
      `,
      side: THREE.BackSide,
    })
    hullCache.set(key, m)
  }
  return m
}

/** Inverted-hull ink silhouette (back faces pushed out along normals, boiling at 12fps). */
export function addInkOutline(mesh: THREE.Mesh, thickness = 0.035, color: number = INK): THREE.Mesh {
  const hull = new THREE.Mesh(mesh.geometry, hullMaterial(thickness, color))
  hull.castShadow = false
  hull.receiveShadow = false
  hull.userData.isInk = true
  hull.raycast = () => undefined
  mesh.add(hull)
  return hull
}

/** Hull sized from the mesh itself; skips translucent bits and tiny face details. */
export function autoOutline(mesh: THREE.Mesh) {
  const mat = mesh.material as THREE.Material
  if (!(mesh.geometry instanceof THREE.BufferGeometry) || mat.transparent || mat.userData.noInk) return
  mesh.geometry.computeBoundingSphere()
  const r = mesh.geometry.boundingSphere?.radius ?? 0
  if (r < 0.07) return
  addInkOutline(mesh, THREE.MathUtils.clamp(r * 0.09, 0.012, 0.03))
}

const lineMats = new Map<string, LineMaterial>()
const resolution = new THREE.Vector2(1280, 720)

function lineMaterial(color: number, width: number): LineMaterial {
  const key = `${color}-${width}`
  let m = lineMats.get(key)
  if (!m) {
    m = new LineMaterial({ color, linewidth: width, worldUnits: false })
    m.polygonOffset = true
    m.polygonOffsetFactor = -2
    m.polygonOffsetUnits = -2
    m.resolution.copy(resolution)
    lineMats.set(key, m)
  }
  return m
}

export function setInkResolution(w: number, h: number) {
  resolution.set(w, h)
  lineMats.forEach((m) => m.resolution.set(w, h))
}

/** Crisp "Micron pen" crease lines (EdgesGeometry, 28 degrees) for architectural / boxy parts. */
export function addEdges(mesh: THREE.Mesh, width = 1.7, color: number = INK_EDGE, angle = 28): LineSegments2 {
  const geo = mesh.geometry
  geo.computeBoundingBox()
  const bb = geo.boundingBox!
  const center = bb.getCenter(new THREE.Vector3())
  let edges: THREE.EdgesGeometry
  if (geo instanceof THREE.BoxGeometry) {
    // rounded boxes have no creases above the threshold, so ink the true box outline
    const size = bb.getSize(new THREE.Vector3())
    edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x, size.y, size.z), angle)
  } else {
    edges = new THREE.EdgesGeometry(geo, angle)
    center.set(0, 0, 0)
  }
  const lg = new LineSegmentsGeometry().fromEdgesGeometry(edges)
  edges.dispose()
  const line = new LineSegments2(lg, lineMaterial(color, width))
  line.position.copy(center)
  line.castShadow = false
  line.receiveShadow = false
  line.userData.isInk = true
  line.raycast = () => undefined
  mesh.add(line)
  return line
}

let softTex: THREE.CanvasTexture | null = null
/** Soft round sprite used for dust motes and light pools. */
export function softCircleTexture(): THREE.CanvasTexture {
  if (softTex) return softTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.35, 'rgba(255,255,255,0.7)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  softTex = new THREE.CanvasTexture(c)
  softTex.colorSpace = THREE.SRGBColorSpace
  return softTex
}

