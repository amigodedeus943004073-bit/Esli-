import * as THREE from 'three';
import { CutoutImage, ProcessedCutout } from './cutoutProcessor';

export interface RunnerAnimState {
  mode: 'idle' | 'run' | 'jump' | 'slide' | 'crash';
  facing: 'front' | 'back';
  runPhase: number;
  jumpProgress: number;
  jumpY: number;
  laneTilt: number;
  spinAngle: number;
  hasShield: boolean;
  hasMagnet: boolean;
  hasDouble: boolean;
  elapsed: number;
}

export interface RunnerRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  shadowMesh: THREE.Mesh;
  shieldMesh: THREE.Mesh;
  magnetRing: THREE.Mesh;
  updateAnimation: (state: RunnerAnimState) => void;
  dispose: () => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(10, 14, 24, 0.56)');
  grad.addColorStop(0.6, 'rgba(10, 14, 24, 0.22)');
  grad.addColorStop(1, 'rgba(10, 14, 24, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRunnerCharacter(
  cutout: ProcessedCutout,
  maxAnisotropy: number
): RunnerRig {
  const disposables = {
    geometries: [] as THREE.BufferGeometry[],
    materials: [] as THREE.Material[],
    textures: [] as THREE.Texture[],
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposables.textures.push(t);
    return t;
  };

  const makePoseMesh = (img: CutoutImage, heightScale: number): THREE.Mesh => {
    const tex = trackTex(new THREE.CanvasTexture(img.canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;

    const h = 1.94 * heightScale;
    const w = h * img.aspect;
    const geo = trackGeo(new THREE.PlaneGeometry(w, h));
    geo.translate(0, h * 0.5, 0);

    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.22,
        roughness: 0.85,
        metalness: 0.0,
        side: THREE.DoubleSide,
      })
    );

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.visible = false;
    return mesh;
  };

  const shadowTex = trackTex(createContactShadowTexture());

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const frontMeshA = makePoseMesh(cutout.frontRunA, 1.0);
  const frontMeshB = makePoseMesh(cutout.frontRunB, 1.0);
  const backStrideMesh = makePoseMesh(cutout.backRunStride, 1.0);
  const backPassMesh = makePoseMesh(cutout.backRunPass, 1.0);
  const backJumpMesh = makePoseMesh(cutout.backJump, 0.86);
  const backSlideMesh = makePoseMesh(cutout.backSlide, 0.72);

  bodyGroup.add(frontMeshA, frontMeshB, backStrideMesh, backPassMesh, backJumpMesh, backSlideMesh);

  const allPoseMeshes = [frontMeshA, frontMeshB, backStrideMesh, backPassMesh, backJumpMesh, backSlideMesh];
  const showOnly = (target: THREE.Mesh) => {
    for (let i = 0; i < allPoseMeshes.length; i++) {
      allPoseMeshes[i].visible = allPoseMeshes[i] === target;
    }
  };

  // Contact Shadow Disc
  const shadowMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.18, 1.18)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      })
    )
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.025;
  root.add(shadowMesh);

  // Power-Up Visuals
  const shieldMesh = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(1.22, 24, 18)),
    trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.26,
        roughness: 0.15,
        metalness: 0.1,
        depthWrite: false,
      })
    )
  );
  shieldMesh.position.y = 1.0;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  const magnetRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.86, 0.045, 10, 32)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.6,
      })
    )
  );
  magnetRing.rotation.x = Math.PI / 2;
  magnetRing.position.y = 0.24;
  magnetRing.visible = false;
  root.add(magnetRing);

  const updateAnimation = (state: RunnerAnimState) => {
    const { mode, facing, runPhase, jumpProgress, jumpY, laneTilt, spinAngle, hasShield, hasMagnet, elapsed } = state;

    const isBack = facing === 'back';
    const forwardLeanDir = isBack ? -1 : 1;

    const shadowScale = Math.max(0.42, 1 - jumpY * 0.22);
    shadowMesh.scale.setScalar(shadowScale);
    (shadowMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0.2, 0.72 - jumpY * 0.18);

    shieldMesh.visible = hasShield;
    if (hasShield) {
      shieldMesh.position.y = 1.0 + jumpY;
      shieldMesh.rotation.y = elapsed * 1.4;
      shieldMesh.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.03);
    }

    magnetRing.visible = hasMagnet;
    if (hasMagnet) {
      magnetRing.position.y = 0.24 + jumpY;
      magnetRing.rotation.z = elapsed * 3.5;
    }

    if (mode === 'idle') {
      // Fast realistic 2-leg jogging cycle on start screen!
      const jogPhase = elapsed * 10.5;
      const stride = Math.sin(jogPhase);
      const bounce = Math.abs(stride) * 0.075;
      showOnly(stride >= 0 ? frontMeshA : frontMeshB);

      bodyGroup.position.set(0, bounce, 0);
      bodyGroup.rotation.set(0.06, 0, stride * 0.035);
      bodyGroup.scale.set(1, 1, 1);
      return;
    }

    if (mode === 'run') {
      const stride = Math.sin(runPhase);
      const bounce = Math.abs(stride) * 0.095;
      const bankTilt = -THREE.MathUtils.clamp(laneTilt * 0.24, -0.34, 0.34);

      if (isBack) {
        // 4-phase realistic rear sprint cycle: [Stride R -> Pass -> Stride L -> Pass]
        const cycle = ((runPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const phaseSlot = Math.floor((cycle / (Math.PI * 2)) * 4);
        let mirrorX = 1;
        if (phaseSlot === 0) {
          showOnly(backStrideMesh);
          mirrorX = 1;
        } else if (phaseSlot === 1) {
          showOnly(backPassMesh);
          mirrorX = 1;
        } else if (phaseSlot === 2) {
          showOnly(backStrideMesh);
          mirrorX = -1;
        } else {
          showOnly(backPassMesh);
          mirrorX = -1;
        }
        bodyGroup.position.set(0, jumpY + bounce, 0);
        bodyGroup.rotation.set(forwardLeanDir * 0.16, spinAngle, stride * 0.045 + bankTilt);
        bodyGroup.scale.set(mirrorX, 1, 1);
      } else {
        // Fast alternating 2-frame front sprint cycle (Left knee / Right knee!)
        showOnly(stride >= 0 ? frontMeshA : frontMeshB);
        bodyGroup.position.set(0, jumpY + bounce, 0);
        bodyGroup.rotation.set(forwardLeanDir * 0.12, spinAngle, stride * 0.04 + bankTilt);
        bodyGroup.scale.set(1, 1, 1);
      }
      return;
    }

    if (mode === 'jump') {
      const bankTilt = -THREE.MathUtils.clamp(laneTilt * 0.22, -0.32, 0.32);
      if (isBack) {
        showOnly(backJumpMesh);
      } else {
        showOnly(frontMeshA);
      }
      const stretch = 1 + Math.sin(jumpProgress * Math.PI) * 0.05;
      bodyGroup.position.set(0, jumpY, 0);
      bodyGroup.rotation.set(forwardLeanDir * 0.08, spinAngle, bankTilt);
      bodyGroup.scale.set(1 / Math.sqrt(stretch), stretch, 1);
      return;
    }

    if (mode === 'slide') {
      const bankTilt = -THREE.MathUtils.clamp(laneTilt * 0.15, -0.25, 0.25);
      if (isBack) {
        showOnly(backSlideMesh);
        bodyGroup.position.set(0, 0, 0);
        bodyGroup.rotation.set(-0.14, 0, bankTilt);
        bodyGroup.scale.set(1, 1, 1);
      } else {
        showOnly(frontMeshB);
        bodyGroup.position.set(0, 0, 0);
        bodyGroup.rotation.set(0.22, 0, bankTilt);
        bodyGroup.scale.set(1.06, 0.62, 1);
      }
      return;
    }

    if (mode === 'crash') {
      showOnly(frontMeshA);
      bodyGroup.position.set(0, 0, 0);
      bodyGroup.rotation.set(0, 0, Math.sin(elapsed * 20) * 0.12);
      bodyGroup.scale.set(1, 1, 1);
    }
  };

  const dispose = () => {
    disposables.geometries.forEach((g) => g.dispose());
    disposables.materials.forEach((m) => m.dispose());
    disposables.textures.forEach((t) => t.dispose());
  };

  return {
    root,
    bodyGroup,
    shadowMesh,
    shieldMesh,
    magnetRing,
    updateAnimation,
    dispose,
  };
}
