import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ProcessedCutout } from './cutoutProcessor';
import { createRunnerCharacter, RunnerRig } from './runnerCharacter';
import { soundFX } from './soundEffects';
import {
  CHUNK_COUNT,
  CHUNK_LENGTH,
  createWorldResources,
  LANE_POSITIONS,
  ObstacleKind,
  PowerUpKind,
  WorldResources,
} from './worldBuilder';

export type GameStatus = 'menu' | 'playing' | 'paused' | 'gameover';
export type CameraMode = 'chase' | 'side34' | 'front';

export interface HudSnapshot {
  score: number;
  distance: number;
  coins: number;
  speedKmh: number;
  magnetLeft: number;
  shieldActive: boolean;
  doubleLeft: number;
  comboMessage: string | null;
}

export interface RunnerController {
  moveLeft: () => void;
  moveRight: () => void;
  jump: () => void;
  slide: () => void;
  resetRun: () => void;
}

interface RunnerViewportProps {
  cutout: ProcessedCutout;
  status: GameStatus;
  cameraMode: CameraMode;
  onHudUpdate: (hud: HudSnapshot) => void;
  onGameOver: (finalStats: { score: number; distance: number; coins: number }) => void;
  onControllerReady: (controller: RunnerController) => void;
  onContextError?: () => void;
}

interface ActiveObstacle {
  mesh: THREE.Group;
  kind: ObstacleKind;
  lane: number;
  z: number;
  hitProcessed: boolean;
}

interface ActiveCoin {
  mesh: THREE.Group;
  lane: number;
  baseX: number;
  baseY: number;
  z: number;
  collected: boolean;
}

interface ActivePowerUp {
  mesh: THREE.Group;
  kind: PowerUpKind;
  lane: number;
  z: number;
  collected: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  active: boolean;
}

// Pre-allocated math helpers (zero GC in render loop)
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _currentLook = new THREE.Vector3(0, 1.1, 0);

