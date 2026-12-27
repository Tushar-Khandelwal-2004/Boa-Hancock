# Boa Hancock · Character Studio

An editorial character reference gallery paired with an early WebGPU rendering study.

## Routes

- `/` — Editorial character study home and concept art gallery (no 3D downloads or external fonts).
- `/lab/serpent` (also `/lab/serpent/` and `/lab/serpent/index.html`) — **Serpent Grace**, the interactive 3D gold serpent jewel and silk material study.

Vite is configured for a multi-page build covering both HTML entries, and both `vite dev` and `vite preview` internally rewrite exact `/lab/serpent` and `/lab/serpent/` requests to `/lab/serpent/index.html`.

## Local-only concept art

In local development (`import.meta.env.DEV`), `/` loads optional concept art stills from `/private/` using local image URLs:

- `/private/full.png` — Full figure
- `/private/face.png` — Portrait
- `/private/detail.png` — Costume

These files live outside `public/`, are not required to run or build the project, and are excluded from production builds. In production—or when local stills are absent—the view buttons stay hidden and the right panel displays an inline gold coiled serpent emblem inside a celestial frame. Keep private reference art, credentials and source models outside the public repository.

## Run locally

Use Node.js 22.12+ or a newer supported LTS release. Run `npm ci`, then `npm run dev` and open the localhost URL printed by Vite. Use `npm run build` for the TypeScript checks and multi-page production bundle, and `npm run preview` to inspect the built routes. Serve over HTTPS or localhost for WebGPU.

## Scope

All geometry and textures in the `/lab/serpent` study are generated locally. No account, API keys or downloads of character assets are required at runtime. This milestone covers the editorial entry page, rendering and input; character geometry, rigging, gaze, arm IK, skin response and hair simulation remain future work.
