import type * as ThreeWebGPU from 'three/webgpu';

export type ThreeWebGPUModule = typeof ThreeWebGPU;

const FACE_MATERIAL_NAME = 'Mat_Face_Ref';
const NECK_MATERIAL_NAME = 'Mat_Skin';
const EYE_CORNEA_MATERIAL_NAME = 'Mat_Eye_Cornea_Ref';

// Balanced satin-velvet skin parameters shared by face and neck: natural warmth
// while holding sculpted key/shadow separation.
const SKIN_LOOK = {
  sheen: 0.16,
  sheenRoughness: 0.66,
  sheenColorHex: 0xf4cab8,
  specularIntensity: 0.37,
  specularColorHex: 0xfff4ea,
  ior: 1.4,
  clearcoat: 0,
  clearcoatRoughness: 1,
  fallbackRoughness: 0.57,
  envMapIntensity: 0.64,
  anisotropy: 4,
} as const;

// Mat_Eye_Cornea_Ref already carries a baked catchlight; lower cornea roughness (~0.19)
// with stronger IBL and restrained direct specular adds a tasteful wet glint without doubling it.
const EYE_CORNEA_LOOK = {
  sheen: 0,
  clearcoat: 0,
  clearcoatRoughness: 1,
  specularIntensity: 0.38,
  specularColorHex: 0xffffff,
  ior: 1.38,
  envMapIntensity: 1.15,
  roughness: 0.19,
  anisotropy: 8,
} as const;

function upgradeStandardToPhysical(
  THREE: ThreeWebGPUModule,
  source: ThreeWebGPU.MeshStandardMaterial,
): ThreeWebGPU.MeshPhysicalMaterial {
  if (source instanceof THREE.MeshPhysicalMaterial) {
    return source;
  }

  const next = new THREE.MeshPhysicalMaterial();
  const physicalDefines = next.defines ? { ...next.defines } : undefined;
  THREE.MeshStandardMaterial.prototype.copy.call(next, source);
  // MeshStandardMaterial.copy resets defines to { STANDARD: '' }, dropping PHYSICAL.
  next.defines = { ...source.defines, ...physicalDefines };
  return next;
}

function boostTextureAnisotropy(
  THREE: ThreeWebGPUModule,
  material: ThreeWebGPU.Material,
  minAnisotropy: number,
): void {
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture && value.anisotropy < minAnisotropy) {
      value.anisotropy = minAnisotropy;
    }
  }
}

export function applyPortraitMaterials(
  THREE: ThreeWebGPUModule,
  root: ThreeWebGPU.Object3D,
): void {
  const sheenColor = new THREE.Color(SKIN_LOOK.sheenColorHex);
  const specularColor = new THREE.Color(SKIN_LOOK.specularColorHex);
  const eyeSpecularColor = new THREE.Color(EYE_CORNEA_LOOK.specularColorHex);

  const upgraded = new Map<ThreeWebGPU.Material, ThreeWebGPU.Material>();
  const replaced = new Set<ThreeWebGPU.Material>();

  const tuneMaterial = (mat: ThreeWebGPU.Material): ThreeWebGPU.Material => {
    const cached = upgraded.get(mat);
    if (cached) {
      return cached;
    }

    if (!(mat instanceof THREE.MeshStandardMaterial)) {
      return mat;
    }

    const isSkin = mat.name === FACE_MATERIAL_NAME || mat.name === NECK_MATERIAL_NAME;
    const isEyeCornea = mat.name === EYE_CORNEA_MATERIAL_NAME;
    if (!isSkin && !isEyeCornea) {
      return mat;
    }

    const phys = upgradeStandardToPhysical(THREE, mat);
    if (phys !== mat) {
      replaced.add(mat);
    }

    if (isSkin) {
      phys.metalness = 0;
      phys.flatShading = false;
      if (phys.roughnessMap === null) {
        phys.roughness = SKIN_LOOK.fallbackRoughness;
      }
      phys.sheen = SKIN_LOOK.sheen;
      phys.sheenRoughness = SKIN_LOOK.sheenRoughness;
      phys.sheenColor.copy(sheenColor);
      phys.specularIntensity = SKIN_LOOK.specularIntensity;
      phys.specularColor.copy(specularColor);
      phys.ior = SKIN_LOOK.ior;
      phys.clearcoat = SKIN_LOOK.clearcoat;
      phys.clearcoatRoughness = SKIN_LOOK.clearcoatRoughness;
      phys.envMapIntensity = SKIN_LOOK.envMapIntensity;
      boostTextureAnisotropy(THREE, phys, SKIN_LOOK.anisotropy);
      phys.needsUpdate = true;
    } else if (isEyeCornea) {
      phys.metalness = 0;
      phys.roughness =
        phys.roughnessMap === null
          ? EYE_CORNEA_LOOK.roughness
          : Math.min(phys.roughness, EYE_CORNEA_LOOK.roughness);
      phys.sheen = EYE_CORNEA_LOOK.sheen;
      phys.clearcoat = EYE_CORNEA_LOOK.clearcoat;
      phys.clearcoatRoughness = EYE_CORNEA_LOOK.clearcoatRoughness;
      phys.specularIntensity = EYE_CORNEA_LOOK.specularIntensity;
      phys.specularColor.copy(eyeSpecularColor);
      phys.ior = EYE_CORNEA_LOOK.ior;
      phys.envMapIntensity = EYE_CORNEA_LOOK.envMapIntensity;
      boostTextureAnisotropy(THREE, phys, EYE_CORNEA_LOOK.anisotropy);
      phys.needsUpdate = true;
    }

    upgraded.set(mat, phys);
    return phys;
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) {
      return;
    }
    if (Array.isArray(obj.material)) {
      let changed = false;
      const nextList = obj.material.map((mat) => {
        const nextMat = tuneMaterial(mat);
        if (nextMat !== mat) {
          changed = true;
        }
        return nextMat;
      });
      if (changed) {
        obj.material = nextList;
      }
    } else {
      const nextMat = tuneMaterial(obj.material);
      if (nextMat !== obj.material) {
        obj.material = nextMat;
      }
    }
  });

  // Dispose only replaced material wrappers; textures remain owned by the new materials.
  for (const oldMat of replaced) {
    oldMat.dispose();
  }
}

export function disposeSceneResources(
  THREE: ThreeWebGPUModule,
  root: ThreeWebGPU.Object3D,
  skipTextures: readonly ThreeWebGPU.Texture[] = [],
): void {
  const skipSet = new Set(skipTextures);
  const geometries = new Set<ThreeWebGPU.BufferGeometry>();
  const materials = new Set<ThreeWebGPU.Material>();
  const textures = new Set<ThreeWebGPU.Texture>();

  root.traverse((obj) => {
    if (
      !(obj instanceof THREE.Mesh) &&
      !(obj instanceof THREE.Line) &&
      !(obj instanceof THREE.Points)
    ) {
      return;
    }
    if (obj.geometry) {
      geometries.add(obj.geometry);
    }
    if (!obj.material) {
      return;
    }
    const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of matList) {
      if (!mat) {
        continue;
      }
      materials.add(mat);
      for (const value of Object.values(mat)) {
        if (value instanceof THREE.Texture && !skipSet.has(value)) {
          textures.add(value);
        }
      }
    }
  });

  for (const mat of materials) {
    mat.dispose();
  }
  for (const tex of textures) {
    tex.dispose();
  }
  for (const geo of geometries) {
    geo.dispose();
  }
}
