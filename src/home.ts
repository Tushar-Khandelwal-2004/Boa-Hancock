import './home.css';

interface PlateSpec {
  readonly key: string;
  readonly path: string;
  readonly label: string;
  readonly alt: string;
  readonly caption: string;
}

interface ResolvedPlate extends PlateSpec {
  readonly url: string;
}

const PLATE_SPECS: readonly PlateSpec[] = [
  {
    key: 'full',
    path: '/private/full.png',
    label: 'Full figure',
    alt: 'Boa Hancock full-figure concept art reference study',
    caption: '01 · Full figure — Concept art',
  },
  {
    key: 'face',
    path: '/private/face.png',
    label: 'Portrait',
    alt: 'Boa Hancock portrait concept art reference study',
    caption: '02 · Portrait — Concept art',
  },
  {
    key: 'detail',
    path: '/private/detail.png',
    label: 'Costume',
    alt: 'Boa Hancock costume detail concept art reference study',
    caption: '03 · Costume — Concept art',
  },
];

function showEmblemFallback(): void {
  const controls = document.getElementById('view-controls');
  const stillFigure = document.getElementById('still-figure');
  const celestialFigure = document.getElementById('celestial-figure');
  const conceptDetail = document.getElementById('concept-detail');

  if (controls) {
    controls.replaceChildren();
    controls.hidden = true;
  }
  if (stillFigure) {
    stillFigure.hidden = true;
  }
  if (celestialFigure) {
    celestialFigure.hidden = false;
  }
  if (conceptDetail) {
    conceptDetail.textContent = 'Serpent emblem';
  }
}

function mountDevGallery(plates: ResolvedPlate[]): void {
  const controls = document.getElementById('view-controls');
  const stillFigure = document.getElementById('still-figure');
  const stillImage = document.getElementById('still-image');
  const stillCaption = document.getElementById('still-caption');
  const celestialFigure = document.getElementById('celestial-figure');
  const conceptDetail = document.getElementById('concept-detail');

  if (
    !controls ||
    !stillFigure ||
    !(stillImage instanceof HTMLImageElement) ||
    !stillCaption ||
    !celestialFigure ||
    plates.length === 0
  ) {
    showEmblemFallback();
    return;
  }

  let available = plates.slice();
  let activeKey = available[0].key;
  const buttons = new Map<string, HTMLButtonElement>();

  const syncPressedState = (): void => {
    for (const [key, button] of buttons) {
      button.setAttribute('aria-pressed', key === activeKey ? 'true' : 'false');
    }
  };

  const selectPlate = (key: string): void => {
    const plate = available.find((item) => item.key === key);
    if (!plate) {
      return;
    }
    activeKey = plate.key;
    syncPressedState();
    stillCaption.textContent = plate.caption;
    stillImage.alt = plate.alt;

    if (stillImage.getAttribute('src') !== plate.url) {
      stillImage.classList.add('is-switching');
      stillImage.src = plate.url;
    }
  };

  stillImage.addEventListener('load', () => {
    stillImage.classList.remove('is-switching');
  });

  stillImage.addEventListener('error', () => {
    stillImage.classList.remove('is-switching');
    const failedButton = buttons.get(activeKey);
    if (failedButton) {
      failedButton.remove();
      buttons.delete(activeKey);
    }
    available = available.filter((item) => item.key !== activeKey);

    if (available.length === 0) {
      showEmblemFallback();
      return;
    }
    selectPlate(available[0].key);
  });

  controls.replaceChildren();
  for (const plate of available) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'view-btn';
    button.textContent = plate.label;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => selectPlate(plate.key));
    buttons.set(plate.key, button);
    controls.appendChild(button);
  }

  celestialFigure.hidden = true;
  stillFigure.hidden = false;
  controls.hidden = false;
  if (conceptDetail) {
    conceptDetail.textContent = 'Local preview';
  }
  selectPlate(available[0].key);
}

if (import.meta.env.DEV) {
  const resolved: ResolvedPlate[] = PLATE_SPECS.map((spec) => ({
    ...spec,
    url: spec.path,
  }));

  mountDevGallery(resolved);
}
