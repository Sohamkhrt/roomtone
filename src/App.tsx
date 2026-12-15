import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RoomScene } from './scene/RoomScene'
import { SpatialAudioEngine } from './audio/SpatialAudioEngine'
import { HUD } from './components/HUD'
import { roomPresets } from './presets/roomPresets'
import {
  SOUND_IDS,
  type HoverInfo,
  type ObjectStates,
  type RoomPreset,
  type SoundId,
  type SoundObjectState,
} from './types'

const DEFAULT_SPOTS: Record<SoundId, [number, number]> = {
  rain: [-2.9, -2.7],
  fireplace: [-2.5, 2.5],
  vinyl: [-2.7, 0.6],
  cafe: [2.7, 0.5],
  keyboard: [1.7, 0.9],
  crickets: [3.0, -1.6],
}

function statesFromPreset(p: RoomPreset, prev?: ObjectStates): ObjectStates {
  const out = {} as ObjectStates
  for (const id of SOUND_IDS) {
    const placed = p.objects.find((o) => o.id === id)
    const old = prev?.[id]
    out[id] = placed
      ? { id, active: true, x: placed.x, z: placed.z, volume: placed.volume, muted: false }
      : {
          id,
          active: false,
          x: old?.x ?? DEFAULT_SPOTS[id][0],
          z: old?.z ?? DEFAULT_SPOTS[id][1],
          volume: old?.volume ?? 0.6,
          muted: false,
        }
  }
  return out
}

/** Pick a spot for a newly spawned object that does not sit on top of another one. */
function freeSpot(pref: [number, number], others: SoundObjectState[]): [number, number] {
  const free = (x: number, z: number) =>
    Math.hypot(x, z) >= 1.2 && Math.abs(x) <= 3.3 && Math.abs(z) <= 3.3 && others.every((o) => Math.hypot(o.x - x, o.z - z) >= 1.15)
  if (free(pref[0], pref[1])) return pref
  const cands: [number, number][] = []
  for (let x = -3; x <= 3.01; x += 0.75) for (let z = -3; z <= 3.01; z += 0.75) cands.push([x, z])
  cands.sort((a, b) => Math.hypot(a[0] - pref[0], a[1] - pref[1]) - Math.hypot(b[0] - pref[0], b[1] - pref[1]))
  return cands.find(([x, z]) => free(x, z)) ?? pref
}

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<RoomScene | null>(null)
  const engine = useMemo(() => new SpatialAudioEngine(), [])

  const [presetId, setPresetId] = useState<string | null>(roomPresets[0].id)
  const [objects, setObjects] = useState<ObjectStates>(() => statesFromPreset(roomPresets[0]))
  const [started, setStarted] = useState(false)
  const [master, setMaster] = useState(0.8)
  const [masterMuted, setMasterMuted] = useState(false)
  const [hover, setHover] = useState<HoverInfo | null>(null)
  const [error, setError] = useState<string | null>(null)

  const objectsRef = useRef(objects)
  objectsRef.current = objects
  const startedRef = useRef(started)
  startedRef.current = started

  // ---- build the 3D scene once ----
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    let scene: RoomScene
    try {
      scene = new RoomScene(
        el,
        {
          onObjectChange: (id, patch) => setObjects((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } })),
          onFrame: (id, x, z, volume, muted) => {
            if (startedRef.current) engine.update(id, x, z, volume, muted)
          },
          onHover: setHover,
        },
        roomPresets[0].theme,
      )
    } catch (e) {
      console.error(e)
      setError('Could not start WebGL. Please try a recent desktop browser with hardware acceleration enabled.')
      return
    }
    sceneRef.current = scene
    scene.apply(objectsRef.current)
    return () => {
      scene.dispose()
      sceneRef.current = null
    }
  }, [engine])

  // ---- React state -> scene + audio sources ----
  useEffect(() => {
    sceneRef.current?.apply(objects)
    if (!started) return
    for (const id of SOUND_IDS) {
      const o = objects[id]
      if (o.active && !engine.hasSource(id)) engine.addSource(id, o.x, o.z, o.volume, o.muted)
      else if (!o.active && engine.hasSource(id)) engine.removeSource(id)
    }
  }, [objects, started, engine])

  useEffect(() => {
    engine.setMaster(master, masterMuted)
  }, [master, masterMuted, engine])

  useEffect(() => () => engine.dispose(), [engine])

  const enter = useCallback(async () => {
    try {
      await engine.start()
    } catch (e) {
      console.error(e)
    }
    setStarted(true)
  }, [engine])

  const applyPreset = useCallback((p: RoomPreset) => {
    setPresetId(p.id)
    sceneRef.current?.setTheme(p.theme)
    setObjects((prev) => statesFromPreset(p, prev))
  }, [])

  const toggleObject = useCallback((id: SoundId) => {
    setObjects((prev) => {
      const cur = prev[id]
      if (cur.active) return { ...prev, [id]: { ...cur, active: false } }
      const others = SOUND_IDS.filter((k) => k !== id && prev[k].active).map((k) => prev[k])
      const [x, z] = freeSpot([cur.x, cur.z], others)
      return { ...prev, [id]: { ...cur, active: true, muted: false, x, z } }
    })
  }, [])

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      <div ref={containerRef} className="absolute inset-0" />
      <div className="sketch-vignette" />
      <div className="paper-grain" />
      {error ? (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-6 text-center">
          <div className="glass max-w-md rounded-3xl px-6 py-5 text-sm">{error}</div>
        </div>
      ) : (
        <HUD
          objects={objects}
          presetId={presetId}
          onPreset={applyPreset}
          onToggle={toggleObject}
          master={master}
          masterMuted={masterMuted}
          onMaster={setMaster}
          onToggleMute={() => setMasterMuted((m) => !m)}
          hover={hover}
          onTimerDone={() => engine.playChime()}
        />
      )}
      {!started && !error && (
        <button
          onClick={enter}
          className="absolute inset-0 z-40 flex cursor-pointer items-center justify-center bg-black/10 outline-none"
          aria-label="Enter your room and enable 3D audio"
        >
          <span className="glass pop rounded-full px-7 py-3.5 hand text-base font-bold tracking-wide">
            Click anywhere to enter your room &amp; enable 3D audio
          </span>
        </button>
      )}
    </div>
  )
}

