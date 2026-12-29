import './home.css';

interface PlateSpec {
  readonly key: 'full' | 'face' | 'detail';
  readonly url: string;
  readonly label: string;
  readonly alt: string;
  readonly meta: string;
  readonly iconPath: string;
}

interface StudyViewer {
  resize(): void;
  render(): void;
  zoomBy(factor: number): void;
  frameFace(): void;
  resetView(): void;
  getZoomBounds(): { zoom: number; min: number; max: number };
  dispose(): void;
}

type ActiveMode = 'full' | 'face' | 'detail' | '3d' | 'emblem';

const MIN_IMG_ZOOM = 1;
const MAX_IMG_ZOOM = 3;
const IMG_ZOOM_STEP = 1.25;
const MAX_DPR = 2;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function createLineIcon(
  pathD: string,
  className = 'mode-icon',
  strokeWidth = '1.1',
): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  if (className) {
    svg.setAttribute('class', className);
  }
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', pathD);
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', strokeWidth);
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);
  return svg;
}

function setupFullscreenButton(): boolean {
  const btn = document.getElementById('toggle-fullscreen') as HTMLButtonElement | null;
  const canFullscreen = Boolean(
    document.fullscreenEnabled && document.documentElement.requestFullscreen,
  );

  if (!btn) {
    return canFullscreen;
  }

  if (!canFullscreen) {
    btn.hidden = true;
    return false;
  }

  const sync = (): void => {
    const active = Boolean(document.fullscreenElement);
    btn.setAttribute('aria-pressed', String(active));
    btn.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
    btn.title = active ? 'Exit fullscreen (F)' : 'Fullscreen (F)';
  };

  const toggle = async (): Promise<void> => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore rejected fullscreen requests (browser policy)
    }
  };

  btn.addEventListener('click', () => {
    void toggle();
  });
  document.addEventListener('fullscreenchange', sync);
  sync();
  return true;
}

const canFullscreen = setupFullscreenButton();