function detectSoftwareGl(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export function RunnerViewport({
  cutout,
  status,
  cameraMode,
  onHudUpdate,
  onGameOver,
  onControllerReady,
  onContextError,
}: RunnerViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const statusRef = useRef<GameStatus>(status);
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  const onHudUpdateRef = useRef(onHudUpdate);
  const onGameOverRef = useRef(onGameOver);
  const onContextErrorRef = useRef(onContextError);

  statusRef.current = status;
  cameraModeRef.current = cameraMode;
  onHudUpdateRef.current = onHudUpdate;
  onGameOverRef.current = onGameOver;
  onContextErrorRef.current = onContextError;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    const scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x9bd8ff);
    scene.background = skyColor;
    scene.fog = new THREE.FogExp2(0xb8e4ff, 0.0135);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 180);
    camera.position.set(0.3, 1.85, 4.4);
    camera.lookAt(_currentLook);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      onContextErrorRef.current?.();
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.appendChild(renderer.domElement);

    // Studio Environment Reflection Map
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    // 3-Point Lighting Rig (Warm sun key + cool sky/ground hemi + rim fill)
    const hemiLight = new THREE.HemisphereLight(0xbbe7ff, 0x7a6958, 0.78);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.65);
    sunLight.position.set(10, 18, 12);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 52;
    const d = 14;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    rimLight.position.set(-8, 7, -14);
    scene.add(rimLight);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const world: WorldResources = createWorldResources(maxAnisotropy);
    const runner: RunnerRig = createRunnerCharacter(cutout, maxAnisotropy);
    scene.add(runner.root);

    // Track chunks pool
    const chunks: THREE.Group[] = [];
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const z = (i - (CHUNK_COUNT - 2)) * -CHUNK_LENGTH;
      const chunk = world.createTrackChunk(z, i);
      chunks.push(chunk);
      scene.add(chunk);
    }

    // Chaser Boulder (visible in 'front' camera mode)
    const chaserBoulder = world.createChaserBoulder();
    chaserBoulder.position.set(0, 1.75, -4.6);
    chaserBoulder.visible = false;
    scene.add(chaserBoulder);

    // Pre-allocated particle pool (zero GC)
    const particleGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const coinParticleMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.5,
      roughness: 0.25,
    });
    const dustParticleMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.9,
    });
    const shieldParticleMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.6,
      roughness: 0.2,
    });
    const particles: Particle[] = [];
    for (let i = 0; i < 36; i++) {
      const mesh = new THREE.Mesh(particleGeo, coinParticleMat);
      mesh.visible = false;
      scene.add(mesh);
      particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4, active: false });
    }

    const spawnBurst = (x: number, y: number, z: number, count: number, kind: 'coin' | 'dust' | 'shield') => {
      const mat = kind === 'coin' ? coinParticleMat : kind === 'shield' ? shieldParticleMat : dustParticleMat;
      let spawned = 0;
      for (let i = 0; i < particles.length && spawned < count; i++) {
        const p = particles[i];
        if (!p.active) {
          p.active = true;
          p.life = 0;
          p.maxLife = kind === 'dust' ? 0.34 : 0.48;
          p.mesh.material = mat;
          p.mesh.position.set(x, y, z);
          p.mesh.scale.setScalar(1);
          p.mesh.visible = true;
          const angle = Math.random() * Math.PI * 2;
          const spd = kind === 'dust' ? 1.8 + Math.random() * 1.5 : 2.6 + Math.random() * 3.2;
          p.vx = Math.cos(angle) * spd;
          p.vy = 2.0 + Math.random() * 3.4;
          p.vz = Math.sin(angle) * spd;
          spawned++;
        }
      }
    };

    // Gameplay mutable state
    const obstacles: ActiveObstacle[] = [];
    const coins: ActiveCoin[] = [];
    const powerUps: ActivePowerUp[] = [];

    const state = {
      lane: 1, // 0, 1, 2
      playerX: 0,
      prevPlayerX: 0,
      jumpY: 0,
      velY: 0,
      isJumping: false,
      isSliding: false,
      slideTimer: 0,
      spinAngle: 0,
      spinTarget: 0,
      runPhase: 0,
      lastStepIdx: 0,
      speed: 14.5,
      distance: 0,
      score: 0,
      coins: 0,
      magnetLeft: 0,
      shieldActive: false,
      doubleLeft: 0,
      spawnCooldown: 0.7,
      lastHudPush: 0,
      comboMessage: null as string | null,
      comboTimer: 0,
      crashShake: 0,
      prevCamMode: cameraModeRef.current,
    };

    const showCombo = (msg: string) => {
      state.comboMessage = msg;
      state.comboTimer = 1.6;
    };

    const clearEntities = () => {
      for (const o of obstacles) scene.remove(o.mesh);
      obstacles.length = 0;
      for (const c of coins) scene.remove(c.mesh);
      coins.length = 0;
      for (const p of powerUps) scene.remove(p.mesh);
      powerUps.length = 0;
      for (const pt of particles) {
        pt.active = false;
        pt.mesh.visible = false;
      }
    };

    const resetRun = () => {
      clearEntities();
      state.lane = 1;
      state.playerX = 0;
      state.prevPlayerX = 0;
      state.jumpY = 0;
      state.velY = 0;
      state.isJumping = false;
      state.isSliding = false;
      state.slideTimer = 0;
      state.spinAngle = 0;
      state.spinTarget = 0;
      state.runPhase = 0;
      state.lastStepIdx = 0;
      state.speed = 14.5;
      state.distance = 0;
      state.score = 0;
      state.coins = 0;
      state.magnetLeft = 0;
      state.shieldActive = false;
      state.doubleLeft = 0;
      state.spawnCooldown = 0.75;
      state.comboMessage = null;
      state.comboTimer = 0;
      state.crashShake = 0;

      // Reset chunk positions smoothly
      for (let i = 0; i < chunks.length; i++) {
        chunks[i].position.z = (i - (CHUNK_COUNT - 2)) * -CHUNK_LENGTH;
      }
      runner.root.position.set(0, 0, 0);

      onHudUpdateRef.current({
        score: 0,
        distance: 0,
        coins: 0,
        speedKmh: 26,
        magnetLeft: 0,
        shieldActive: false,
        doubleLeft: 0,
        comboMessage: null,
      });
    };

    const moveLeft = () => {
      if (statusRef.current !== 'playing') return;
      if (state.lane > 0) {
        state.lane -= 1;
        soundFX.playLaneSwitch();
      }
    };

    const moveRight = () => {
      if (statusRef.current !== 'playing') return;
      if (state.lane < 2) {
        state.lane += 1;
        soundFX.playLaneSwitch();
      }
    };

    const jump = () => {
      if (statusRef.current !== 'playing') return;
      if (!state.isJumping) {
        state.isJumping = true;
        state.isSliding = false;
        state.slideTimer = 0;
        state.velY = 13.6;
        soundFX.playJump();
        spawnBurst(state.playerX, 0.15, 0, 6, 'dust');
        if (Math.random() < 0.25 || state.doubleLeft > 0) {
          state.spinTarget += Math.PI * 2;
        }
      }
    };

    const slide = () => {
      if (statusRef.current !== 'playing') return;
      if (state.isJumping) {
        // Instant fast-fall slam into slide
        state.velY = Math.min(state.velY, -24);
      }
      state.isSliding = true;
      state.slideTimer = 0.54;
      soundFX.playSlide();
      spawnBurst(state.playerX, 0.15, 0, 5, 'dust');
    };

    onControllerReady({ moveLeft, moveRight, jump, slide, resetRun });

    // Spawner logic (respects forward direction depending on camera mode)
    const spawnPattern = (isFrontMode: boolean) => {
      const spawnZ = isFrontMode ? 24 : -92;
      const stepSign = isFrontMode ? 1 : -1;

      const patternRoll = Math.random();
      const lanes = [0, 1, 2];

      if (patternRoll < 0.34) {
        // Pattern A: 1 Van + 1 Barrier + Coin arc in open lane
        const vanLane = Math.floor(Math.random() * 3);
        const otherLanes = lanes.filter((l) => l !== vanLane);
        const barrierLane = otherLanes[Math.floor(Math.random() * otherLanes.length)];
        const openLane = otherLanes.find((l) => l !== barrierLane)!;

        const vanMesh = world.createObstacle('van');
        vanMesh.position.set(LANE_POSITIONS[vanLane], 0, spawnZ);
        scene.add(vanMesh);
        obstacles.push({ mesh: vanMesh, kind: 'van', lane: vanLane, z: spawnZ, hitProcessed: false });

        if (Math.random() < 0.75) {
          const barMesh = world.createObstacle('barrier');
          barMesh.position.set(LANE_POSITIONS[barrierLane], 0, spawnZ);
          scene.add(barMesh);
          obstacles.push({ mesh: barMesh, kind: 'barrier', lane: barrierLane, z: spawnZ, hitProcessed: false });
        }

        for (let i = 0; i < 4; i++) {
          const cz = spawnZ + stepSign * (i * 2.3 - 2);
          const coinMesh = world.createCoin();
          coinMesh.position.set(LANE_POSITIONS[openLane], 0.85, cz);
          scene.add(coinMesh);
          coins.push({
            mesh: coinMesh,
            lane: openLane,
            baseX: LANE_POSITIONS[openLane],
            baseY: 0.85,
            z: cz,
            collected: false,
          });
        }
      } else if (patternRoll < 0.64) {
        // Pattern B: Jumpable Barrier with Coin Arc over it + Arch on adjacent lane
        const barLane = Math.floor(Math.random() * 3);
        const barMesh = world.createObstacle('barrier');
        barMesh.position.set(LANE_POSITIONS[barLane], 0, spawnZ);
        scene.add(barMesh);
        obstacles.push({ mesh: barMesh, kind: 'barrier', lane: barLane, z: spawnZ, hitProcessed: false });

        // Coin arc over barrier
        for (let i = -2; i <= 2; i++) {
          const cz = spawnZ + stepSign * i * 1.45;
          const arcY = 0.85 + (1 - (i * i) / 5.5) * 1.45;
          const coinMesh = world.createCoin();
          coinMesh.position.set(LANE_POSITIONS[barLane], arcY, cz);
          scene.add(coinMesh);
          coins.push({
            mesh: coinMesh,
            lane: barLane,
            baseX: LANE_POSITIONS[barLane],
            baseY: arcY,
            z: cz,
            collected: false,
          });
        }

        if (Math.random() < 0.6) {
          const archLane = lanes.filter((l) => l !== barLane)[Math.floor(Math.random() * 2)];
          const archMesh = world.createObstacle('arch');
          archMesh.position.set(LANE_POSITIONS[archLane], 0, spawnZ + stepSign * 4.5);
          scene.add(archMesh);
          obstacles.push({
            mesh: archMesh,
            kind: 'arch',
            lane: archLane,
            z: spawnZ + stepSign * 4.5,
            hitProcessed: false,
          });
        }
      } else if (patternRoll < 0.86) {
        // Pattern C: Overhead Arch (slide under!) with low coin line underneath
        const archLane = Math.floor(Math.random() * 3);
        const archMesh = world.createObstacle('arch');
        archMesh.position.set(LANE_POSITIONS[archLane], 0, spawnZ);
        scene.add(archMesh);
        obstacles.push({ mesh: archMesh, kind: 'arch', lane: archLane, z: spawnZ, hitProcessed: false });

        for (let i = -1; i <= 2; i++) {
          const cz = spawnZ + stepSign * i * 1.8;
          const coinMesh = world.createCoin();
          coinMesh.position.set(LANE_POSITIONS[archLane], 0.55, cz);
          scene.add(coinMesh);
          coins.push({
            mesh: coinMesh,
            lane: archLane,
            baseX: LANE_POSITIONS[archLane],
            baseY: 0.55,
            z: cz,
            collected: false,
          });
        }

        // Extra van in another lane
        const vanLane = lanes.filter((l) => l !== archLane)[Math.floor(Math.random() * 2)];
        const vanMesh = world.createObstacle('van');
        vanMesh.position.set(LANE_POSITIONS[vanLane], 0, spawnZ + stepSign * 2);
        scene.add(vanMesh);
        obstacles.push({ mesh: vanMesh, kind: 'van', lane: vanLane, z: spawnZ + stepSign * 2, hitProcessed: false });
      } else {
        // Pattern D: 2 Vans leaving 1 golden lane + PowerUp chance!
        const safeLane = Math.floor(Math.random() * 3);
        for (const l of lanes) {
          if (l !== safeLane) {
            const vanMesh = world.createObstacle('van');
            vanMesh.position.set(LANE_POSITIONS[l], 0, spawnZ);
            scene.add(vanMesh);
            obstacles.push({ mesh: vanMesh, kind: 'van', lane: l, z: spawnZ, hitProcessed: false });
          }
        }

        if (Math.random() < 0.52) {
          const kinds: PowerUpKind[] = ['magnet', 'shield', 'double'];
          const pKind = kinds[Math.floor(Math.random() * kinds.length)];
          const pMesh = world.createPowerUp(pKind);
          pMesh.position.set(LANE_POSITIONS[safeLane], 1.05, spawnZ);
          scene.add(pMesh);
          powerUps.push({ mesh: pMesh, kind: pKind, lane: safeLane, z: spawnZ, collected: false });
        } else {
          for (let i = 0; i < 5; i++) {
            const cz = spawnZ + stepSign * (i * 1.9);
            const coinMesh = world.createCoin();
            coinMesh.position.set(LANE_POSITIONS[safeLane], 0.85, cz);
            scene.add(coinMesh);
            coins.push({
              mesh: coinMesh,
              lane: safeLane,
              baseX: LANE_POSITIONS[safeLane],
              baseY: 0.85,
              z: cz,
              collected: false,
            });
          }
        }
      }
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Resize observer
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      onContextErrorRef.current?.();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const syncState = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (syncState === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;

      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const currentStatus = statusRef.current;
      const mode = cameraModeRef.current;
      const isFrontMode = mode === 'front';

      // Clear active entities if camera direction flips mid-run
      if (state.prevCamMode !== mode) {
        const wasFront = state.prevCamMode === 'front';
        if (wasFront !== isFrontMode && currentStatus === 'playing') {
          clearEntities();
          state.spawnCooldown = 0.55;
        }
        state.prevCamMode = mode;
      }

      if (currentStatus === 'playing') {
        // Progressive speed scaling (slightly gentler in front-chase mode for fair reaction time)
        const baseTargetSpeed = Math.min(28.5, 14.5 + state.distance * 0.015);
        state.speed = isFrontMode ? Math.min(22, baseTargetSpeed * 0.84) : baseTargetSpeed;

        const travel = state.speed * dt;
        const scrollDir = isFrontMode ? -1 : 1; // +Z moves toward camera; -Z moves toward back in front mode

        state.distance += travel * 0.7;
        const mult = state.doubleLeft > 0 ? 2 : 1;
        state.score += travel * 2.2 * mult;
        state.runPhase += dt * (state.speed * 1.18);

        // Footstep dust puff on each ground stride
        const stepIdx = Math.floor(state.runPhase / Math.PI);
        if (stepIdx !== state.lastStepIdx) {
          state.lastStepIdx = stepIdx;
          if (!state.isJumping && !state.isSliding) {
            const footSide = stepIdx % 2 === 0 ? -0.18 : 0.18;
            spawnBurst(state.playerX + footSide, 0.08, isFrontMode ? -0.25 : 0.25, 3, 'dust');
          }
        }

        // Timers
        if (state.magnetLeft > 0) state.magnetLeft = Math.max(0, state.magnetLeft - dt);
        if (state.doubleLeft > 0) state.doubleLeft = Math.max(0, state.doubleLeft - dt);
        if (state.comboTimer > 0) {
          state.comboTimer -= dt;
          if (state.comboTimer <= 0) state.comboMessage = null;
        }

        // Ultra-snappy lane lateral damping
        state.prevPlayerX = state.playerX;
        const targetX = LANE_POSITIONS[state.lane];
        state.playerX = THREE.MathUtils.damp(state.playerX, targetX, 26, dt);
        const laneVel = (state.playerX - state.prevPlayerX) / Math.max(dt, 0.001);

        // Snappy athletic jump physics
        if (state.isJumping) {
          state.jumpY += state.velY * dt;
          state.velY -= 42 * dt;
          if (state.jumpY <= 0) {
            state.jumpY = 0;
            state.velY = 0;
            state.isJumping = false;
            spawnBurst(state.playerX, 0.1, 0, 5, 'dust');
          }
        }

        // Fast celebratory spin interpolation
        state.spinAngle = THREE.MathUtils.damp(state.spinAngle, state.spinTarget, 14, dt);

        // Slide timer
        if (state.isSliding) {
          state.slideTimer -= dt;
          if (state.slideTimer <= 0) {
            state.isSliding = false;
          }
        }

        // Scroll & recycle track chunks seamlessly
        const minZ = -(CHUNK_COUNT - 1) * CHUNK_LENGTH * 0.5 - CHUNK_LENGTH;
        const maxZ = CHUNK_LENGTH * 1.5;
        for (const chunk of chunks) {
          chunk.position.z += scrollDir * travel;
          if (scrollDir > 0 && chunk.position.z > maxZ) {
            chunk.position.z -= CHUNK_COUNT * CHUNK_LENGTH;
          } else if (scrollDir < 0 && chunk.position.z < minZ) {
            chunk.position.z += CHUNK_COUNT * CHUNK_LENGTH;
          }
        }

        // Spawner countdown
        state.spawnCooldown -= dt;
        if (state.spawnCooldown <= 0) {
          spawnPattern(isFrontMode);
          state.spawnCooldown = THREE.MathUtils.clamp(18.5 / state.speed, 0.68, 1.32);
        }

        // Update Obstacles & Check Collisions
        const playerTop = state.isSliding ? 0.95 : state.jumpY + 1.75;
        const playerBottom = state.jumpY;

        for (let i = obstacles.length - 1; i >= 0; i--) {
          const obs = obstacles[i];
          obs.z += scrollDir * travel;
          obs.mesh.position.z = obs.z;

          const halfDepth = obs.kind === 'van' ? 1.75 : 0.45;
          const inZ = Math.abs(obs.z) < halfDepth;
          const inX = Math.abs(state.playerX - LANE_POSITIONS[obs.lane]) < 0.98;

          if (!obs.hitProcessed && inZ && inX) {
            let collided = false;
            if (obs.kind === 'barrier') {
              collided = playerBottom < 0.95;
            } else if (obs.kind === 'arch') {
              collided = playerTop > 1.08;
            } else {
              collided = playerBottom < 2.15;
            }

            if (collided) {
              obs.hitProcessed = true;
              if (state.shieldActive) {
                state.shieldActive = false;
                soundFX.playShieldBreak();
                spawnBurst(state.playerX, 1.0 + state.jumpY, 0, 16, 'shield');
                showCombo('Escudo Absorveu!');
                scene.remove(obs.mesh);
                obstacles.splice(i, 1);
                continue;
              } else {
                soundFX.playCrash();
                state.crashShake = 0.5;
                onGameOverRef.current({
                  score: Math.round(state.score),
                  distance: Math.round(state.distance),
                  coins: state.coins,
                });
              }
            }
          }

          if ((scrollDir > 0 && obs.z > 16) || (scrollDir < 0 && obs.z < -18)) {
            scene.remove(obs.mesh);
            obstacles.splice(i, 1);
          }
        }

        // Update Coins (with Magnet attraction!)
        for (let i = coins.length - 1; i >= 0; i--) {
          const coin = coins[i];
          coin.z += scrollDir * travel;
          coin.mesh.rotation.y = elapsed * 3.8 + i * 0.4;

          if (state.magnetLeft > 0 && !coin.collected && Math.abs(coin.z) < 12) {
            coin.baseX = THREE.MathUtils.damp(coin.baseX, state.playerX, 10, dt);
            coin.baseY = THREE.MathUtils.damp(coin.baseY, state.jumpY + 0.95, 10, dt);
            coin.z = THREE.MathUtils.damp(coin.z, 0, 6, dt);
          }

          coin.mesh.position.set(coin.baseX, coin.baseY + Math.sin(elapsed * 4 + i) * 0.08, coin.z);

          const dx = Math.abs(state.playerX - coin.baseX);
          const dy = Math.abs(state.jumpY + 0.95 - coin.baseY);
          const dz = Math.abs(coin.z);

          if (!coin.collected && dx < 1.1 && dy < 1.25 && dz < 1.1) {
            coin.collected = true;
            const bonus = state.doubleLeft > 0 ? 2 : 1;
            state.coins += bonus;
            state.score += 15 * bonus;
            soundFX.playCoin();
            spawnBurst(coin.baseX, coin.baseY, coin.z, 7, 'coin');
            scene.remove(coin.mesh);
            coins.splice(i, 1);
            continue;
          }

          if ((scrollDir > 0 && coin.z > 14) || (scrollDir < 0 && coin.z < -14)) {
            scene.remove(coin.mesh);
            coins.splice(i, 1);
          }
        }

        // Update PowerUps
        for (let i = powerUps.length - 1; i >= 0; i--) {
          const pu = powerUps[i];
          pu.z += scrollDir * travel;
          pu.mesh.position.set(LANE_POSITIONS[pu.lane], 1.1 + Math.sin(elapsed * 3.5) * 0.14, pu.z);
          pu.mesh.rotation.y = elapsed * 2.4;

          const dx = Math.abs(state.playerX - LANE_POSITIONS[pu.lane]);
          const dz = Math.abs(pu.z);
          if (!pu.collected && dx < 1.15 && dz < 1.15 && state.jumpY < 1.8) {
            pu.collected = true;
            soundFX.playPowerUp();
            state.spinTarget += Math.PI * 2;
            if (pu.kind === 'magnet') {
              state.magnetLeft = 8.5;
              showCombo('Ímã de Moedas!');
            } else if (pu.kind === 'shield') {
              state.shieldActive = true;
              showCombo('Escudo Ativo!');
            } else {
              state.doubleLeft = 10;
              showCombo('Pontos 2x!');
            }
            spawnBurst(LANE_POSITIONS[pu.lane], 1.1, pu.z, 12, 'shield');
            scene.remove(pu.mesh);
            powerUps.splice(i, 1);
            continue;
          }

          if ((scrollDir > 0 && pu.z > 14) || (scrollDir < 0 && pu.z < -14)) {
            scene.remove(pu.mesh);
            powerUps.splice(i, 1);
          }
        }

        // Update Character Transform & Animation
        runner.root.position.set(state.playerX, 0, 0);
        const targetRotY = mode === 'side34' ? 0.62 : 0;
        runner.root.rotation.y = THREE.MathUtils.damp(runner.root.rotation.y, targetRotY, 10, dt);
        runner.updateAnimation({
          mode: state.isSliding ? 'slide' : state.isJumping ? 'jump' : 'run',
          facing: isFrontMode ? 'front' : 'back',
          runPhase: state.runPhase,
          jumpProgress: state.isJumping ? THREE.MathUtils.clamp(state.jumpY / 2.2, 0, 1) : 0,
          jumpY: state.jumpY,
          laneTilt: laneVel * 0.12,
          spinAngle: state.spinAngle,
          hasShield: state.shieldActive,
          hasMagnet: state.magnetLeft > 0,
          hasDouble: state.doubleLeft > 0,
          elapsed,
        });

        // Chaser Boulder in front mode
        chaserBoulder.visible = isFrontMode;
        if (isFrontMode) {
          chaserBoulder.position.x = THREE.MathUtils.damp(chaserBoulder.position.x, state.playerX * 0.7, 5, dt);
          chaserBoulder.rotation.x += travel * 0.55;
        }

        // Throttled HUD sync (~15 Hz)
        if (elapsed - state.lastHudPush > 0.065) {
          state.lastHudPush = elapsed;
          onHudUpdateRef.current({
            score: Math.round(state.score),
            distance: Math.round(state.distance),
            coins: state.coins,
            speedKmh: Math.round(state.speed * 1.8),
            magnetLeft: Math.ceil(state.magnetLeft),
            shieldActive: state.shieldActive,
            doubleLeft: Math.ceil(state.doubleLeft),
            comboMessage: state.comboMessage,
          });
        }
      } else if (currentStatus === 'menu') {
        chaserBoulder.visible = false;
        // Gently scroll boulevard behind the jogging hero on the start screen
        const menuTravel = 4.2 * dt;
        for (const chunk of chunks) {
          chunk.position.z -= menuTravel;
          if (chunk.position.z < -(CHUNK_COUNT - 1) * CHUNK_LENGTH * 0.5 - CHUNK_LENGTH) {
            chunk.position.z += CHUNK_COUNT * CHUNK_LENGTH;
          }
        }
        runner.root.position.set(0, 0, 0);
        runner.root.rotation.y = 0; // Face camera cleanly on Title screen!
        runner.updateAnimation({
          mode: 'idle',
          facing: 'front',
          runPhase: 0,
          jumpProgress: 0,
          jumpY: 0,
          laneTilt: 0,
          spinAngle: 0,
          hasShield: false,
          hasMagnet: false,
          hasDouble: false,
          elapsed,
        });
      } else if (currentStatus === 'gameover') {
        chaserBoulder.visible = false;
        if (state.crashShake > 0) state.crashShake = Math.max(0, state.crashShake - dt);
        runner.root.rotation.y = THREE.MathUtils.damp(runner.root.rotation.y, 0, 7, dt);
        runner.updateAnimation({
          mode: 'crash',
          facing: 'front',
          runPhase: 0,
          jumpProgress: 0,
          jumpY: 0,
          laneTilt: 0,
          spinAngle: 0,
          hasShield: false,
          hasMagnet: false,
          hasDouble: false,
          elapsed,
        });
      }

      // Particle simulation
      for (const p of particles) {
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.vy -= 12 * dt;
        p.mesh.rotation.x += 6 * dt;
        p.mesh.rotation.y += 6 * dt;
        const scale = Math.max(0.01, 1 - p.life / p.maxLife);
        p.mesh.scale.setScalar(scale);
      }

      // Animate waving Angola flags in the breeze
      for (let i = 0; i < world.wavingFlags.length; i++) {
        const flag = world.wavingFlags[i];
        const baseY = (flag.userData.baseRotY as number) || 0;
        const phase = (flag.userData.phaseOffset as number) || 0;
        flag.rotation.y = baseY + Math.sin(elapsed * 4.5 + phase) * 0.18;
      }

      // Camera Choreography (smooth exponential damping)
      if (currentStatus === 'menu') {
        _camTargetPos.set(0.65 + Math.sin(elapsed * 0.45) * 0.35, 1.75, 4.75);
        _camTargetLook.set(-0.35, 1.05, 0);
      } else if (currentStatus === 'gameover') {
        const shakeX = state.crashShake > 0 ? Math.sin(elapsed * 55) * state.crashShake * 0.4 : 0;
        _camTargetPos.set(state.playerX + 0.55 + shakeX, 1.85, 4.5);
        _camTargetLook.set(state.playerX, 1.0, 0);
      } else if (mode === 'front') {
        _camTargetPos.set(state.playerX * 0.45, 8.6, 21.8);
        _camTargetLook.set(state.playerX * 0.3, 1.0, 7.2);
      } else if (mode === 'side34') {
        _camTargetPos.set(5.4 + state.playerX * 0.35, 3.5 + state.jumpY * 0.25, 4.6);
        _camTargetLook.set(state.playerX * 0.3, 1.2 + state.jumpY * 0.15, -7.2);
      } else {
        // Default 'chase'
        _camTargetPos.set(state.playerX * 0.55, 3.65 + state.jumpY * 0.35, 6.2);
        _camTargetLook.set(state.playerX * 0.35, 1.25 + state.jumpY * 0.2, -9.5);
      }

      camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, 7.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, 7.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, 7.5, dt);

      _currentLook.x = THREE.MathUtils.damp(_currentLook.x, _camTargetLook.x, 9, dt);
      _currentLook.y = THREE.MathUtils.damp(_currentLook.y, _camTargetLook.y, 9, dt);
      _currentLook.z = THREE.MathUtils.damp(_currentLook.z, _camTargetLook.z, 9, dt);
      camera.lookAt(_currentLook);

      // Dynamic FOV widening with speed
      const targetFov = currentStatus === 'playing' ? 56 + (state.speed - 14.5) * 0.55 : 52;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5, dt);
        camera.updateProjectionMatrix();
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      clearEntities();
      particleGeo.dispose();
      coinParticleMat.dispose();
      dustParticleMat.dispose();
      shieldParticleMat.dispose();
      runner.dispose();
      world.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [cutout, onControllerReady]);

  return <div ref={mountRef} className="w-full h-full" />;
}
