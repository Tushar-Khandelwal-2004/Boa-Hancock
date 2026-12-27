import './style.css';
import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createStage } from './stage';

type MaterialId = 'crimson' | 'midnight' | 'jade';

const MATERIAL_CLEAR_COLORS: Record<MaterialId, number> = {
  crimson: 0x0e0608,
  midnight: 0x050812,
  jade: 0x040d0b,
};

const MATERIAL_META: Record<MaterialId, { label: string; theme: string }> = {
  crimson: { label: 'Crimson', theme: '#0e0608' },
  midnight: { label: 'Midnight', theme: '#050812' },
  jade: { label: 'Jade', theme: '#040d0b' },
};

const BASE_ORTHO_SIZE = 4;
const CAMERA_Z = 6;
const MAX_DPR = 2;

const canvas = document.getElementById('stage-canvas') as HTMLCanvasElement | null;
const backendLabelEl = document.getElementById('backend-label');
const fpsLabelEl = document.getElementById('fps-label');
const statusDotEl = document.getElementById('status-dot');
const materialLabelEl = document.getElementById('material-label');
const togglePlayBtn = document.getElementById('toggle-play') as HTMLButtonElement | null;
const toggleFullscreenBtn = document.getElementById('toggle-fullscreen') as HTMLButtonElement | null;
const themeMetaEl = document.querySelector('meta[name="theme-color"]');
const swatchButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.swatch'));
const errorOverlay = document.getElementById('error-overlay');
const errorMessageEl = document.getElementById('error-message');
const errorRetryBtn = document.getElementById('error-retry') as HTMLButtonElement | null;

errorRetryBtn?.addEventListener('click', () => window.location.reload());

