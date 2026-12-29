import { diffuseColor, float, materialColor, materialRoughness, mx_noise_float, positionGeometry, vec3 } from 'three/tsl';
import type * as ThreeWebGPU from 'three/webgpu';

export type ThreeWebGPUModule = typeof ThreeWebGPU;

const FACE_MATERIAL_NAME = 'Mat_Face_Ref';
const NECK_MATERIAL_NAME = 'Mat_Skin';
const EYE_CORNEA_MATERIAL_NAME = 'Mat_Eye_Cornea_Ref';

// Balanced satin-velvet skin parameters shared by face and neck: natural warmth
// while holding sculpted key/shadow separation.
const SKIN_LOOK = {
  sheen: 0.22,
  sheenRoughness: 0.66,
  sheenColorHex: 0xf4cab8,
  specularIntensity: 0.45,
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

    if (isSkin) {
      // Copy every glTF map, including optional occlusion and alpha inputs.
      const skin = new THREE.MeshSSSNodeMaterial();
      const sourceClass = mat instanceof THREE.MeshPhysicalMaterial
        ? THREE.MeshPhysicalMaterial
        : THREE.MeshStandardMaterial;
      const defines = { ...skin.defines, ...mat.defines };
      sourceClass.prototype.copy.call(skin, mat);
      skin.defines = { ...skin.defines, ...defines };
      skin.metalness = 0;
      skin.flatShading = false;
      if (skin.roughnessMap === null) {
        skin.roughness = SKIN_LOOK.fallbackRoughness;
      }
      skin.sheen = SKIN_LOOK.sheen;
      skin.sheenRoughness = SKIN_LOOK.sheenRoughness;
      skin.sheenColor.copy(sheenColor);
      skin.specularIntensity = SKIN_LOOK.specularIntensity;
      skin.specularColor.copy(specularColor);
      skin.ior = SKIN_LOOK.ior;
      skin.clearcoat = SKIN_LOOK.clearcoat;
      skin.clearcoatRoughness = SKIN_LOOK.clearcoatRoughness;
      skin.envMapIntensity = SKIN_LOOK.envMapIntensity;
      boostTextureAnisotropy(THREE, skin, SKIN_LOOK.anisotropy);
      // Object coordinates keep skin grain attached when the pose or camera changes.
      // The face already owns a detailed roughness map. Exposed skin shares its
      // normal texture but needs roughness breakup at the same physical scale.
      if (mat.name === NECK_MATERIAL_NAME) {
        const grain = mx_noise_float(positionGeometry.mul(1180));
        const warmth = mx_noise_float(positionGeometry.mul(78));
        skin.roughnessNode = materialRoughness.add(grain.mul(0.14)).clamp(0.38, 0.76);
        skin.colorNode = materialColor.mul(
          vec3(1.03, 0.98, 0.96)
            .add(warmth.mul(vec3(0.11, 0.05, 0.03)))
            .add(grain.mul(0.115)),
        );
      }

      // Tint backlighting with the local pigment to preserve dark brows and lashes.
      skin.thicknessColorNode = diffuseColor.rgb.mul(vec3(0.94, 0.46, 0.29));
      skin.thicknessAttenuationNode = float(0.11);
      skin.thicknessDistortionNode = float(0.32);
      skin.thicknessPowerNode = float(2.5);
      skin.thicknessScaleNode = float(1.1);
      skin.thicknessAmbientNode = float(0.025);
      replaced.add(mat);
      upgraded.set(mat, skin);
      return skin;
    }

    const phys = upgradeStandardToPhysical(THREE, mat);
    if (phys !== mat) replaced.add(mat);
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
