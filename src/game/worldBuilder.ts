import * as THREE from 'three';

export const LANE_WIDTH = 2.65;
export const LANE_POSITIONS = [-LANE_WIDTH, 0, LANE_WIDTH] as const;
export const CHUNK_LENGTH = 26;
export const CHUNK_COUNT = 6;

export type ObstacleKind = 'barrier' | 'arch' | 'van';
export type PowerUpKind = 'magnet' | 'shield' | 'double';

export interface WorldResources {
  createTrackChunk: (zOffset: number, index: number) => THREE.Group;
  createObstacle: (kind: ObstacleKind) => THREE.Group;
  createCoin: () => THREE.Group;
  createPowerUp: (kind: PowerUpKind) => THREE.Group;
  createChaserBoulder: () => THREE.Group;
  wavingFlags: THREE.Mesh[];
  dispose: () => void;
}

const PLAQUE_ENTRIES = [
  { main: 'Esli', sub: 'SMVM' },
  { main: 'Eloana', sub: 'SMVM' },
  { main: 'Ana', sub: 'SMVM' },
  { main: 'SMVM', sub: 'ANGOLA' },
  { main: 'SMVM · Esli', sub: 'ANGOLA' },
  { main: 'SMVM · Eloana', sub: 'ANGOLA' },
  { main: 'SMVM · Ana', sub: 'ANGOLA' },
];

function drawAngolaEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number) {
  ctx.save();
  ctx.strokeStyle = '#ffcb00';
  ctx.fillStyle = '#ffcb00';

  // Half cogwheel on the right
  ctx.lineWidth = Math.max(2, radius * 0.16);
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.72, -Math.PI * 0.55, Math.PI * 0.55);
  ctx.stroke();

  for (let i = -3; i <= 3; i++) {
    const a = (i / 3) * (Math.PI * 0.45);
    const tx = cx + Math.cos(a) * radius * 0.86;
    const ty = cy + Math.sin(a) * radius * 0.86;
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(a);
    ctx.fillRect(-radius * 0.08, -radius * 0.09, radius * 0.22, radius * 0.18);
    ctx.restore();
  }

  // Crossed machete blade
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.68);
  ctx.beginPath();
  ctx.moveTo(-radius * 0.82, radius * 0.14);
  ctx.lineTo(radius * 0.55, -radius * 0.14);
  ctx.lineTo(radius * 0.78, -radius * 0.04);
  ctx.lineTo(radius * 0.52, radius * 0.12);
  ctx.lineTo(-radius * 0.82, radius * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Five-pointed golden star
  const starR = radius * 0.28;
  const innerR = starR * 0.42;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? starR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const sx = cx - radius * 0.06 + Math.cos(angle) * r;
    const sy = cy - radius * 0.14 + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawAngolaFlag(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.fillStyle = '#cc092f';
  ctx.fillRect(x, y, w, h * 0.5);
  ctx.fillStyle = '#08090c';
  ctx.fillRect(x, y + h * 0.5, w, h * 0.5);
  drawAngolaEmblem(ctx, x + w * 0.5, y + h * 0.5, Math.min(w, h) * 0.34);
  ctx.restore();
}

function createAngolaFlagTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  drawAngolaFlag(ctx, 0, 0, 512, 320);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createPlaqueTexture(
  mainText: string,
  subText: string,
  variant: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const palettes = [
    { bg: '#0f172a', border: '#facc15', main: '#ffffff', badgeBg: '#cc092f', badgeText: '#fef08a' },
    { bg: '#1e293b', border: '#38bdf8', main: '#f8fafc', badgeBg: '#f59e0b', badgeText: '#0f172a' },
    { bg: '#18181b', border: '#ef4444', main: '#fef08a', badgeBg: '#cc092f', badgeText: '#ffffff' },
  ];
  const pal = palettes[variant % palettes.length];

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 236);

  // Angola flag badge on the left
  drawAngolaFlag(ctx, 28, 42, 118, 78);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 42, 118, 78);

  // SMVM / Sub badge on top right
  ctx.fillStyle = pal.badgeBg;
  ctx.fillRect(164, 42, 316, 46);
  ctx.fillStyle = pal.badgeText;
  ctx.font = 'bold 28px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(subText, 322, 66);

  // Main randomized name (Esli, Eloana, Ana, SMVM...)
  ctx.fillStyle = pal.main;
  ctx.font = 'bold 64px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(mainText, 256, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createPortalBannerTexture(mainName: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 192);

  ctx.strokeStyle = '#ffcb00';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 1012, 180);

  // Angola flags flanking both sides
  drawAngolaFlag(ctx, 26, 36, 180, 120);
  drawAngolaFlag(ctx, 818, 36, 180, 120);

  ctx.fillStyle = '#ffcb00';
  ctx.font = 'bold 34px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SMVM · ANGOLA', 512, 56);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 68px "Chakra Petch", sans-serif';
  ctx.fillText(mainName, 512, 126);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2b3240';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 36 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 12})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(14, 0, 10, 512);
  ctx.fillRect(488, 0, 10, 512);

  ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  const lane1X = Math.round(512 / 3) - 4;
  const lane2X = Math.round((512 * 2) / 3) - 4;
  for (let y = 16; y < 512; y += 64) {
    ctx.fillRect(lane1X, y, 8, 36);
    ctx.fillRect(lane2X, y, 8, 36);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createSidewalkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 3;
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createHazardStripeTexture(maxAnisotropy: number, bg = '#f59e0b', fg = '#1e293b'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = fg;
  for (let x = -64; x < 320; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 18, 64);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 30, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createSignBannerTexture(label: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#ffcb00';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);

  // Small Angola flag on left
  drawAngolaFlag(ctx, 22, 26, 94, 62);

  // Randomized Name + SMVM
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 305, 58);

  // Downward chevrons indicating "SLIDE / ABAIXAR"
  ctx.fillStyle = '#fef08a';
  for (let i = 0; i < 3; i++) {
    const cx = 140 + i * 116;
    ctx.beginPath();
    ctx.moveTo(cx - 22, 100);
    ctx.lineTo(cx, 122);
    ctx.lineTo(cx + 22, 100);
    ctx.lineTo(cx + 22, 114);
    ctx.lineTo(cx, 138);
    ctx.lineTo(cx - 22, 114);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createWorldResources(maxAnisotropy: number): WorldResources {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const wavingFlags: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const asphaltTex = createAsphaltTexture(maxAnisotropy);
  const sidewalkTex = createSidewalkTexture(maxAnisotropy);
  const hazardTex = createHazardStripeTexture(maxAnisotropy, '#f59e0b', '#0f172a');
  const curbTex = createHazardStripeTexture(maxAnisotropy, '#cc092f', '#f8fafc');
  curbTex.wrapS = THREE.RepeatWrapping;
  curbTex.repeat.set(6, 1);
  const angolaFlagTex = createAngolaFlagTexture(maxAnisotropy);
  textures.push(asphaltTex, sidewalkTex, hazardTex, curbTex, angolaFlagTex);

  // Pre-build randomized plaque materials (Esli, Eloana, Ana, SMVM + Angola flag)
  const plaqueMats = PLAQUE_ENTRIES.map((entry, idx) => {
    const tex = createPlaqueTexture(entry.main, entry.sub, idx, maxAnisotropy);
    textures.push(tex);
    return trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.12 }));
  });

  // Pre-build overhead arch sign materials with randomized names + SMVM
  const archLabels = ['SMVM · Esli', 'SMVM · Eloana', 'SMVM · Ana', 'Esli · Eloana', 'Ana · SMVM'];
  const archBannerMats = archLabels.map((lbl) => {
    const tex = createSignBannerTexture(lbl, maxAnisotropy);
    textures.push(tex);
    return trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.1 }));
  });

  // Pre-build boulevard portal banners
  const portalNames = ['Esli · Eloana · Ana', 'Esli · SMVM', 'Eloana · SMVM', 'Ana · SMVM'];
  const portalMats = portalNames.map((name) => {
    const tex = createPortalBannerTexture(name, maxAnisotropy);
    textures.push(tex);
    return trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.14 }));
  });

  // Shared materials
  const roadMat = trackMat(new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.86, metalness: 0.06 }));
  const sidewalkMat = trackMat(new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.9, metalness: 0.02 }));
  const curbMat = trackMat(new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.65, metalness: 0.05 }));
  const grassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b8a4e, roughness: 0.92, metalness: 0.0 }));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x78492a, roughness: 0.9, metalness: 0.02 }));
  const foliageMatA = trackMat(new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.82, metalness: 0.02 }));
  const foliageMatB = trackMat(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.78, metalness: 0.02 }));
  const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.8 }));
  const lampGlowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.8, roughness: 0.2 })
  );
  const flagClothMat = trackMat(
    new THREE.MeshStandardMaterial({ map: angolaFlagTex, roughness: 0.62, metalness: 0.04, side: THREE.DoubleSide })
  );
  const goldFinialMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.2, metalness: 0.9 })
  );

  // Building palette materials
  const buildingWallMats = [0xf1f5f9, 0xfde68a, 0xfecaca, 0xbae6fd, 0xd9f99d].map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.82, metalness: 0.04 }))
  );
  const awningMats = [0xef4444, 0x0284c7, 0xf59e0b, 0x10b981].map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.65, metalness: 0.08 }))
  );
  const glassWindowMat = trackMat(
    new THREE.MeshPhysicalMaterial({ color: 0x1e3a5f, roughness: 0.14, metalness: 0.65, clearcoat: 0.9 })
  );
  const roofTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.2 }));

  // Obstacle materials
  const hazardMat = trackMat(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.52, metalness: 0.12 }));
  const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.32, metalness: 0.82 }));
  const vanBodyMats = [0x2563eb, 0xe11d48, 0x059669, 0xd97706].map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.28, metalness: 0.45 }))
  );
  const vanWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.25 }));
  const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88, metalness: 0.05 }));
  const rimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.9 }));
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 0.9, roughness: 0.15 })
  );
  const taillightMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfca5a5, emissive: 0xef4444, emissiveIntensity: 0.85, roughness: 0.2 })
  );

  // Collectible materials
  const coinGoldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.22, roughness: 0.18, metalness: 0.9 })
  );
  const coinRimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.22, metalness: 0.88 })
  );
  const magnetRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.55 })
  );
  const shieldCyanMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.45, roughness: 0.18, metalness: 0.65 })
  );
  const doublePurpleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.45, roughness: 0.2, metalness: 0.75 })
  );

  // Shared geometries
  const roadGeo = trackGeo(new THREE.PlaneGeometry(8.6, CHUNK_LENGTH));
  const sidewalkGeo = trackGeo(new THREE.BoxGeometry(3.2, 0.16, CHUNK_LENGTH));
  const curbGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.18, CHUNK_LENGTH));
  const grassGeo = trackGeo(new THREE.PlaneGeometry(34, CHUNK_LENGTH));

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.22, 1.9, 8));
  const canopyBaseGeo = trackGeo(new THREE.DodecahedronGeometry(0.85, 1));
  const canopyTopGeo = trackGeo(new THREE.DodecahedronGeometry(0.62, 1));

  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 3.8, 8));
  const poleBaseGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.2, 0.26, 8));
  const poleArmGeo = trackGeo(new THREE.BoxGeometry(0.9, 0.07, 0.07));
  const lampHeadGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.1, 0.2));

  // Flagpole & Plaque geometries
  const flagPoleGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.065, 4.3, 8));
  const flagClothGeo = trackGeo(new THREE.PlaneGeometry(1.65, 1.05, 8, 4));
  // Shift pivot to left edge so flag waves around flagpole
  flagClothGeo.translate(0.825, 0, 0);

  const plaquePostGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 2.5, 8));
  const plaqueBoardGeo = trackGeo(new THREE.BoxGeometry(2.55, 1.28, 0.14));
  const plaqueFaceGeo = trackGeo(new THREE.PlaneGeometry(2.44, 1.2));

  const createTree = (x: number, z: number, scale: number): THREE.Group => {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.95;
    trunk.castShadow = true;
    tree.add(trunk);

    const c1 = new THREE.Mesh(canopyBaseGeo, foliageMatA);
    c1.position.y = 2.1;
    c1.castShadow = true;
    tree.add(c1);

    const c2 = new THREE.Mesh(canopyTopGeo, foliageMatB);
    c2.position.set(0.2, 2.75, 0.1);
    c2.castShadow = true;
    tree.add(c2);

    tree.position.set(x, 0.16, z);
    tree.scale.setScalar(scale);
    return tree;
  };

  const createLamp = (x: number, z: number, dir: 1 | -1): THREE.Group => {
    const lamp = new THREE.Group();
    const base = new THREE.Mesh(poleBaseGeo, poleMat);
    base.position.y = 0.13;
    lamp.add(base);

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 1.9;
    lamp.add(pole);

    const arm = new THREE.Mesh(poleArmGeo, poleMat);
    arm.position.set(dir * 0.42, 3.78, 0);
    lamp.add(arm);

    const head = new THREE.Mesh(lampHeadGeo, lampGlowMat);
    head.position.set(dir * 0.78, 3.72, 0);
    lamp.add(head);

    lamp.position.set(x, 0.16, z);
    return lamp;
  };

  const createAngolaFlagpole = (x: number, z: number, inwardDir: 1 | -1): THREE.Group => {
    const group = new THREE.Group();
    const base = new THREE.Mesh(poleBaseGeo, steelMat);
    base.position.y = 0.13;
    group.add(base);

    const mast = new THREE.Mesh(flagPoleGeo, steelMat);
    mast.position.y = 2.15;
    mast.castShadow = true;
    group.add(mast);

    const finial = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.1, 10, 10)), goldFinialMat);
    finial.position.y = 4.35;
    group.add(finial);

    const flag = new THREE.Mesh(flagClothGeo, flagClothMat);
    flag.position.set(0, 3.68, 0);
    flag.rotation.y = inwardDir > 0 ? 0.15 : Math.PI - 0.15;
    flag.userData.baseRotY = flag.rotation.y;
    flag.userData.phaseOffset = z * 0.35 + x;
    wavingFlags.push(flag);
    group.add(flag);

    group.position.set(x, 0.16, z);
    return group;
  };

  const createRoadsidePlaque = (x: number, z: number, side: -1 | 1): THREE.Group => {
    const group = new THREE.Group();
    const mat = plaqueMats[Math.floor(Math.random() * plaqueMats.length)];

    for (const px of [-0.9, 0.9]) {
      const post = new THREE.Mesh(plaquePostGeo, steelMat);
      post.position.set(px, 1.25, 0);
      post.castShadow = true;
      group.add(post);
    }

    const board = new THREE.Mesh(plaqueBoardGeo, steelMat);
    board.position.set(0, 2.35, 0);
    board.castShadow = true;
    group.add(board);

    // Front & Back faces so readable in both Chase and Front camera modes!
    const faceFront = new THREE.Mesh(plaqueFaceGeo, mat);
    faceFront.position.set(0, 2.35, 0.075);
    group.add(faceFront);

    const faceBack = new THREE.Mesh(plaqueFaceGeo, mat);
    faceBack.rotation.y = Math.PI;
    faceBack.position.set(0, 2.35, -0.075);
    group.add(faceBack);

    group.position.set(x, 0.16, z);
    group.rotation.y = side === -1 ? 0.42 : -0.42;
    return group;
  };

  const createPortalArch = (z: number): THREE.Group => {
    const portal = new THREE.Group();
    const mat = portalMats[Math.floor(Math.random() * portalMats.length)];

    const colGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 5.4, 10));
    for (const cx of [-4.65, 4.65]) {
      const col = new THREE.Mesh(colGeo, steelMat);
      col.position.set(cx, 2.7, 0);
      col.castShadow = true;
      portal.add(col);
    }

    const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.8, 1.65, 0.35)), steelMat);
    beam.position.set(0, 4.85, 0);
    portal.add(beam);

    const faceFront = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.4, 1.5)), mat);
    faceFront.position.set(0, 4.85, 0.185);
    portal.add(faceFront);

    const faceBack = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.4, 1.5)), mat);
    faceBack.rotation.y = Math.PI;
    faceBack.position.set(0, 4.85, -0.185);
    portal.add(faceBack);

    portal.position.set(0, 0, z);
    return portal;
  };

  const createBuilding = (x: number, z: number, seed: number, facingDir: 1 | -1): THREE.Group => {
    const bldg = new THREE.Group();
    const w = 5.2;
    const d = 7.4;
    const h = 5.5 + (seed % 4) * 1.8;

    const wallMat = buildingWallMats[seed % buildingWallMats.length];
    const awningMat = awningMats[seed % awningMats.length];

    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), wallMat);
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    bldg.add(body);

    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.3, 0.32, d + 0.3)), roofTrimMat);
    roof.position.y = h + 0.16;
    bldg.add(roof);

    const ac = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.55, 1.1)), steelMat);
    ac.position.set(-0.6, h + 0.58, 0);
    bldg.add(ac);

    const awning = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.25, d * 0.72)), awningMat);
    awning.position.set(facingDir * (w * 0.5 + 0.42), 2.35, 0);
    awning.rotation.z = facingDir * -0.22;
    bldg.add(awning);

    const winGeo = trackGeo(new THREE.BoxGeometry(0.08, 1.05, 1.4));
    const floors = Math.floor((h - 2.6) / 1.8);
    for (let f = 0; f < floors; f++) {
      for (let wz = -1.8; wz <= 1.8; wz += 1.8) {
        const win = new THREE.Mesh(winGeo, glassWindowMat);
        win.position.set(facingDir * (w * 0.5 + 0.02), 3.4 + f * 1.7, wz);
        bldg.add(win);
      }
    }

    bldg.position.set(x, 0, z);
    return bldg;
  };

  const createTrackChunk = (zOffset: number, index: number): THREE.Group => {
    const chunk = new THREE.Group();
    chunk.position.z = zOffset;

    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    chunk.add(road);

    const leftWalk = new THREE.Mesh(sidewalkGeo, sidewalkMat);
    leftWalk.position.set(-5.9, 0.08, 0);
    leftWalk.receiveShadow = true;
    chunk.add(leftWalk);

    const rightWalk = new THREE.Mesh(sidewalkGeo, sidewalkMat);
    rightWalk.position.set(5.9, 0.08, 0);
    rightWalk.receiveShadow = true;
    chunk.add(rightWalk);

    const leftCurb = new THREE.Mesh(curbGeo, curbMat);
    leftCurb.position.set(-4.35, 0.09, 0);
    chunk.add(leftCurb);

    const rightCurb = new THREE.Mesh(curbGeo, curbMat);
    rightCurb.position.set(4.35, 0.09, 0);
    chunk.add(rightCurb);

    const leftGrass = new THREE.Mesh(grassGeo, grassMat);
    leftGrass.rotation.x = -Math.PI / 2;
    leftGrass.position.set(-24.5, -0.02, 0);
    chunk.add(leftGrass);

    const rightGrass = new THREE.Mesh(grassGeo, grassMat);
    rightGrass.rotation.x = -Math.PI / 2;
    rightGrass.position.set(24.5, -0.02, 0);
    chunk.add(rightGrass);

    // Sidewalk trees, lamps, Angola flags & SMVM/Esli/Eloana/Ana plaques
    chunk.add(createTree(-6.2, -8, 0.92 + (index % 3) * 0.08));
    chunk.add(createTree(6.2, 8, 0.95 + ((index + 1) % 3) * 0.08));
    chunk.add(createLamp(-4.9, 6, 1));
    chunk.add(createLamp(4.9, -9, -1));

    // Roadside Name + SMVM + Angola Flag Plaques!
    chunk.add(createRoadsidePlaque(-5.6, -2, -1));
    chunk.add(createRoadsidePlaque(5.6, 2, 1));

    // Angola Flags waving along the avenue
    chunk.add(createAngolaFlagpole(-4.8, -10, 1));
    chunk.add(createAngolaFlagpole(4.8, 10, -1));

    // Grand Overhead Portal Banner every second chunk
    if (index % 2 === 0) {
      chunk.add(createPortalArch(-5));
    }

    // Urban buildings
    chunk.add(createBuilding(-10.8, -6, index * 3 + 1, 1));
    chunk.add(createBuilding(-10.8, 6, index * 3 + 2, 1));
    chunk.add(createBuilding(10.8, -6, index * 3 + 2, -1));
    chunk.add(createBuilding(10.8, 6, index * 3 + 3, -1));

    return chunk;
  };

  // Multi-part Obstacles
  const createObstacle = (kind: ObstacleKind): THREE.Group => {
    const group = new THREE.Group();

    if (kind === 'barrier') {
      const footGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.14, 0.56));
      const postGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 0.92, 8));
      const plankGeo = trackGeo(new THREE.BoxGeometry(2.15, 0.36, 0.16));
      const beaconGeo = trackGeo(new THREE.SphereGeometry(0.08, 10, 10));

      for (const sx of [-0.88, 0.88]) {
        const foot = new THREE.Mesh(footGeo, steelMat);
        foot.position.set(sx, 0.07, 0);
        foot.castShadow = true;
        group.add(foot);

        const post = new THREE.Mesh(postGeo, steelMat);
        post.position.set(sx, 0.52, 0);
        post.castShadow = true;
        group.add(post);

        const beacon = new THREE.Mesh(beaconGeo, headlightMat);
        beacon.position.set(sx, 1.02, 0);
        group.add(beacon);
      }

      const plank = new THREE.Mesh(plankGeo, hazardMat);
      plank.position.set(0, 0.68, 0);
      plank.castShadow = true;
      group.add(plank);
      return group;
    }

    if (kind === 'arch') {
      const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 2.55, 10));
      const baseGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.36));
      const signGeo = trackGeo(new THREE.BoxGeometry(2.34, 0.96, 0.24));
      const signFaceGeo = trackGeo(new THREE.PlaneGeometry(2.26, 0.88));
      const bannerMat = archBannerMats[Math.floor(Math.random() * archBannerMats.length)];

      for (const sx of [-1.05, 1.05]) {
        const base = new THREE.Mesh(baseGeo, steelMat);
        base.position.set(sx, 0.08, 0);
        group.add(base);

        const pillar = new THREE.Mesh(pillarGeo, steelMat);
        pillar.position.set(sx, 1.28, 0);
        pillar.castShadow = true;
        group.add(pillar);
      }

      const signFrame = new THREE.Mesh(signGeo, steelMat);
      signFrame.position.set(0, 1.82, 0);
      signFrame.castShadow = true;
      group.add(signFrame);

      const signFront = new THREE.Mesh(signFaceGeo, bannerMat);
      signFront.position.set(0, 1.82, 0.125);
      group.add(signFront);

      const signBack = new THREE.Mesh(signFaceGeo, bannerMat);
      signBack.rotation.y = Math.PI;
      signBack.position.set(0, 1.82, -0.125);
      group.add(signBack);
      return group;
    }

    const bodyMat = vanBodyMats[Math.floor(Math.random() * vanBodyMats.length)];
    const lowerChassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.95, 0.9, 3.8)), bodyMat);
    lowerChassis.position.set(0, 0.68, 0);
    lowerChassis.castShadow = true;
    lowerChassis.receiveShadow = true;
    group.add(lowerChassis);

    const upperCabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.86, 0.85, 3.2)), vanWhiteMat);
    upperCabin.position.set(0, 1.52, -0.15);
    upperCabin.castShadow = true;
    group.add(upperCabin);

    const windshield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.72, 0.62, 0.1)), glassWindowMat);
    windshield.position.set(0, 1.48, 1.46);
    group.add(windshield);

    const backGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.62, 0.56, 0.1)), glassWindowMat);
    backGlass.position.set(0, 1.48, -1.76);
    group.add(backGlass);

    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 14));
    const hubGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 10));
    for (const wx of [-0.94, 0.94]) {
      for (const wz of [-1.15, 1.15]) {
        const wheel = new THREE.Mesh(wheelGeo, tireMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.34, wz);
        wheel.castShadow = true;
        group.add(wheel);

        const hub = new THREE.Mesh(hubGeo, rimMat);
        hub.rotation.z = Math.PI / 2;
        hub.position.set(wx, 0.34, wz);
        group.add(hub);
      }
    }

    const lightGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.18, 0.08));
    for (const lx of [-0.66, 0.66]) {
      const head = new THREE.Mesh(lightGeo, headlightMat);
      head.position.set(lx, 0.58, 1.9);
      group.add(head);

      const tail = new THREE.Mesh(lightGeo, taillightMat);
      tail.position.set(lx, 0.58, -1.9);
      group.add(tail);
    }

    return group;
  };

  const coinOuterGeo = trackGeo(new THREE.CylinderGeometry(0.38, 0.38, 0.09, 18));
  const coinInnerGeo = trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 0.11, 16));
  const createCoin = (): THREE.Group => {
    const coin = new THREE.Group();
    const outer = new THREE.Mesh(coinOuterGeo, coinGoldMat);
    outer.rotation.x = Math.PI / 2;
    coin.add(outer);

    const inner = new THREE.Mesh(coinInnerGeo, coinRimMat);
    inner.rotation.x = Math.PI / 2;
    coin.add(inner);
    return coin;
  };

  const createPowerUp = (kind: PowerUpKind): THREE.Group => {
    const group = new THREE.Group();
    const halo = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.55, 0.04, 8, 24)),
      kind === 'magnet' ? magnetRedMat : kind === 'shield' ? shieldCyanMat : doublePurpleMat
    );
    group.add(halo);

    if (kind === 'magnet') {
      const arc = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.28, 0.09, 10, 18, Math.PI)), magnetRedMat);
      arc.position.y = 0.05;
      group.add(arc);
      const tipGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.18, 0.18));
      const t1 = new THREE.Mesh(tipGeo, rimMat);
      t1.position.set(-0.28, -0.04, 0);
      const t2 = new THREE.Mesh(tipGeo, rimMat);
      t2.position.set(0.28, -0.04, 0);
      group.add(t1, t2);
    } else if (kind === 'shield') {
      const core = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.34, 0)), shieldCyanMat);
      group.add(core);
    } else {
      const starA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.42, 0.14)), doublePurpleMat);
      const starB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.42, 0.14)), doublePurpleMat);
      starB.rotation.z = Math.PI / 4;
      group.add(starA, starB);
    }
    return group;
  };

  const createChaserBoulder = (): THREE.Group => {
    const boulder = new THREE.Group();
    const core = new THREE.Mesh(
      trackGeo(new THREE.IcosahedronGeometry(1.75, 1)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.25, flatShading: true }))
    );
    core.castShadow = true;
    boulder.add(core);

    const band = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.76, 0.1, 8, 24)), hazardMat);
    boulder.add(band);
    return boulder;
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    createTrackChunk,
    createObstacle,
    createCoin,
    createPowerUp,
    createChaserBoulder,
    wavingFlags,
    dispose,
  };
}