function showError(message: string): void {
  if (errorMessageEl) errorMessageEl.textContent = message;
  if (errorOverlay) errorOverlay.hidden = false;
  if (backendLabelEl) backendLabelEl.textContent = 'Unavailable';
  if (fpsLabelEl) fpsLabelEl.textContent = '-- FPS';
  statusDotEl?.classList.remove('is-fallback');
  statusDotEl?.classList.add('is-error');
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isMaterialId(value: string): value is MaterialId {
  return value === 'crimson' || value === 'midnight' || value === 'jade';
}

function updateCameraProjection(
  camera: THREE.OrthographicCamera,
  width: number,
  height: number,
): void {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const aspect = safeWidth / safeHeight;

  // Guarantees viewport height >= 4 and width >= 4
  const viewWidth = aspect >= 1 ? BASE_ORTHO_SIZE * aspect : BASE_ORTHO_SIZE;
  const viewHeight = aspect >= 1 ? BASE_ORTHO_SIZE : BASE_ORTHO_SIZE / aspect;

  // Place world origin jewel at 68% width desktop; upper-middle centered on mobile/portrait
  const isCompact = safeWidth < 820 || aspect < 1.05;
  const anchorU = isCompact ? 0.5 : 0.68;
  const anchorV = isCompact ? 0.35 : 0.5;

  const camX = (0.5 - anchorU) * viewWidth;
  const camY = (anchorV - 0.5) * viewHeight;

  camera.left = -viewWidth / 2;
  camera.right = viewWidth / 2;
  camera.top = viewHeight / 2;
  camera.bottom = -viewHeight / 2;
  camera.position.set(camX, camY, CAMERA_Z);
  camera.lookAt(camX, camY, 0);
  camera.updateProjectionMatrix();
}

async function initRenderer(targetCanvas: HTMLCanvasElement): Promise<THREE.WebGPURenderer> {
  const create = (forceWebGL: boolean) =>
    new THREE.WebGPURenderer({
      canvas: targetCanvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      forceWebGL,
    });

  const primary = create(false);
  try {
    await primary.init();
    return primary;
  } catch (primaryError) {
    try {
      await primary.dispose();
    } catch {
      // Ignore cleanup errors on failed init
    }

    const fallback = create(true);
    try {
      await fallback.init();
      return fallback;
    } catch (fallbackError) {
      try {
        await fallback.dispose();
      } catch {
        // Ignore cleanup errors on failed init
      }
      const primaryMsg = primaryError instanceof Error ? primaryError.message : String(primaryError);
      const fallbackMsg = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
      throw new Error(
        `Neither WebGPU nor WebGL2 could be initialized. (${primaryMsg || fallbackMsg})`,
      );
    }
  }
}

async function main(): Promise<void> {
  if (!canvas) {
    showError('Display canvas element is missing from the page.');
    return;
  }

  let renderer: THREE.WebGPURenderer;
  try {
    renderer = await initRenderer(canvas);
  } catch (err) {
    showError(
      err instanceof Error
        ? err.message
        : 'This browser does not support WebGPU or WebGL2 rendering.',
    );
    return;
  }

  const isWebGPU = renderer.backend instanceof THREE.WebGPUBackend;
  const isWebGL2 = renderer.backend instanceof THREE.WebGLBackend;
  const backendText = isWebGPU ? 'WebGPU' : isWebGL2 ? 'WebGL2' : 'Active';

  if (backendLabelEl) backendLabelEl.textContent = backendText;
  statusDotEl?.classList.toggle('is-fallback', !isWebGPU);

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(MATERIAL_CLEAR_COLORS.crimson, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 40);

  // Studio reflections from RoomEnvironment via PMREM
  let envRenderTarget: THREE.CubeRenderTarget;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnvironment = new RoomEnvironment();
  try {
    envRenderTarget = pmrem.fromScene(roomEnvironment, 0.04);
    scene.environment = envRenderTarget.texture;
  } catch (err) {
    roomEnvironment.dispose();
    pmrem.dispose();
    await renderer.dispose();
    showError(
      err instanceof Error
        ? `Environment lighting failed: ${err.message}`
        : 'Environment lighting initialization failed.',
    );
    return;
  }
  roomEnvironment.dispose();
  pmrem.dispose();

  let stage: ReturnType<typeof createStage>;
  try {
    stage = createStage(scene);
  } catch (err) {
    envRenderTarget.dispose();
    await renderer.dispose();
    showError(
      err instanceof Error
        ? `Stage initialization failed: ${err.message}`
        : 'Stage initialization failed.',
    );
    return;
  }

  let disposed = false;
  let activeMaterial: MaterialId = 'crimson';
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let isPlaying = !reducedMotionQuery.matches;

  // Pointer & smooth release state (x, y normalized -1..1 positive up; drag 0..1)
  let activePointerId: number | null = null;
  let targetX = 0;
  let targetY = 0;
  let targetDrag = 0;
  let currentX = 0;
  let currentY = 0;
  let currentDrag = 0;

  let simTime = 0;
  let lastFrameMs = performance.now();
  let fpsFrameCount = 0;
  let fpsSampleStartMs = performance.now();
  let needsStaticRender = true;

  function applySize(): void {
    if (!canvas) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    updateCameraProjection(camera, width, height);
    needsStaticRender = true;
  }

  function syncPlayButton(): void {
    if (!togglePlayBtn) return;
    togglePlayBtn.setAttribute('aria-pressed', String(!isPlaying));
    togglePlayBtn.setAttribute('aria-label', isPlaying ? 'Pause motion' : 'Play motion');
    if (!isPlaying && fpsLabelEl) {
      fpsLabelEl.textContent = 'Paused';
    } else {
      fpsFrameCount = 0;
      fpsSampleStartMs = performance.now();
    }
  }

  function selectMaterial(id: MaterialId): void {
    activeMaterial = id;
    stage.setMaterial(MATERIAL_META[id].label);
    document.documentElement.dataset.fabric = id;
    renderer.setClearColor(MATERIAL_CLEAR_COLORS[id], 1);
    themeMetaEl?.setAttribute('content', MATERIAL_META[id].theme);

    if (materialLabelEl) materialLabelEl.textContent = MATERIAL_META[id].label;
    for (const btn of swatchButtons) {
      btn.setAttribute('aria-checked', String(btn.dataset.material === id));
    }
    needsStaticRender = true;
  }

  function pointerToNormalized(clientX: number, clientY: number): { x: number; y: number } {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    return {
      x: clamp((clientX / w) * 2 - 1, -1, 1),
      y: clamp(-((clientY / h) * 2 - 1), -1, 1),
    };
  }

  function releasePointer(e?: PointerEvent): void {
    if (e && activePointerId !== null && e.pointerId !== activePointerId) return;
    if (activePointerId !== null && canvas?.hasPointerCapture(activePointerId)) {
      try {
        canvas.releasePointerCapture(activePointerId);
      } catch {
        // Ignore if already released
      }
    }
    activePointerId = null;
    targetDrag = 0;
    canvas?.classList.remove('is-dragging');
    if (!e || e.pointerType !== 'mouse') {
      targetX = 0;
      targetY = 0;
    }
    needsStaticRender = true;
  }

  canvas.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    activePointerId = e.pointerId;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore environments without pointer capture
    }
    const pos = pointerToNormalized(e.clientX, e.clientY);
    targetX = pos.x;
    targetY = pos.y;
    targetDrag = 1;
    canvas.classList.add('is-dragging');
    needsStaticRender = true;
  });

  canvas.addEventListener('pointermove', (e: PointerEvent) => {
    if (activePointerId !== null && e.pointerId === activePointerId) {
      const pos = pointerToNormalized(e.clientX, e.clientY);
      targetX = pos.x;
      targetY = pos.y;
      needsStaticRender = true;
      return;
    }
    if (e.pointerType === 'mouse' && activePointerId === null) {
      const pos = pointerToNormalized(e.clientX, e.clientY);
      targetX = pos.x;
      targetY = pos.y;
      needsStaticRender = true;
    }
  });

  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  canvas.addEventListener('lostpointercapture', releasePointer);
  canvas.addEventListener('pointerleave', (e: PointerEvent) => {
    if (activePointerId === null && e.pointerType === 'mouse') {
      targetX = 0;
      targetY = 0;
      needsStaticRender = true;
    }
  });

  for (const btn of swatchButtons) {
    btn.addEventListener('click', () => {
      const id = btn.dataset.material ?? '';
      if (isMaterialId(id) && id !== activeMaterial) {
        selectMaterial(id);
      }
    });
  }

  togglePlayBtn?.addEventListener('click', () => {
    isPlaying = !isPlaying;
    lastFrameMs = performance.now();
    syncPlayButton();
  });

  const canFullscreen = Boolean(
    document.fullscreenEnabled && document.documentElement.requestFullscreen,
  );
  if (toggleFullscreenBtn) {
    if (!canFullscreen) {
      toggleFullscreenBtn.hidden = true;
    } else {
      const syncFullscreen = () => {
        const active = Boolean(document.fullscreenElement);
        toggleFullscreenBtn.setAttribute('aria-pressed', String(active));
        toggleFullscreenBtn.setAttribute(
          'aria-label',
          active ? 'Exit fullscreen' : 'Enter fullscreen',
        );
      };
      const toggleFullscreen = async () => {
        try {
          if (document.fullscreenElement) {
            await document.exitFullscreen();
          } else {
            await document.documentElement.requestFullscreen();
          }
        } catch {
          // Ignore rejected fullscreen requests (e.g. browser policy)
        }
      };
      toggleFullscreenBtn.addEventListener('click', () => {
        void toggleFullscreen();
      });
      document.addEventListener('fullscreenchange', syncFullscreen);
      syncFullscreen();
    }
  }

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const isInteractive =
      target?.tagName === 'BUTTON' ||
      target?.tagName === 'INPUT' ||
      target?.tagName === 'TEXTAREA' ||
      target?.isContentEditable;

    if (e.code === 'Space' && !isInteractive) {
      e.preventDefault();
      isPlaying = !isPlaying;
      lastFrameMs = performance.now();
      syncPlayButton();
    } else if ((e.key === 'f' || e.key === 'F') && canFullscreen && !e.metaKey && !e.ctrlKey) {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      } else {
        void document.documentElement.requestFullscreen().catch(() => undefined);
      }
    } else if (e.key === '1') {
      selectMaterial('crimson');
    } else if (e.key === '2') {
      selectMaterial('midnight');
    } else if (e.key === '3') {
      selectMaterial('jade');
    }
  });

  const handleReducedMotionChange = (e: MediaQueryListEvent) => {
    isPlaying = !e.matches;
    syncPlayButton();
  };
  reducedMotionQuery.addEventListener('change', handleReducedMotionChange);

  renderer.onDeviceLost = (info) => {
    if (disposed) return;
    showError(
      `Graphics context lost (${info.api}): ${info.message || 'Reload to restore the 3D study.'}`,
    );
  };

  window.addEventListener('resize', applySize);
  const resizeObserver = new ResizeObserver(applySize);
  resizeObserver.observe(document.documentElement);

  applySize();
  selectMaterial('crimson');
  syncPlayButton();

  // Render poised opening frame before revealing
  stage.update(0, 0, 0, 0);
  renderer.render(scene, camera);
  requestAnimationFrame(() => document.body.classList.add('is-ready'));

  await renderer.setAnimationLoop((nowMs: number) => {
    if (disposed) return;

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const posAlpha = 1 - Math.exp(-dt * (activePointerId !== null ? 14 : 4.2));
    const dragAlpha = 1 - Math.exp(-dt * (targetDrag > currentDrag ? 10 : 3.8));

    currentX += (targetX - currentX) * posAlpha;
    currentY += (targetY - currentY) * posAlpha;
    currentDrag += (targetDrag - currentDrag) * dragAlpha;

    const settling =
      Math.abs(targetX - currentX) > 0.0015 ||
      Math.abs(targetY - currentY) > 0.0015 ||
      Math.abs(targetDrag - currentDrag) > 0.0015 ||
      activePointerId !== null;

    if (!isPlaying && !settling && !needsStaticRender) {
      return;
    }

    if (isPlaying) {
      simTime += dt;
    }

    needsStaticRender = false;
    stage.update(simTime, currentX, currentY, currentDrag);
    renderer.render(scene, camera);

    if (isPlaying && fpsLabelEl) {
      fpsFrameCount += 1;
      const elapsed = nowMs - fpsSampleStartMs;
      if (elapsed >= 450) {
        const fps = Math.round((fpsFrameCount * 1000) / elapsed);
        fpsLabelEl.textContent = `${fps} FPS`;
        fpsFrameCount = 0;
        fpsSampleStartMs = nowMs;
      }
    }
  });

  window.addEventListener('beforeunload', () => {
    disposed = true;
    resizeObserver.disconnect();
    reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
    void renderer.setAnimationLoop(null);
    envRenderTarget.dispose();
    void renderer.dispose();
  });
}

void main().catch((err: unknown) => {
  showError(err instanceof Error ? err.message : 'Unexpected error starting the 3D study.');
});
