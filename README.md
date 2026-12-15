# RoomTone

A cozy, hand-drawn 3D focus room with real-time spatial audio. Built for the Silicon Valley Buildathon.

Drag sound objects around the room and hear them sweep around your head (HRTF). Scroll on an object to resize it, which changes its volume too. Click to mute.

## Run

```
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
npm run preview  # serve the build
```

Use headphones. Click once on load to enable audio (browser autoplay rule).

## Controls

- Drag: move an object (stays out of the desk area)
- Scroll over an object: size and volume (0.1 to 1.0)
- Click: mute / unmute
- Dock: add or remove sounds
- Presets: Late Night Code, Rainy Cafe, Cozy Cabin
- Pomodoro timer (25/5) with a wind-chime when done

## Tech

Vite, React 18, TypeScript, Tailwind, pure three.js (no react-three-fiber), Web Audio API.
Everything is procedural: all models are three.js primitives, all six sounds are synthesized live. No model or audio files.

- `src/scene/` room, props, sound objects, ink/cel-shading, raycast drag and scroll
- `src/audio/SpatialAudioEngine.ts` HRTF panners and the six synths
- `src/components/HUD.tsx` sketchbook-style UI
