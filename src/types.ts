export type SoundId = 'rain' | 'fireplace' | 'vinyl' | 'cafe' | 'keyboard' | 'crickets'

export const SOUND_IDS: SoundId[] = ['rain', 'fireplace', 'vinyl', 'cafe', 'keyboard', 'crickets']

export interface SoundMeta {
  id: SoundId
  name: string
  accent: string
}

export const SOUND_META: Record<SoundId, SoundMeta> = {
  rain: { id: 'rain', name: 'Rainy Window', accent: '#60A5FA' },
  fireplace: { id: 'fireplace', name: 'Cozy Fireplace', accent: '#FB923C' },
  vinyl: { id: 'vinyl', name: 'Lo-Fi Turntable', accent: '#A78BFA' },
  cafe: { id: 'cafe', name: 'Coffee Shop', accent: '#FBBF24' },
  keyboard: { id: 'keyboard', name: 'Mech Keyboard', accent: '#34D399' },
  crickets: { id: 'crickets', name: 'Night Plant', accent: '#4ADE80' },
}

export interface SoundObjectState {
  id: SoundId
  active: boolean
  x: number
  z: number
  /** 0.1 - 1.0 */
  volume: number
  muted: boolean
}

export interface RoomTheme {
  name: string
  skyTop: string
  skyBottom: string
  hemiSky: string
  hemiGround: string
  hemiIntensity: number
  sunColor: string
  sunIntensity: number
  lampColor: string
  lampIntensity: number
  floor: string
  wall: string
  exposure: number
}

export interface PresetPlacement {
  id: SoundId
  x: number
  z: number
  volume: number
}

export interface RoomPreset {
  id: string
  name: string
  emoji: string
  theme: RoomTheme
  objects: PresetPlacement[]
}

export type ObjectStates = Record<SoundId, SoundObjectState>

export interface HoverInfo {
  id: SoundId
  volume: number
  muted: boolean
  /** screen px relative to the canvas */
  sx: number
  sy: number
}

export interface SceneCallbacks {
  /** user changed an object (drag end, wheel, click-mute) */
  onObjectChange: (id: SoundId, patch: Partial<Pick<SoundObjectState, 'x' | 'z' | 'volume' | 'muted'>>) => void
  /** every frame for each visible object: live position/volume for the audio panner */
  onFrame: (id: SoundId, x: number, z: number, volume: number, muted: boolean) => void
  onHover: (info: HoverInfo | null) => void
}
