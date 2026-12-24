<div align="center">

# 🎧 RoomTone

**A cozy, hand-drawn 3D room where sound lives in space.**
Drag objects around, scroll to resize them, and hear every sound move around your head in real-time 3D audio.

![Three.js](https://img.shields.io/badge/three.js-000?logo=threedotjs&logoColor=white)
![React](https://img.shields.io/badge/React_18-20232a?logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Web Audio](https://img.shields.io/badge/Web_Audio_HRTF-e76f51)
![Assets](https://img.shields.io/badge/external_assets-0-4ade80)
![License](https://img.shields.io/badge/license-MIT-fbbf24)

<img src="docs/late-night.png" alt="RoomTone, Late Night Code preset" width="900" />

*Built for the Silicon Valley Buildathon.*

### [▶ Try it live](https://roomtone-beige.vercel.app)

</div>

## What it is

RoomTone is a focus room for your ears. You sit at the desk in the middle. Six cute sound objects live around you: rain, a fireplace, a lo-fi turntable, a coffee shop, a mechanical keyboard and a night plant with crickets. Where an object sits in the room is where you hear it. Push the rain window to your left and the rain moves to your left ear.

**Headphones recommended.** Spatial audio uses HRTF panning, which needs headphones to work.

## Try it

```bash
npm install
npm run dev        # http://localhost:5173
```

Click once when the page loads to turn audio on (browsers block autoplay).

## Controls

| | |
|---|---|
| **Drag** | Move an object. The sound follows in 3D. |
| **Scroll** over an object | Change its size and volume together. |
| **Click** an object | Mute or unmute it. |
| **Dock** (bottom) | Add or remove sounds. |
| **Presets** (top) | One click to rearrange the room, volumes and lighting. |
| **Timer** (top right) | Pomodoro, 25 min focus / 5 min break, with a wind-chime when it ends. |

## Presets

<table>
  <tr>
    <td align="center"><img src="docs/late-night.png" width="300" /><br/><b>Late Night Code</b><br/>vinyl, rain, keyboard</td>
    <td align="center"><img src="docs/rainy-cafe.png" width="300" /><br/><b>Rainy Café</b><br/>coffee, rain, vinyl</td>
    <td align="center"><img src="docs/cozy-cabin.png" width="300" /><br/><b>Cozy Cabin</b><br/>fireplace, rain, night plant</td>
  </tr>
</table>

## How it works

- **No assets.** There are no `.glb`, `.mp3` or `.wav` files. Every model is built from three.js primitives and every sound is synthesized live with the Web Audio API.
- **Spatial audio.** Each object has its own chain: `synth → gain → PannerNode (HRTF) → master → compressor`. The panner position updates every frame while you drag, and gain changes use `setTargetAtTime` so nothing clicks or pops.
- **The look.** Cel shading with a stepped gradient map, inverted-hull ink outlines, crease lines on boxy shapes, a paper-grain overlay, and a 12fps "boil" on outlines, flames and rain for a stop-motion feel. The camera and dragging stay at 60fps.
- **The juice.** Squash-and-stretch when you drop an object, an elastic overshoot when you scroll it bigger, and particles that scale with volume: music notes, rain streaks, embers and curly steam.

## Project layout

```
src/
  audio/SpatialAudioEngine.ts   HRTF engine + six procedural synths
  scene/RoomScene.ts            scene, raycasting, drag, scroll, ripples
  scene/soundModels.ts          the six sound objects and their animations
  scene/roomProps.ts            room, desk, character, bookshelf, cat bed
  scene/ink.ts                  toon material, outlines, crease lines
  components/HUD.tsx            sketchbook-style UI
  presets/roomPresets.ts        the three presets
```

## Stack

Vite · React 18 · TypeScript · Tailwind CSS · three.js (no react-three-fiber) · Web Audio API · lucide-react

## License

MIT
