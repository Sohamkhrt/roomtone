import { useEffect, useRef, useState } from 'react'
import {
  CloudRain,
  Coffee,
  Disc3,
  Flame,
  Headphones,
  Keyboard,
  Pause,
  Play,
  RotateCcw,
  Sprout,
  Volume2,
  VolumeX,
  type LucideIcon,
} from 'lucide-react'
import { roomPresets } from '../presets/roomPresets'
import { SOUND_IDS, SOUND_META, type HoverInfo, type ObjectStates, type RoomPreset, type SoundId } from '../types'

const ICONS: Record<SoundId, LucideIcon> = {
  rain: CloudRain,
  fireplace: Flame,
  vinyl: Disc3,
  cafe: Coffee,
  keyboard: Keyboard,
  crickets: Sprout,
}

interface HUDProps {
  objects: ObjectStates
  presetId: string | null
  onPreset: (p: RoomPreset) => void
  onToggle: (id: SoundId) => void
  master: number
  masterMuted: boolean
  onMaster: (v: number) => void
  onToggleMute: () => void
  hover: HoverInfo | null
  onTimerDone: () => void
}

const FOCUS_SECS = 25 * 60
const BREAK_SECS = 5 * 60

function PomodoroTimer({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'focus' | 'break'>('focus')
  const [remaining, setRemaining] = useState(FOCUS_SECS)
  const [running, setRunning] = useState(false)
  const endAt = useRef(0)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const modeRef = useRef(mode)
  modeRef.current = mode

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000))
      setRemaining(left)
      if (left <= 0) {
        window.clearInterval(id)
        setRunning(false)
        onDoneRef.current()
        const next = modeRef.current === 'focus' ? 'break' : 'focus'
        setMode(next)
        setRemaining(next === 'focus' ? FOCUS_SECS : BREAK_SECS)
      }
    }, 250)
    return () => window.clearInterval(id)
  }, [running])

  const toggle = () => {
    if (!running) endAt.current = Date.now() + remaining * 1000
    setRunning((r) => !r)
  }
  const reset = () => {
    setRunning(false)
    setRemaining(mode === 'focus' ? FOCUS_SECS : BREAK_SECS)
  }
  const switchMode = (m: 'focus' | 'break') => {
    setRunning(false)
    setMode(m)
    setRemaining(m === 'focus' ? FOCUS_SECS : BREAK_SECS)
  }

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(remaining % 60).padStart(2, '0')
  return (
    <div className="glass flex items-center gap-2 rounded-2xl px-3 py-2">
      <div className="flex flex-col">
        <div className="flex gap-1 text-[10px] font-semibold uppercase tracking-wider">
          {(['focus', 'break'] as const).map((m) => (
            <button
              key={m}
              onClick={() => switchMode(m)}
              className={`rounded-full px-1.5 py-0.5 transition ${mode === m ? 'bg-[#1a1412]/10 text-[#1a1412]' : 'text-[#1a1412] hover:text-[#1a1412]'}`}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="font-mono text-2xl font-bold leading-none tabular-nums text-[#1a1412]">
          {mm}:{ss}
        </div>
      </div>
      <button
        onClick={toggle}
        aria-label={running ? 'Pause timer' : 'Start timer'}
        className="grid h-9 w-9 place-items-center rounded-full bg-amber-300 text-[#1a1412]"
      >
        {running ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </button>
      <button
        onClick={reset}
        aria-label="Reset timer"
        className="grid h-8 w-8 place-items-center rounded-full bg-[#1a1412]/10 text-[#1a1412] transition hover:bg-[#1a1412]/15 active:scale-95"
      >
        <RotateCcw size={14} />
      </button>
    </div>
  )
}

export function HUD(p: HUDProps) {
  const hoverMeta = p.hover ? SOUND_META[p.hover.id] : null
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200

  return (
    <div className="pointer-events-none absolute inset-0 z-10 text-[#1a1412]">
      {/* top row */}
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="pointer-events-auto flex flex-col items-start gap-2">
          <div className="glass flex items-center gap-2 rounded-2xl px-3.5 py-2">
            <span className="grid h-7 w-7 place-items-center rounded-xl bg-amber-300 border-2 border-[#1a1412] text-[#1a1412]">
              <Headphones size={16} />
            </span>
            <span className="hand text-xl font-extrabold tracking-tight">RoomTone</span>
          </div>
          <div className="glass rounded-full px-3 py-1 text-xs text-[#1a1412]">Headphones recommended for 3D audio</div>
        </div>

        <div className="pointer-events-auto order-3 flex w-full justify-center lg:order-none lg:w-auto">
          <div className="glass flex flex-wrap items-center justify-center gap-1 rounded-full p-1">
            {roomPresets.map((preset) => (
              <button
                key={preset.id}
                onClick={() => p.onPreset(preset)}
                className={`hand rounded-full px-3.5 py-1.5 text-sm font-bold ${
                  p.presetId === preset.id ? 'bg-amber-300 text-[#1a1412]' : 'text-[#1a1412] hover:bg-[#1a1412]/15'
                }`}
              >
                <span className="mr-1">{preset.emoji}</span>
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <PomodoroTimer onDone={p.onTimerDone} />
          <div className="glass flex items-center gap-2 rounded-full px-3 py-1.5">
            <button
              onClick={p.onToggleMute}
              aria-label={p.masterMuted ? 'Unmute all' : 'Mute all'}
              className="grid h-6 w-6 place-items-center rounded-full text-[#1a1412] transition hover:text-[#1a1412]"
            >
              {p.masterMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={p.master}
              onChange={(e) => p.onMaster(parseFloat(e.target.value))}
              aria-label="Master volume"
              className="h-1 w-24 cursor-pointer"
            />
            <button
              onClick={p.onToggleMute}
              className="rounded-full bg-[#1a1412]/10 px-2 py-0.5 text-[11px] font-semibold transition hover:bg-[#1a1412]/15"
            >
              {p.masterMuted ? 'Unmute all' : 'Mute all'}
            </button>
          </div>
        </div>
      </div>

      {/* hover tooltip */}
      {p.hover && hoverMeta && (
        <div
          className="glass absolute w-52 -translate-x-1/2 -translate-y-full rounded-2xl px-3.5 py-2.5"
          style={{
            left: Math.min(Math.max(p.hover.sx, 112), vw - 112),
            top: Math.max(p.hover.sy, 150),
          }}
        >
          <div className="flex items-center justify-between text-sm font-bold">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: hoverMeta.accent }} />
              {hoverMeta.name}
            </span>
            <span className="tabular-nums text-[#1a1412]">{p.hover.muted ? 'Muted' : `${Math.round(p.hover.volume * 100)}%`}</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#1a1412]/10">
            <div
              className="h-full rounded-full transition-[width] duration-100"
              style={{ width: `${p.hover.volume * 100}%`, background: hoverMeta.accent, opacity: p.hover.muted ? 0.4 : 1 }}
            />
          </div>
          <div className="mt-1.5 text-[10.5px] text-[#1a1412]">Drag to move • Scroll to resize • Click to mute</div>
        </div>
      )}

      {/* dock */}
      <div className="pointer-events-auto absolute inset-x-0 bottom-4 flex justify-center px-3">
        <div className="glass flex items-center gap-1.5 rounded-full p-1.5">
          {SOUND_IDS.map((id) => {
            const meta = SOUND_META[id]
            const Icon = ICONS[id]
            const active = p.objects[id].active
            return (
              <button
                key={id}
                onClick={() => p.onToggle(id)}
                title={`${active ? 'Remove' : 'Add'} ${meta.name}`}
                aria-label={`${active ? 'Remove' : 'Add'} ${meta.name}`}
                aria-pressed={active}
                className={`group relative grid h-12 w-12 place-items-center rounded-full hover:-translate-y-1 sm:h-[52px] sm:w-[52px] ${
                  active ? 'text-[#1a1412]' : 'bg-[#1a1412]/10 text-[#1a1412] hover:bg-[#1a1412]/15 hover:text-[#1a1412]'
                }`}
                style={active ? { background: meta.accent } : undefined}
              >
                <Icon size={22} strokeWidth={2.2} />
                <span className="pointer-events-none absolute -top-8 whitespace-nowrap rounded-full bg-[#1a1412] text-[#fff4dc] px-2 py-0.5 text-[11px] font-semibold opacity-0 transition group-hover:opacity-100">
                  {meta.name}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

