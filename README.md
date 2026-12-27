# Boa Hancock · Character Studio

A single-screen character study lobby paired with an interactive WebGPU material study.

## Routes

- `/` — Full-screen centered character study lobby with minimal petrol studio framing, top-left brand mark, top-right **Serpent lab** link and fullscreen toggle, and compact floating controls.
- `/?view=3d` — Opens the local DEV 3D study directly (requires `/private/character.glb`).
- `/?view=portrait3d` — Opens the local DEV 3D study directly framed on the face (requires `/private/character.glb`).
- `/lab/serpent` (also `/lab/serpent/` and `/lab/serpent/index.html`) — **Serpent Grace**, the interactive 3D gold serpent jewel and silk material study.

Vite is configured for a multi-page build covering both HTML entries, and both `vite dev` and `vite preview` internally rewrite exact `/lab/serpent` and `/lab/serpent/` requests to `/lab/serpent/index.html`.

## Local-only assets

In local development (`import.meta.env.DEV`), `/` loads optional concept art stills and an optional 3D blockout from `/private/` via plain runtime URLs (no asset imports):

- `/private/full.png` — Full figure (default view, concept art)
- `/private/face.png` — Portrait (concept art)
- `/private/detail.png` — Costume (concept art)
- `/private/character.glb` — 3D study (3D blockout, lazily loaded only when selected)

The 3D study dynamically imports `three/webgpu` and `GLTFLoader` from `three/addons/loaders/GLTFLoader.js`, centers and fits the model's `Box3` for portrait or landscape viewports (anchoring horizontal orbit pivot X/Z to `Head_Face` when present so trailing geometry does not swing the face off-center, falling back to the full bounds center) with eye-level warm key, cool fill, and gold rim studio lighting, renders on demand with capped DPR, and stays cached when switching views. Drag to turn the character, Shift-drag to pan vertically, scroll or use `+/-` to zoom, and press reset (or `0` / double-click) to recenter. Use `/?view=3d` or `/?view=portrait3d` in local development to open the 3D view directly or framed on the face.

These files live outside `public/`, are not required to run or build the project, and are excluded from production builds. In production—or when local stills are absent—unavailable controls stay hidden and `/` displays the centered inline gold celestial serpent emblem with the link to `/lab/serpent`. Keep private reference art, credentials and source models outside the public repository.

## Run locally

Use Node.js 22.12+ or a newer supported LTS release. Run `npm ci`, then `npm run dev` and open the localhost URL printed by Vite. Use `npm run build` for the TypeScript checks and multi-page production bundle, and `npm run preview` to inspect the built routes. Serve over HTTPS or localhost for WebGPU.

## Scope

All geometry and textures in the `/lab/serpent` study are generated locally. No account, API keys or downloads of character assets are required at runtime. This milestone covers the centered study lobby, local concept/blockout inspection, and the `/lab/serpent` rendering study; rigging, gaze, arm IK, skin response and hair simulation remain future work.