if (!import.meta.env.DEV) {
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target?.tagName === 'BUTTON' ||
      target?.tagName === 'INPUT' ||
      target?.tagName === 'TEXTAREA' ||
      target?.isContentEditable
    ) {
      return;
    }
    if ((e.key === 'f' || e.key === 'F') && canFullscreen && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      } else {
        void document.documentElement.requestFullscreen().catch(() => undefined);
      }
    }
  });
} else {
  const DEV_PLATES: readonly PlateSpec[] = [
    {
      key: 'full',
      url: '/private/full.png',
      label: 'Full figure',
      alt: 'Boa Hancock full-figure concept art reference study',
      meta: 'Concept art · Full figure',
      iconPath: 'M8 2.2A1.4 1.4 0 1 1 8 5A1.4 1.4 0 1 1 8 2.2ZM6.2 14L7 8.8L5.4 6.2H10.6L9 8.8L9.8 14',
    },
    {
      key: 'face',
      url: '/private/face.png',
      label: 'Portrait',
      alt: 'Boa Hancock portrait concept art reference study',
      meta: 'Concept art · Portrait',
      iconPath: 'M8 2.5A2.7 2.7 0 1 1 8 7.9A2.7 2.7 0 1 1 8 2.5ZM3.5 13.5C4.2 10.9 5.9 9.7 8 9.7C10.1 9.7 11.8 10.9 12.5 13.5',
    },
    {
      key: 'detail',
      url: '/private/detail.png',
      label: 'Costume',
      alt: 'Boa Hancock costume detail concept art reference study',
      meta: 'Concept art · Costume',
      iconPath: 'M8 2L13 8L8 14L3 8ZM8 5.2L10.3 8L8 10.8L5.7 8Z',
    },
  ];
  const LOCAL_MODEL_URL = '/private/character.glb';
  const CUBE_ICON_PATH =
    'M8 1.9L13.2 4.9V11.1L8 14.1L2.8 11.1V4.9ZM2.8 4.9L8 7.9L13.2 4.9M8 7.9V14.1';

  const modeControls = document.getElementById('mode-controls');
  const zoomControls = document.getElementById('zoom-controls');
  const zoomInBtn = document.getElementById('zoom-in') as HTMLButtonElement | null;
  const zoomOutBtn = document.getElementById('zoom-out') as HTMLButtonElement | null;
  const zoomResetBtn = document.getElementById('zoom-reset') as HTMLButtonElement | null;
  let frameFaceBtn: HTMLButtonElement | null = null;
  const stageMeta = document.getElementById('stage-meta');
  const stageMetaText = document.getElementById('stage-meta-text');
  const ambientLayer = document.getElementById('ambient-layer');
  const ambientImage = document.getElementById('ambient-image') as HTMLImageElement | null;
  const stillStage = document.getElementById('still-stage');
  const stillViewport = document.getElementById('still-viewport');
  const stillImage = document.getElementById('still-image') as HTMLImageElement | null;
  const studyStage = document.getElementById('study-stage');
  const studyCanvas = document.getElementById('study-canvas') as HTMLCanvasElement | null;
  const studyStatus = document.getElementById('study-status');
  const studyStatusText = document.getElementById('study-status-text');
  const studyRetryBtn = document.getElementById('study-retry') as HTMLButtonElement | null;
  const emblemStage = document.getElementById('emblem-stage');

  let availablePlates: PlateSpec[] = DEV_PLATES.slice();
  let activeMode: ActiveMode = 'full';
  const getCurrentMode = (): ActiveMode => activeMode;
  const modeButtons = new Map<string, HTMLButtonElement>();

  // Image zoom/pan state
  let imgZoom = 1;
  let imgPanX = 0;
  let imgPanY = 0;
  let imgPointerId: number | null = null;
  let imgDragStartX = 0;
  let imgDragStartY = 0;
  let imgPanStartX = 0;
  let imgPanStartY = 0;

  // Lazy-initialized reusable 3D study viewer state
  let viewer: StudyViewer | null = null;
  let viewerLoading = false;
  let viewerFailed = false;
  let lastViewerError: string | null = null;
  let pendingPortraitFrame = false;
  let viewerBackend = '3D';
  let disposeOnUnloadBound = false;

  const setMeta = (kind: 'concept' | 'blockout', text: string): void => {
    if (stageMeta) {
      stageMeta.dataset.kind = kind;
    }
    if (stageMetaText) {
      stageMetaText.textContent = text;
    }
  };

  const setStudyNotice = (text: string | null, showRetry = false): void => {
    if (!studyStatus || !studyStatusText) {
      return;
    }
    if (!text) {
      studyStatus.hidden = true;
      studyStatusText.textContent = '';
      if (studyRetryBtn) {
        studyRetryBtn.hidden = true;
      }
      return;
    }
    studyStatusText.textContent = text;
    studyStatus.hidden = false;
    if (studyRetryBtn) {
      studyRetryBtn.hidden = !showRetry;
    }
  };

  const syncZoomButtons = (): void => {
    if (!zoomControls || !zoomInBtn || !zoomOutBtn || !zoomResetBtn) {
      return;
    }
    if (activeMode === 'emblem' || (activeMode === '3d' && !viewer)) {
      zoomControls.hidden = true;
      if (frameFaceBtn) {
        frameFaceBtn.hidden = true;
      }
      return;
    }
    zoomControls.hidden = false;

    if (frameFaceBtn) {
      frameFaceBtn.hidden = !(activeMode === '3d' && viewer);
    }

    if (activeMode === '3d' && viewer) {
      const { zoom, min, max } = viewer.getZoomBounds();
      zoomOutBtn.disabled = zoom <= min + 0.01;
      zoomInBtn.disabled = zoom >= max - 0.01;
      zoomResetBtn.disabled = false;
    } else {
      zoomOutBtn.disabled = imgZoom <= MIN_IMG_ZOOM + 0.01;
      zoomInBtn.disabled = imgZoom >= MAX_IMG_ZOOM - 0.01;
      zoomResetBtn.disabled = imgZoom <= MIN_IMG_ZOOM + 0.01 && imgPanX === 0 && imgPanY === 0;
    }
  };

  const applyImageTransform = (): void => {
    if (!stillViewport || !stillImage) {
      return;
    }
    const rect = stillViewport.getBoundingClientRect();
    const baseW = stillImage.offsetWidth || rect.width;
    const baseH = stillImage.offsetHeight || rect.height;
    const maxPanX = Math.max(0, (baseW * imgZoom - rect.width) / 2);
    const maxPanY = Math.max(0, (baseH * imgZoom - rect.height) / 2);
    imgPanX = clamp(imgPanX, -maxPanX, maxPanX);
    imgPanY = clamp(imgPanY, -maxPanY, maxPanY);

    stillImage.style.setProperty('--img-zoom', String(imgZoom));
    stillImage.style.setProperty('--img-tx', `${imgPanX.toFixed(1)}px`);
    stillImage.style.setProperty('--img-ty', `${imgPanY.toFixed(1)}px`);
    stillViewport.classList.toggle('is-zoomed', imgZoom > MIN_IMG_ZOOM + 0.01);
    syncZoomButtons();
  };

  const resetImageView = (): void => {
    imgZoom = 1;
    imgPanX = 0;
    imgPanY = 0;
    applyImageTransform();
  };

  const setImageZoom = (next: number): void => {
    imgZoom = clamp(next, MIN_IMG_ZOOM, MAX_IMG_ZOOM);
    if (imgZoom <= MIN_IMG_ZOOM + 0.01) {
      imgPanX = 0;
      imgPanY = 0;
    }
    applyImageTransform();
  };

  const syncPressedState = (): void => {
    for (const [key, button] of modeButtons) {
      button.setAttribute('aria-pressed', key === activeMode ? 'true' : 'false');
    }
  };

  const showEmblem = (): void => {
    activeMode = 'emblem';
    syncPressedState();
    if (ambientLayer) ambientLayer.hidden = true;
    if (stillStage) stillStage.hidden = true;
    if (studyStage) studyStage.hidden = true;
    if (emblemStage) emblemStage.hidden = false;
    setMeta('concept', 'Concept art · Celestial emblem');
    syncZoomButtons();
  };

  const showPlate = (key: PlateSpec['key']): void => {
    const plate = availablePlates.find((item) => item.key === key);
    if (!plate || !stillStage || !stillImage) {
      showEmblem();
      return;
    }

    activeMode = plate.key;
    syncPressedState();
    if (emblemStage) emblemStage.hidden = true;
    if (studyStage) studyStage.hidden = true;
    if (ambientLayer) ambientLayer.hidden = false;
    stillStage.hidden = false;
    resetImageView();
    setMeta('concept', plate.meta);

    stillImage.alt = plate.alt;
    if (stillImage.getAttribute('src') !== plate.url) {
      stillImage.classList.add('is-switching');
      stillImage.src = plate.url;
    } else {
      stillImage.classList.remove('is-switching');
    }
    if (ambientImage) {
      if (ambientImage.getAttribute('src') !== plate.url) {
        ambientImage.classList.add('is-switching');
        ambientImage.src = plate.url;
      } else {
        ambientImage.classList.remove('is-switching');
      }
    }
    syncZoomButtons();
  };

  async function createStudyViewer(
    canvas: HTMLCanvasElement,
    onContextLost?: (api: string) => void,
  ): Promise<{
    instance: StudyViewer;
    backendLabel: string;
  }> {
    // Verify the local GLB exists and isn't Vite's HTML fallback before initializing WebGPU
    const response = await fetch(LOCAL_MODEL_URL, { method: 'GET' });
    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || contentType.includes('text/html')) {
      throw new Error('Local 3D blockout not found at /private/character.glb.');
    }

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength < 12) {
      throw new Error('Local 3D blockout file appears empty or incomplete.');
    }
    const magic = new DataView(buffer).getUint32(0, true);
    if (magic !== 0x46546c67) {
      throw new Error('Expected a binary GLB model at /private/character.glb.');
    }

    const [THREE, { GLTFLoader }, { RoomEnvironment }, { applyPortraitMaterials, disposeSceneResources }] = await Promise.all([
      import('three/webgpu'),
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/environments/RoomEnvironment.js'),
      import('./portraitMaterials'),
    ]);

    const gltf = await new GLTFLoader().parseAsync(buffer, '/private/');
    const modelRoot = gltf.scene;

    let renderer: InstanceType<typeof THREE.WebGPURenderer> | null = null;
    let scene: InstanceType<typeof THREE.Scene> | null = null;
    const lights: Array<
      | InstanceType<typeof THREE.HemisphereLight>
      | InstanceType<typeof THREE.DirectionalLight>
    > = [];
    let envRT: ReturnType<InstanceType<typeof THREE.PMREMGenerator>['fromScene']> | null = null;
    let discGeo: InstanceType<typeof THREE.CircleGeometry> | null = null;
    let discMat: InstanceType<typeof THREE.MeshBasicMaterial> | null = null;
    let ringGeo: InstanceType<typeof THREE.RingGeometry> | null = null;
    let ringMat: InstanceType<typeof THREE.MeshBasicMaterial> | null = null;

    const disposeLights = (): void => {
      for (const light of lights) {
        if (light instanceof THREE.DirectionalLight && light.castShadow) {
          light.shadow.map?.dispose();
          light.shadow.map = null;
          light.shadow.mapPass?.dispose();
          light.shadow.mapPass = null;
        }
        light.dispose();
      }
    };

    try {
      applyPortraitMaterials(THREE, modelRoot);
      modelRoot.updateMatrixWorld(true);

      const bounds = new THREE.Box3().setFromObject(modelRoot);
      if (bounds.isEmpty()) {
        throw new Error('Loaded GLB contains no visible geometry.');
      }

      const createRenderer = (forceWebGL: boolean) =>
        new THREE.WebGPURenderer({
          canvas,
          antialias: true,
          alpha: true,
          powerPreference: 'high-performance',
          forceWebGL,
        });

      renderer = createRenderer(false);
      try {
        await renderer.init();
      } catch {
        try {
          await renderer.dispose();
        } catch {
          // Ignore cleanup errors on failed init
        }
        renderer = null;
        renderer = createRenderer(true);
        await renderer.init();
      }

      const isWebGPU = renderer.backend instanceof THREE.WebGPUBackend;
      const backendLabel = isWebGPU ? 'WebGPU' : 'WebGL2';

      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.73;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);
      // Soft PCF shadows work across both WebGPU and WebGL2 fallback in three r188.
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;

      scene = new THREE.Scene();
      const activeScene = scene;
      activeScene.environmentIntensity = 0.215;

      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      try {
        envRT = pmrem.fromScene(roomEnv, 0.04);
      } finally {
        roomEnv.dispose();
        pmrem.dispose();
      }
      activeScene.environment = envRT.texture;

      // Sculpted studio lighting: balanced natural-warm key from viewer right with a single
      // controlled soft shadow, soft warm shadow fill and lifted chin bounce on viewer left,
      // moderate ambient wrap, and cool slate rims lifted for hair crown/edge separation.
      const hemi = new THREE.HemisphereLight(0xe8edf2, 0xa09e9c, 0.52);
      activeScene.add(hemi);
      lights.push(hemi);

      const keyLightDir = new THREE.Vector3(3.95, 2.55, 3.05).normalize();
      const keyLight = new THREE.DirectionalLight(0xfff8f2, 2.06);
      keyLight.castShadow = true;
      activeScene.add(keyLight);
      activeScene.add(keyLight.target);
      lights.push(keyLight);

      const fillLight = new THREE.DirectionalLight(0xe4eaf0, 0.68);
      fillLight.position.set(-3.55, 0.85, 2.75);
      activeScene.add(fillLight);
      lights.push(fillLight);

      const bounceLight = new THREE.DirectionalLight(0xe6e4e2, 0.54);
      bounceLight.position.set(-1.95, -2.25, 2.55);
      activeScene.add(bounceLight);
      lights.push(bounceLight);

      const rimLight = new THREE.DirectionalLight(0xd4e2f0, 1.36);
      rimLight.position.set(-2.3, 2.65, -3.55);
      activeScene.add(rimLight);
      lights.push(rimLight);

      const rimBackRight = new THREE.DirectionalLight(0xc2d8ea, 1.02);
      rimBackRight.position.set(2.65, 1.9, -3.25);
      activeScene.add(rimBackRight);
      lights.push(rimBackRight);

      // Center model Box3 at world origin inside pivot so yaw rotation turns character in place.
      // Use Head_Face horizontal center when present so a long cape does not swing the face off-center.
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const headObj = modelRoot.getObjectByName('Head_Face');
      let headCenterY = size.y * 0.405;
      if (headObj) {
        const headBounds = new THREE.Box3().setFromObject(headObj);
        if (!headBounds.isEmpty()) {
          const headCenter = headBounds.getCenter(new THREE.Vector3());
          center.x = headCenter.x;
          center.z = headCenter.z;
          headCenterY = headCenter.y - center.y;
        }
      }
      modelRoot.position.sub(center);

      // Enable soft portrait shadows only on opaque or alpha-tested meshes (skip cornea & pure transparent).
      modelRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) {
          return;
        }
        const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
        const shadowEligible = matList.some(
          (mat) =>
            mat &&
            mat.name !== 'Mat_Eye_Cornea_Ref' &&
            !(mat.transparent && mat.alphaTest <= 0),
        );
        obj.castShadow = shadowEligible;
        obj.receiveShadow = shadowEligible;
      });

      // Fit keyLight orthographic shadow camera tightly to the full body across all yaw angles
      // while centering its look target on the head region for portrait depth.
      const minX = bounds.min.x - center.x;
      const maxX = bounds.max.x - center.x;
      const minY = bounds.min.y - center.y;
      const maxY = bounds.max.y - center.y;
      const minZ = bounds.min.z - center.z;
      const maxZ = bounds.max.z - center.z;
      const shadowTargetY = clamp(headCenterY, minY, maxY);
      const maxHorizRadius = Math.max(
        size.x * 0.5,
        size.z * 0.5,
        0.01,
        Math.hypot(minX, minZ),
        Math.hypot(maxX, minZ),
        Math.hypot(minX, maxZ),
        Math.hypot(maxX, maxZ),
      );

      const cosTilt = Math.max(0.001, Math.hypot(keyLightDir.x, keyLightDir.z));
      const sinTilt = keyLightDir.y;
      const headToTop = Math.max(0, maxY - shadowTargetY);
      const headToBottom = Math.max(0, shadowTargetY - minY);
      const padX = Math.max(size.y * 0.04, 0.02);
      const padY = Math.max(size.y * 0.05, 0.02);
      const depthPad = Math.max(size.y * 0.12, 0.05);

      const halfW = maxHorizRadius + padX;
      const projTop = headToTop * cosTilt + maxHorizRadius * Math.abs(sinTilt) + padY;
      const projBottom = headToBottom * cosTilt + maxHorizRadius * Math.abs(sinTilt) + padY;
      const maxFwd =
        Math.max(headToTop * Math.max(0, sinTilt), headToBottom * Math.max(0, -sinTilt)) +
        maxHorizRadius * cosTilt;
      const minBack =
        -Math.max(headToBottom * Math.max(0, sinTilt), headToTop * Math.max(0, -sinTilt)) -
        maxHorizRadius * cosTilt;
      const shadowCamDist = maxFwd + depthPad + Math.max(size.y * 0.8, 0.5);

      keyLight.target.position.set(0, shadowTargetY, 0);
      keyLight.position.set(
        keyLightDir.x * shadowCamDist,
        shadowTargetY + keyLightDir.y * shadowCamDist,
        keyLightDir.z * shadowCamDist,
      );
      keyLight.target.updateMatrixWorld(true);
      keyLight.updateMatrixWorld(true);

      const isMobileLike =
        (window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
        Math.min(window.innerWidth, window.innerHeight) < 768;
      const shadowMapSize = isMobileLike ? 1024 : 2048;

      const keyShadow = keyLight.shadow;
      keyShadow.mapSize.set(shadowMapSize, shadowMapSize);
      keyShadow.camera.left = -halfW;
      keyShadow.camera.right = halfW;
      keyShadow.camera.top = projTop;
      keyShadow.camera.bottom = -projBottom;
      keyShadow.camera.near = Math.max(0.01, shadowCamDist - maxFwd - depthPad);
      keyShadow.camera.far = Math.max(
        keyShadow.camera.near + 0.1,
        shadowCamDist - minBack + depthPad,
      );
      keyShadow.camera.updateProjectionMatrix();
      keyShadow.bias = -0.00035;
      keyShadow.normalBias = clamp(size.y * 0.0055, 0.0025, 0.025);
      keyShadow.radius = isMobileLike ? 3 : 5;
      keyShadow.intensity = 0.28;

      const pivot = new THREE.Group();
      pivot.add(modelRoot);
      activeScene.add(pivot);

      // Subtle studio floor shadow disc & thin gold turntable ring
      const floorRadius = Math.max(size.x, size.z, 0.4) * 0.72;
      const floorY = -size.y * 0.5 - Math.max(0.002, size.y * 0.002);

      discGeo = new THREE.CircleGeometry(floorRadius * 1.15, 48);
      discGeo.rotateX(-Math.PI / 2);
      discMat = new THREE.MeshBasicMaterial({
        color: 0x020709,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      });
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.y = floorY;
      activeScene.add(disc);

      ringGeo = new THREE.RingGeometry(floorRadius * 0.96, floorRadius, 64);
      ringGeo.rotateX(-Math.PI / 2);
      ringMat = new THREE.MeshBasicMaterial({
        color: 0xc9a962,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = floorY + 0.001;
      activeScene.add(ring);

      const FOV_DEG = 34;
      const vFov = (FOV_DEG * Math.PI) / 180;
      const MIN_ZOOM = 0.65;
      const MAX_ZOOM = 5.2;
      const MIN_ELEV = -0.34;
      const MAX_ELEV = 0.55;
      const MAX_TARGET_Y = Math.max(0.05, size.y * 0.5);
      const MIN_TARGET_Y = -MAX_TARGET_Y;

      const camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.05, 50);

      let disposed = false;
      let rafId = 0;
      let baseDistance = 3;
      let zoom = 1;
      let yaw = 0;
      let elevation = 0; // eye level
      let targetY = 0;

      const activePointers = new Map<number, { x: number; y: number; mode: 'orbit' | 'pan' }>();
      let lastPinchDist = 0;

      const activeRenderer = renderer;
      const activeEnvRT = envRT;
      const activeDiscGeo = discGeo;
      const activeDiscMat = discMat;
      const activeRingGeo = ringGeo;
      const activeRingMat = ringMat;

      const updateCamera = (): void => {
        const distance = baseDistance / zoom;
        const cosE = Math.cos(elevation);
        camera.position.set(0, targetY + Math.sin(elevation) * distance, cosE * distance);
        camera.lookAt(0, targetY, 0);
        pivot.rotation.y = yaw;
      };

      const renderNow = (): void => {
        if (disposed) {
          return;
        }
        if (rafId !== 0) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        updateCamera();
        activeRenderer.render(activeScene, camera);
      };

      const scheduleRender = (): void => {
        if (disposed || rafId !== 0) {
          return;
        }
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          renderNow();
        });
      };

      const resize = (): void => {
        if (disposed) {
          return;
        }
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(1, Math.round(rect.width));
        const height = Math.max(1, Math.round(rect.height));
        const aspect = width / height;
        const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

        activeRenderer.setPixelRatio(dpr);
        activeRenderer.setSize(width, height, false);

        camera.aspect = aspect;

        // Fit full Box3 cleanly in both portrait and landscape viewports
        const pad = aspect < 0.85 ? 1.24 : 1.18;
        const halfY = Math.max(size.y * 0.5, 0.001) * pad;
        const halfSpan = Math.max(size.x, size.z, 0.001) * 0.5 * pad;
        const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * aspect);

        const distV = halfY / Math.tan(vFov * 0.5);
        const distH = halfSpan / Math.tan(hFov * 0.5);
        baseDistance = Math.max(distV, distH) + size.z * 0.35;

        camera.near = Math.max(0.01, baseDistance * 0.02);
        camera.far = Math.max(20, baseDistance * 12);
        camera.updateProjectionMatrix();
        scheduleRender();
      };

      const zoomBy = (factor: number): void => {
        zoom = clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM);
        scheduleRender();
        syncZoomButtons();
      };

      const frameFace = (): void => {
        yaw = 0;
        elevation = 0;
        targetY = clamp(size.y * 0.405, MIN_TARGET_Y, MAX_TARGET_Y);
        zoom = clamp(4.4, MIN_ZOOM, MAX_ZOOM);
        scheduleRender();
        syncZoomButtons();
      };

      const resetView = (): void => {
        yaw = 0;
        elevation = 0;
        targetY = 0;
        zoom = 1;
        scheduleRender();
        syncZoomButtons();
      };

      const getPointerDistance = (): number => {
        const pts = Array.from(activePointers.values());
        if (pts.length < 2) {
          return 0;
        }
        return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      };

      const onPointerDown = (e: PointerEvent): void => {
        const isRightButton = e.button === 2;
        const isLeftButton = e.button === 0;
        if (e.pointerType === 'mouse' && !isLeftButton && !isRightButton) {
          return;
        }
        const mode: 'orbit' | 'pan' = isRightButton || e.shiftKey ? 'pan' : 'orbit';
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, mode });
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if pointer capture is unavailable
        }
        if (activePointers.size === 2) {
          lastPinchDist = getPointerDistance();
        }
        canvas.classList.add('is-dragging');
      };

      const onPointerMove = (e: PointerEvent): void => {
        const prev = activePointers.get(e.pointerId);
        if (!prev) {
          return;
        }
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        prev.x = e.clientX;
        prev.y = e.clientY;

        if (activePointers.size === 1) {
          if (prev.mode === 'pan' || e.shiftKey) {
            // Vertical pan moves look target and camera together along world Y
            const distance = baseDistance / zoom;
            const viewHeight = Math.max(1, canvas.clientHeight);
            const worldPerPx = (2 * distance * Math.tan(vFov * 0.5)) / viewHeight;
            targetY = clamp(targetY + dy * worldPerPx, MIN_TARGET_Y, MAX_TARGET_Y);
          } else {
            // Horizontal drag turns the character; vertical drag gently shifts eye elevation
            yaw += dx * 0.0085;
            elevation = clamp(elevation + dy * 0.0055, MIN_ELEV, MAX_ELEV);
          }
          scheduleRender();
        } else if (activePointers.size >= 2) {
          const dist = getPointerDistance();
          if (lastPinchDist > 1 && dist > 1) {
            zoom = clamp(zoom * (dist / lastPinchDist), MIN_ZOOM, MAX_ZOOM);
            scheduleRender();
            syncZoomButtons();
          }
          lastPinchDist = dist;
        }
      };

      const onPointerEnd = (e: PointerEvent): void => {
        activePointers.delete(e.pointerId);
        if (activePointers.size < 2) {
          lastPinchDist = 0;
        }
        if (activePointers.size === 0) {
          canvas.classList.remove('is-dragging');
        }
        if (canvas.hasPointerCapture(e.pointerId)) {
          try {
            canvas.releasePointerCapture(e.pointerId);
          } catch {
            // Ignore if already released
          }
        }
      };

      const onWheel = (e: WheelEvent): void => {
        e.preventDefault();
        zoomBy(Math.exp(-e.deltaY * 0.0012));
      };

      const onDblClick = (): void => {
        resetView();
      };

      const onContextMenu = (e: MouseEvent): void => {
        e.preventDefault();
      };

      // Render initial frame before attaching listeners/observers so init failures do not leak them.
      resize();
      renderNow();

      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerEnd);
      canvas.addEventListener('pointercancel', onPointerEnd);
      canvas.addEventListener('lostpointercapture', onPointerEnd);
      canvas.addEventListener('wheel', onWheel, { passive: false });
      canvas.addEventListener('dblclick', onDblClick);
      canvas.addEventListener('contextmenu', onContextMenu);

      activeRenderer.onDeviceLost = (info) => {
        if (disposed) {
          return;
        }
        onContextLost?.(info.api);
      };

      const resizeObserver = new ResizeObserver(() => {
        if (activeMode === '3d') {
          resize();
        }
      });
      resizeObserver.observe(canvas);

      const dispose = (): void => {
        if (disposed) {
          return;
        }
        disposed = true;
        if (rafId !== 0) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        resizeObserver.disconnect();
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerEnd);
        canvas.removeEventListener('pointercancel', onPointerEnd);
        canvas.removeEventListener('lostpointercapture', onPointerEnd);
        canvas.removeEventListener('wheel', onWheel);
        canvas.removeEventListener('dblclick', onDblClick);
        canvas.removeEventListener('contextmenu', onContextMenu);

        disposeSceneResources(THREE, modelRoot, [activeEnvRT.texture]);
        activeScene.environment = null;
        activeScene.clear();
        disposeLights();
        activeDiscGeo.dispose();
        activeDiscMat.dispose();
        activeRingGeo.dispose();
        activeRingMat.dispose();
        activeEnvRT.dispose();
        void activeRenderer.dispose();
      };

      return {
        backendLabel,
        instance: {
          resize,
          render: scheduleRender,
          zoomBy,
          frameFace,
          resetView,
          getZoomBounds: () => ({ zoom, min: MIN_ZOOM, max: MAX_ZOOM }),
          dispose,
        },
      };
    } catch (err) {
      disposeSceneResources(THREE, modelRoot, envRT ? [envRT.texture] : []);
      if (scene) {
        scene.environment = null;
        scene.clear();
      }
      disposeLights();
      discGeo?.dispose();
      discMat?.dispose();
      ringGeo?.dispose();
      ringMat?.dispose();
      envRT?.dispose();
      if (renderer) {
        try {
          await renderer.dispose();
        } catch {
          // Ignore cleanup errors on failed init
        }
      }
      throw err;
    }
  }

  const handleViewerContextLost = (api: string): void => {
    if (viewer) {
      viewer.dispose();
      viewer = null;
    }
    viewerFailed = true;
    lastViewerError = `Graphics context lost (${api}).`;
    if (getCurrentMode() === '3d') {
      setMeta('blockout', '3D blockout · Context lost');
      setStudyNotice(lastViewerError, true);
      syncZoomButtons();
    }
  };

  const showStudyMode = async (forceRetry = false, framePortrait = false): Promise<void> => {
    if (!studyStage || !studyCanvas) {
      return;
    }

    if (framePortrait) {
      pendingPortraitFrame = true;
    } else if (!forceRetry) {
      pendingPortraitFrame = false;
    }

    activeMode = '3d';
    syncPressedState();
    if (ambientLayer) ambientLayer.hidden = true;
    if (stillStage) stillStage.hidden = true;
    if (emblemStage) emblemStage.hidden = true;
    studyStage.hidden = false;

    if (viewer) {
      setStudyNotice(null);
      setMeta('blockout', `3D blockout · ${viewerBackend}`);
      viewer.resize();
      if (pendingPortraitFrame) {
        pendingPortraitFrame = false;
        viewer.frameFace();
      } else {
        viewer.render();
      }
      syncZoomButtons();
      return;
    }

    if (viewerFailed && !forceRetry) {
      setMeta('blockout', '3D blockout · Unavailable');
      setStudyNotice(
        lastViewerError ?? 'Add /private/character.glb to preview the 3D blockout.',
        true,
      );
      syncZoomButtons();
      return;
    }

    if (viewerLoading) {
      setMeta('blockout', '3D blockout · Loading');
      syncZoomButtons();
      return;
    }

    viewerLoading = true;
    viewerFailed = false;
    lastViewerError = null;
    setMeta('blockout', '3D blockout · Loading');
    setStudyNotice('Loading 3D blockout…', false);
    syncZoomButtons();

    try {
      const created = await createStudyViewer(studyCanvas, handleViewerContextLost);
      viewer = created.instance;
      viewerBackend = created.backendLabel;

      if (!disposeOnUnloadBound) {
        disposeOnUnloadBound = true;
        window.addEventListener('beforeunload', () => {
          viewer?.dispose();
        });
      }

      if (getCurrentMode() === '3d') {
        setStudyNotice(null);
        setMeta('blockout', `3D blockout · ${viewerBackend}`);
        viewer.resize();
        if (pendingPortraitFrame) {
          pendingPortraitFrame = false;
          viewer.frameFace();
        } else {
          viewer.render();
        }
        syncZoomButtons();
      }
    } catch (err) {
      viewerFailed = true;
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to load /private/character.glb.';
      lastViewerError = message;
      if (getCurrentMode() === '3d') {
        setMeta('blockout', '3D blockout · Unavailable');
        setStudyNotice(message, true);
        syncZoomButtons();
      }
    } finally {
      viewerLoading = false;
    }
  };

  const selectMode = (mode: string): void => {
    if (mode === '3d') {
      void showStudyMode(false);
    } else if (mode === 'full' || mode === 'face' || mode === 'detail') {
      showPlate(mode);
    }
  };

  // Concept image events
  if (stillImage) {
    stillImage.addEventListener('load', () => {
      stillImage.classList.remove('is-switching');
      applyImageTransform();
    });

    stillImage.addEventListener('error', () => {
      stillImage.classList.remove('is-switching');
      if (activeMode !== 'full' && activeMode !== 'face' && activeMode !== 'detail') {
        return;
      }
      const failedKey = activeMode;
      const failedButton = modeButtons.get(failedKey);
      if (failedButton) {
        failedButton.remove();
        modeButtons.delete(failedKey);
      }
      availablePlates = availablePlates.filter((item) => item.key !== failedKey);

      if (availablePlates.length === 0) {
        showEmblem();
        return;
      }
      showPlate(availablePlates[0].key);
    });
  }

  if (ambientImage) {
    ambientImage.addEventListener('load', () => {
      ambientImage.classList.remove('is-switching');
    });
    ambientImage.addEventListener('error', () => {
      ambientImage.classList.add('is-switching');
    });
  }

  // Concept image zoom & pan interactions
  if (stillViewport) {
    stillViewport.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        if (activeMode === '3d' || activeMode === 'emblem') {
          return;
        }
        e.preventDefault();
        setImageZoom(imgZoom * Math.exp(-e.deltaY * 0.0014));
      },
      { passive: false },
    );

    stillViewport.addEventListener('dblclick', () => {
      if (activeMode === 'full' || activeMode === 'face' || activeMode === 'detail') {
        resetImageView();
      }
    });

    stillViewport.addEventListener('pointerdown', (e: PointerEvent) => {
      if (imgZoom <= MIN_IMG_ZOOM + 0.01) {
        return;
      }
      if (e.button !== 0 && e.pointerType === 'mouse') {
        return;
      }
      imgPointerId = e.pointerId;
      imgDragStartX = e.clientX;
      imgDragStartY = e.clientY;
      imgPanStartX = imgPanX;
      imgPanStartY = imgPanY;
      stillViewport.classList.add('is-panning');
      try {
        stillViewport.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unavailable
      }
    });

    stillViewport.addEventListener('pointermove', (e: PointerEvent) => {
      if (imgPointerId !== e.pointerId) {
        return;
      }
      imgPanX = imgPanStartX + (e.clientX - imgDragStartX);
      imgPanY = imgPanStartY + (e.clientY - imgDragStartY);
      applyImageTransform();
    });

    const endImgPan = (e: PointerEvent): void => {
      if (imgPointerId !== e.pointerId) {
        return;
      }
      imgPointerId = null;
      stillViewport.classList.remove('is-panning');
      if (stillViewport.hasPointerCapture(e.pointerId)) {
        try {
          stillViewport.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore if already released
        }
      }
    };

    stillViewport.addEventListener('pointerup', endImgPan);
    stillViewport.addEventListener('pointercancel', endImgPan);
    stillViewport.addEventListener('lostpointercapture', endImgPan);
  }

  if (zoomControls) {
    frameFaceBtn = document.createElement('button');
    frameFaceBtn.type = 'button';
    frameFaceBtn.className = 'zoom-btn';
    frameFaceBtn.hidden = true;
    frameFaceBtn.setAttribute('aria-label', 'Frame face');
    frameFaceBtn.title = 'Frame face';

    frameFaceBtn.appendChild(
      createLineIcon(
        'M2.2 5V2.2H5M11 2.2H13.8V5M13.8 11V13.8H11M5 13.8H2.2V11M8 4.4C6.3 4.4 5.3 5.7 5.3 7.4C5.3 9.7 6.5 11.6 8 11.6C9.5 11.6 10.7 9.7 10.7 7.4C10.7 5.7 9.7 4.4 8 4.4Z',
        '',
        '1.15',
      ),
    );

    frameFaceBtn.addEventListener('click', () => {
      if (activeMode === '3d' && viewer) {
        viewer.frameFace();
      }
    });

    zoomControls.insertBefore(frameFaceBtn, zoomControls.firstChild);
  }

  // Zoom button wiring (shared by concept image & 3D study)
  zoomInBtn?.addEventListener('click', () => {
    if (activeMode === '3d' && viewer) {
      viewer.zoomBy(IMG_ZOOM_STEP);
    } else if (activeMode !== 'emblem') {
      setImageZoom(imgZoom * IMG_ZOOM_STEP);
    }
  });

  zoomOutBtn?.addEventListener('click', () => {
    if (activeMode === '3d' && viewer) {
      viewer.zoomBy(1 / IMG_ZOOM_STEP);
    } else if (activeMode !== 'emblem') {
      setImageZoom(imgZoom / IMG_ZOOM_STEP);
    }
  });

  zoomResetBtn?.addEventListener('click', () => {
    if (activeMode === '3d' && viewer) {
      viewer.resetView();
    } else if (activeMode !== 'emblem') {
      resetImageView();
    }
  });

  studyRetryBtn?.addEventListener('click', () => {
    void showStudyMode(true);
  });

  window.addEventListener('resize', () => {
    if (activeMode === 'full' || activeMode === 'face' || activeMode === 'detail') {
      applyImageTransform();
    }
  });

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target?.tagName === 'BUTTON' ||
      target?.tagName === 'INPUT' ||
      target?.tagName === 'TEXTAREA' ||
      target?.isContentEditable ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey
    ) {
      return;
    }

    if (e.key === 'f' || e.key === 'F') {
      if (canFullscreen) {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => undefined);
        } else {
          void document.documentElement.requestFullscreen().catch(() => undefined);
        }
      }
      return;
    }

    if (e.key === '+' || e.key === '=') {
      if (activeMode === '3d' && viewer) {
        viewer.zoomBy(IMG_ZOOM_STEP);
      } else if (activeMode !== 'emblem') {
        setImageZoom(imgZoom * IMG_ZOOM_STEP);
      }
    } else if (e.key === '-') {
      if (activeMode === '3d' && viewer) {
        viewer.zoomBy(1 / IMG_ZOOM_STEP);
      } else if (activeMode !== 'emblem') {
        setImageZoom(imgZoom / IMG_ZOOM_STEP);
      }
    } else if (e.key === '0') {
      if (activeMode === '3d' && viewer) {
        viewer.resetView();
      } else if (activeMode !== 'emblem') {
        resetImageView();
      }
    } else if (e.key === '1' && modeButtons.has('full')) {
      selectMode('full');
    } else if (e.key === '2' && modeButtons.has('face')) {
      selectMode('face');
    } else if (e.key === '3' && modeButtons.has('detail')) {
      selectMode('detail');
    } else if (e.key === '4' && modeButtons.has('3d')) {
      selectMode('3d');
    }
  });

  // Build compact segmented controls in DEV only
  if (modeControls) {
    modeControls.replaceChildren();
    for (const plate of availablePlates) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-btn';
      btn.setAttribute('aria-pressed', 'false');
      btn.appendChild(createLineIcon(plate.iconPath));
      const label = document.createElement('span');
      label.textContent = plate.label;
      btn.appendChild(label);
      btn.addEventListener('click', () => selectMode(plate.key));
      modeButtons.set(plate.key, btn);
      modeControls.appendChild(btn);
    }

    const studyBtn = document.createElement('button');
    studyBtn.type = 'button';
    studyBtn.className = 'mode-btn';
    studyBtn.setAttribute('aria-pressed', 'false');
    studyBtn.appendChild(createLineIcon(CUBE_ICON_PATH));
    const studyLabel = document.createElement('span');
    studyLabel.textContent = '3D study';
    studyBtn.appendChild(studyLabel);
    studyBtn.addEventListener('click', () => selectMode('3d'));
    modeButtons.set('3d', studyBtn);
    modeControls.appendChild(studyBtn);

    modeControls.hidden = false;
  }

  const initialView = new URLSearchParams(window.location.search).get('view');
  if (initialView === '3d') {
    void showStudyMode(false);
  } else if (initialView === 'portrait3d') {
    void showStudyMode(false, true);
  } else {
    // Default to full-figure concept plate
    showPlate('full');
  }
}
