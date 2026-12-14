import * as THREE from 'three';

export type CrowdReaction = 'idle' | 'applaud' | 'victory' | 'gasp';

interface SpectatorOutfit {
  shirt: string;
  tie?: string;
  jacket?: string;
  trousers: string;
  skin: string;
  hair: string;
  eyeColor: string;
  beard?: boolean;
  shoes: string;
  belt: string;
}

interface SpectatorRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  shadowDisc: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  baseYaw: number;
  phaseOffset: number;
  clapSpeed: number;
}

const SPECTATOR_LAYOUTS: Array<{
  x: number;
  z: number;
  scale: number;
  outfit: SpectatorOutfit;
}> = [
  // Featured lead spectator matching user's reference (white dress shirt, royal blue tie, belt, navy slacks, brown oxfords, sculpted blonde-brown hair & beard)
  {
    x: -1.78,
    z: -2.68,
    scale: 0.9,
    outfit: {
      shirt: '#f6f7f9',
      tie: '#1e40af',
      trousers: '#172030',
      skin: '#ebbda0',
      hair: '#966c44',
      eyeColor: '#3b6a8a',
      beard: true,
      shoes: '#5a321c',
      belt: '#4b2816',
    },
  },
  // Back lounge bar spectators watching the championship table
  {
    x: 0.72,
    z: -2.95,
    scale: 0.88,
    outfit: {
      shirt: '#eef2f7',
      jacket: '#1b1b1e',
      tie: '#991b1b',
      trousers: '#14161d',
      skin: '#dba582',
      hair: '#241e1b',
      eyeColor: '#3f2e21',
      shoes: '#171717',
      belt: '#1f1916',
    },
  },
  {
    x: 1.98,
    z: -1.45,
    scale: 0.87,
    outfit: {
      shirt: '#134e4a',
      trousers: '#1c2432',
      skin: '#f0c5aa',
      hair: '#3d1e0c',
      eyeColor: '#2d4f3c',
      shoes: '#3b1f12',
      belt: '#3b1f12',
    },
  },
  {
    x: -2.05,
    z: -0.35,
    scale: 0.89,
    outfit: {
      shirt: '#f8fafc',
      jacket: '#1f2544',
      trousers: '#121826',
      skin: '#945d36',
      hair: '#171717',
      eyeColor: '#2a1b12',
      shoes: '#161616',
      belt: '#1c1917',
    },
  },
  {
    x: 2.08,
    z: 0.55,
    scale: 0.88,
    outfit: {
      shirt: '#f5efe2',
      jacket: '#42200f',
      trousers: '#1f2630',
      skin: '#e5b291',
      hair: '#5c2d12',
      eyeColor: '#485e6b',
      beard: true,
      shoes: '#3e1e0d',
      belt: '#3e1e0d',
    },
  },
  {
    x: -0.58,
    z: -3.15,
    scale: 0.86,
    outfit: {
      shirt: '#f1f5f9',
      tie: '#065f46',
      trousers: '#1b2332',
      skin: '#ca8c5a',
      hair: '#1b1817',
      eyeColor: '#2c1e15',
      shoes: '#2a180f',
      belt: '#2a180f',
    },
  },
];

function createClothWeaveBump(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const twill = ((x + y) % 4 < 2 ? 10 : -10) + (x % 2 === 0 ? 4 : -4);
      const v = 128 + twill;
      img.data[idx] = v;
      img.data[idx + 1] = v;
      img.data[idx + 2] = v;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

/**
 * Creates a sculpted human head BufferGeometry from a high-segment SphereGeometry
 * with anatomical cranium, brow, cheekbones, tapered jaw, and rounded chin,
 * rotated so UV (u = 0.5, v = 0.5) faces straight along +Z at eye level.
 */
function createSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.102, 28, 22);
  geo.rotateY(-Math.PI / 2); // u = 0.5 now points directly along +Z!
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Subtle elongation vertically (cranial-chin proportion)
    y *= 1.18;
    // Slight narrowing from sides (temple-to-temple vs front-to-back)
    x *= 0.87;
    z *= 0.96;

    // Jawline & chin sculpting for lower face (y < 0)
    if (y < 0) {
      const jawT = Math.min(1, -y / 0.12);
      // Narrow lower jaw laterally & taper back slightly while shaping a forward chin
      x *= 1 - jawT * 0.28;
      if (z > 0) {
        z *= 1 - jawT * 0.08;
        if (Math.abs(x) < 0.04 && y < -0.05) {
          z += 0.008 * (1 - Math.abs(x) / 0.04); // chin projection
        }
      } else {
        z *= 1 - jawT * 0.22; // taper back of jaw into neck
      }
    } else {
      // Subtle brow ridge & zygomatic temple shape
      if (z > 0.06 && y > 0.005 && y < 0.035) {
        z += 0.004;
      }
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createRealisticFaceTexture(o: SpectatorOutfit): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base warm skin fill
  ctx.fillStyle = o.skin;
  ctx.fillRect(0, 0, w, h);

  // Forehead highlight -> jaw soft shading (aligned around u = 0.5, v = 0.5)
  const cx = w * 0.5;
  const eyeY = h * 0.49; // equator = eye level!
  const faceGrad = ctx.createRadialGradient(cx, h * 0.43, 14, cx, h * 0.52, 72);
  faceGrad.addColorStop(0, 'rgba(255, 240, 226, 0.22)');
  faceGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0)');
  faceGrad.addColorStop(1, 'rgba(72, 34, 16, 0.18)');
  ctx.fillStyle = faceGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle top-back hair coverage on scalp (only top 24% & far sides u < 0.27 / u > 0.73)
  ctx.fillStyle = o.hair;
  ctx.fillRect(0, 0, w, h * 0.24);
  ctx.fillRect(0, 0, w * 0.27, h * 0.65);
  ctx.fillRect(w * 0.73, 0, w * 0.27, h * 0.65);

  // Natural hairline taper down at forehead temples
  ctx.beginPath();
  ctx.moveTo(w * 0.27, h * 0.22);
  ctx.quadraticCurveTo(cx, h * 0.32, w * 0.73, h * 0.22);
  ctx.lineTo(w * 0.73, h * 0.16);
  ctx.lineTo(w * 0.27, h * 0.16);
  ctx.closePath();
  ctx.fillStyle = o.hair;
  ctx.fill();

  const eyeOffset = 15;
  for (const side of [-1, 1]) {
    const ex = cx + side * eyeOffset;

    // Warm cheek flush
    const cheek = ctx.createRadialGradient(ex + side * 6, h * 0.59, 2, ex + side * 6, h * 0.59, 17);
    cheek.addColorStop(0, 'rgba(210, 100, 82, 0.14)');
    cheek.addColorStop(1, 'rgba(210, 100, 82, 0)');
    ctx.fillStyle = cheek;
    ctx.beginPath();
    ctx.arc(ex + side * 6, h * 0.59, 17, 0, Math.PI * 2);
    ctx.fill();

    // Soft eye socket shading
    const socket = ctx.createRadialGradient(ex, eyeY, 3, ex, eyeY, 13);
    socket.addColorStop(0, 'rgba(72, 36, 20, 0.24)');
    socket.addColorStop(1, 'rgba(72, 36, 20, 0)');
    ctx.fillStyle = socket;
    ctx.beginPath();
    ctx.arc(ex, eyeY, 13, 0, Math.PI * 2);
    ctx.fill();

    // Sclera
    ctx.fillStyle = '#f5f2ed';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 6.8, 3.6, side * -0.04, 0, Math.PI * 2);
    ctx.fill();

    // Colored Iris + Pupil + Catchlight
    ctx.fillStyle = o.eyeColor;
    ctx.beginPath();
    ctx.arc(ex, eyeY, 3.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f1318';
    ctx.beginPath();
    ctx.arc(ex, eyeY, 1.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex + 0.9, eyeY - 0.9, 0.75, 0, Math.PI * 2);
    ctx.fill();

    // Upper eyelid & lash line
    ctx.strokeStyle = 'rgba(42, 22, 14, 0.78)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY - 0.3, 7.2, 3.9, side * -0.04, Math.PI * 1.08, Math.PI * 1.94);
    ctx.stroke();

    // Natural tapered eyebrow clearly ABOVE the eye
    ctx.strokeStyle = o.hair;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - side * 7.5, eyeY - 7.5);
    ctx.quadraticCurveTo(ex + side * 0.5, eyeY - 9.8, ex + side * 8.2, eyeY - 6.8);
    ctx.stroke();
  }

  // Nose bridge shadow/highlight & nostrils
  const noseGrad = ctx.createLinearGradient(cx - 4, h * 0.5, cx + 4, h * 0.5);
  noseGrad.addColorStop(0, 'rgba(70, 34, 16, 0.12)');
  noseGrad.addColorStop(0.5, 'rgba(255, 245, 234, 0.2)');
  noseGrad.addColorStop(1, 'rgba(70, 34, 16, 0.12)');
  ctx.fillStyle = noseGrad;
  ctx.fillRect(cx - 4, h * 0.49, 8, 23);

  ctx.fillStyle = 'rgba(65, 28, 16, 0.32)';
  ctx.beginPath();
  ctx.ellipse(cx - 3.6, h * 0.59, 2.0, 1.3, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 3.6, h * 0.59, 2.0, 1.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Natural upper & lower lips
  const mouthY = h * 0.675;
  ctx.fillStyle = 'rgba(162, 82, 70, 0.54)';
  ctx.beginPath();
  ctx.ellipse(cx, mouthY + 1.2, 9.8, 3.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(98, 42, 34, 0.72)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(cx - 10, mouthY + 0.4);
  ctx.quadraticCurveTo(cx, mouthY + 2.0, cx + 10, mouthY + 0.4);
  ctx.stroke();

  // Groomed Beard & Mustache for bearded spectators
  if (o.beard) {
    const beardGrad = ctx.createLinearGradient(0, h * 0.62, 0, h * 0.88);
    beardGrad.addColorStop(0, 'rgba(0,0,0,0)');
    beardGrad.addColorStop(0.32, `${o.hair}90`);
    beardGrad.addColorStop(1, `${o.hair}e6`);
    ctx.fillStyle = beardGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 36, h * 0.56);
    ctx.quadraticCurveTo(cx - 28, h * 0.74, cx, h * 0.86);
    ctx.quadraticCurveTo(cx + 28, h * 0.74, cx + 36, h * 0.56);
    ctx.lineTo(cx + 42, h);
    ctx.lineTo(cx - 42, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = `${o.hair}bb`;
    ctx.beginPath();
    ctx.ellipse(cx - 5, mouthY - 3.6, 6.2, 2.0, -0.14, 0, Math.PI * 2);
    ctx.ellipse(cx + 5, mouthY - 3.6, 6.2, 2.0, 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowDiscTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export class CrowdManager {
  public readonly group = new THREE.Group();
  private spectators: SpectatorRig[] = [];
  private reaction: CrowdReaction = 'idle';
  private reactionTimer = 0;
  private focusPoint = new THREE.Vector3(0, 0, 0);
  private lowCountMode = false;

  constructor(castShadows: boolean) {
    this.buildCrowd(castShadows);
  }

  private buildCrowd(castShadows: boolean) {
    this.group.clear();
    this.spectators = [];

    const clothBump = createClothWeaveBump();
    const footShadowTex = createContactShadowDiscTexture();
    const footShadowMat = new THREE.MeshBasicMaterial({
      map: footShadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });

    // Sculpted LatheGeometry lower body & torso
    const legGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.036, 0.0),
        new THREE.Vector2(0.044, 0.08),
        new THREE.Vector2(0.056, 0.26),
        new THREE.Vector2(0.053, 0.42),
        new THREE.Vector2(0.068, 0.64),
        new THREE.Vector2(0.075, 0.80),
        new THREE.Vector2(0.058, 0.85),
      ],
      16,
    );

    // Contoured Leather Oxford Shoe
    const shoeShape = new THREE.Shape();
    shoeShape.moveTo(-0.04, -0.052);
    shoeShape.quadraticCurveTo(-0.044, 0.04, -0.034, 0.112);
    shoeShape.quadraticCurveTo(0, 0.142, 0.034, 0.112);
    shoeShape.quadraticCurveTo(0.044, 0.04, 0.04, -0.052);
    shoeShape.quadraticCurveTo(0, -0.064, -0.04, -0.052);
    const shoeGeo = new THREE.ExtrudeGeometry(shoeShape, {
      depth: 0.042,
      bevelEnabled: true,
      bevelThickness: 0.013,
      bevelSize: 0.009,
      bevelSegments: 3,
    });
    shoeGeo.rotateX(Math.PI / 2);

    // Tapered athletic torso with smooth shoulder yoke transition
    const torsoGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.116, 0.0),
        new THREE.Vector2(0.119, 0.08),
        new THREE.Vector2(0.128, 0.22),
        new THREE.Vector2(0.152, 0.37),
        new THREE.Vector2(0.156, 0.46),
        new THREE.Vector2(0.122, 0.515),
        new THREE.Vector2(0.062, 0.54),
      ],
      22,
    );
    const shoulderYokeGeo = new THREE.SphereGeometry(0.185, 18, 12);
    shoulderYokeGeo.scale(1.06, 0.36, 0.6);

    const upperArmGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.038, -0.25),
        new THREE.Vector2(0.043, -0.17),
        new THREE.Vector2(0.048, -0.07),
        new THREE.Vector2(0.051, 0.0),
        new THREE.Vector2(0.034, 0.032),
      ],
      14,
    );
    const forearmGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.028, -0.23),
        new THREE.Vector2(0.034, -0.15),
        new THREE.Vector2(0.04, -0.05),
        new THREE.Vector2(0.039, 0.0),
        new THREE.Vector2(0.026, 0.018),
      ],
      14,
    );

    const handGeo = new THREE.SphereGeometry(0.032, 12, 10);
    handGeo.scale(0.84, 1.32, 0.56);

    const headGeo = createSculptedHeadGeometry();
    const neckGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.056, 0.0),
        new THREE.Vector2(0.046, 0.05),
        new THREE.Vector2(0.047, 0.095),
      ],
      14,
    );

    // Subtle organic nose bridge (smooth oval profile instead of a sharp cone)
    const noseGeo = new THREE.SphereGeometry(0.016, 10, 8);
    noseGeo.scale(0.68, 1.45, 0.95);

    const earGeo = new THREE.SphereGeometry(0.017, 8, 8);
    earGeo.scale(0.4, 1.15, 0.7);

    // Hair volume sitting high on crown/back/temples (NEVER covering forehead/eyes!)
    const hairTopGeo = new THREE.SphereGeometry(0.096, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42);
    hairTopGeo.scale(0.9, 0.72, 1.02);

    const hairBackGeo = new THREE.SphereGeometry(0.098, 18, 12, Math.PI * 0.68, Math.PI * 1.64, Math.PI * 0.18, Math.PI * 0.48);
    hairBackGeo.scale(0.91, 1.05, 0.99);

    // Tailored Shirt Collar & Flush Silk Tie
    const collarGeo = new THREE.CylinderGeometry(0.056, 0.082, 0.04, 18, 1, true);
    const tieShape = new THREE.Shape();
    tieShape.moveTo(-0.015, 0);
    tieShape.lineTo(0.015, 0);
    tieShape.lineTo(0.022, -0.27);
    tieShape.lineTo(0, -0.32);
    tieShape.lineTo(-0.022, -0.27);
    tieShape.closePath();
    const tieBladeGeo = new THREE.ExtrudeGeometry(tieShape, {
      depth: 0.006,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 2,
    });
    const tieKnotGeo = new THREE.CylinderGeometry(0.016, 0.012, 0.026, 8);

    const lapelShape = new THREE.Shape();
    lapelShape.moveTo(0, 0);
    lapelShape.lineTo(0.042, -0.02);
    lapelShape.lineTo(0.014, -0.25);
    lapelShape.lineTo(0, -0.25);
    lapelShape.closePath();
    const lapelGeo = new THREE.ExtrudeGeometry(lapelShape, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
    });

    const beltGeo = new THREE.CylinderGeometry(0.125, 0.125, 0.032, 20);
    const buckleGeo = new THREE.BoxGeometry(0.038, 0.036, 0.014);
    const buckleMat = new THREE.MeshStandardMaterial({
      color: '#c9a45c',
      roughness: 0.25,
      metalness: 0.85,
    });
    const shadowDiscGeo = new THREE.CircleGeometry(0.32, 24);
    shadowDiscGeo.rotateX(-Math.PI / 2);

    const floorY = -0.78;

    SPECTATOR_LAYOUTS.forEach((spec, idx) => {
      const o = spec.outfit;
      const root = new THREE.Group();
      const yaw = Math.atan2(-spec.x, -spec.z);
      root.position.set(spec.x, floorY, spec.z);
      root.rotation.y = yaw;
      root.scale.setScalar(spec.scale);

      const trouserMat = new THREE.MeshStandardMaterial({
        color: o.trousers,
        bumpMap: clothBump,
        bumpScale: 0.0024,
        roughness: 0.84,
        metalness: 0.02,
      });
      const outerTorsoMat = new THREE.MeshStandardMaterial({
        color: o.jacket ?? o.shirt,
        bumpMap: clothBump,
        bumpScale: 0.0022,
        roughness: o.jacket ? 0.78 : 0.72,
        metalness: 0.02,
      });
      const innerShirtMat = new THREE.MeshStandardMaterial({
        color: o.shirt,
        bumpMap: clothBump,
        bumpScale: 0.0015,
        roughness: 0.72,
        metalness: 0.0,
      });
      const skinMat = new THREE.MeshStandardMaterial({
        color: o.skin,
        roughness: 0.56,
        metalness: 0.0,
      });
      const faceTex = createRealisticFaceTexture(o);
      const faceMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: faceTex,
        roughness: 0.54,
        metalness: 0.0,
      });
      const hairMat = new THREE.MeshStandardMaterial({
        color: o.hair,
        bumpMap: clothBump,
        bumpScale: 0.003,
        roughness: 0.88,
        metalness: 0.04,
      });
      const shoeMat = new THREE.MeshStandardMaterial({
        color: o.shoes,
        roughness: 0.28,
        metalness: 0.12,
      });
      const beltMat = new THREE.MeshStandardMaterial({
        color: o.belt,
        roughness: 0.34,
        metalness: 0.1,
      });

      const shadowDisc = new THREE.Mesh(shadowDiscGeo, footShadowMat);
      shadowDisc.position.set(0, 0.005, 0.02);
      root.add(shadowDisc);

      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, trouserMat);
        leg.position.set(side * 0.084, 0.03, 0);
        leg.rotation.z = side * -0.02;
        leg.scale.set(1, 1, 0.96);
        leg.castShadow = castShadows;
        root.add(leg);

        const shoe = new THREE.Mesh(shoeGeo, shoeMat);
        shoe.position.set(side * 0.086, 0.052, 0.018);
        shoe.rotation.y = side * 0.07;
        shoe.castShadow = castShadows;
        root.add(shoe);
      }

      const bodyPivot = new THREE.Group();
      bodyPivot.position.set(0, 0.85, 0);
      root.add(bodyPivot);

      const torso = new THREE.Mesh(torsoGeo, outerTorsoMat);
      torso.scale.set(1.12, 1.0, 0.72);
      torso.castShadow = castShadows;
      bodyPivot.add(torso);

      const shoulderYoke = new THREE.Mesh(shoulderYokeGeo, outerTorsoMat);
      shoulderYoke.position.set(0, 0.465, 0);
      bodyPivot.add(shoulderYoke);

      const belt = new THREE.Mesh(beltGeo, beltMat);
      belt.position.set(0, 0.015, 0);
      belt.scale.set(1.06, 1, 0.73);
      bodyPivot.add(belt);

      const buckle = new THREE.Mesh(buckleGeo, buckleMat);
      buckle.position.set(0, 0.015, 0.09);
      bodyPivot.add(buckle);

      if (o.jacket) {
        const shirtPlacket = new THREE.Mesh(
          new THREE.CylinderGeometry(0.054, 0.032, 0.34, 8),
          innerShirtMat,
        );
        shirtPlacket.position.set(0, 0.36, 0.072);
        shirtPlacket.scale.set(1.15, 1, 0.5);
        bodyPivot.add(shirtPlacket);

        for (const side of [-1, 1]) {
          const lapel = new THREE.Mesh(lapelGeo, outerTorsoMat);
          lapel.position.set(side * 0.042, 0.51, 0.084);
          lapel.scale.x = side * -1;
          lapel.rotation.y = side * 0.22;
          lapel.rotation.x = -0.06;
          bodyPivot.add(lapel);
        }
      }

      const collar = new THREE.Mesh(collarGeo, innerShirtMat);
      collar.position.set(0, 0.532, 0.008);
      bodyPivot.add(collar);

      if (o.tie) {
        const tieMat = new THREE.MeshStandardMaterial({
          color: o.tie,
          roughness: 0.32,
          metalness: 0.08,
        });
        const tieGroup = new THREE.Group();
        tieGroup.position.set(0, 0.502, 0.088);
        tieGroup.rotation.x = -0.105;
        const knot = new THREE.Mesh(tieKnotGeo, tieMat);
        knot.position.set(0, 0.008, 0.005);
        knot.scale.set(1, 1, 0.65);
        tieGroup.add(knot);

        const blade = new THREE.Mesh(tieBladeGeo, tieMat);
        tieGroup.add(blade);
        bodyPivot.add(tieGroup);
      }

      const headPivot = new THREE.Group();
      headPivot.position.set(0, 0.535, 0.006);
      bodyPivot.add(headPivot);

      const neck = new THREE.Mesh(neckGeo, skinMat);
      headPivot.add(neck);

      // Center of sculpted head at y = 0.165 (chin ~0.045, eye equator ~0.165, crown ~0.285)
      const head = new THREE.Mesh(headGeo, faceMat);
      head.position.set(0, 0.165, 0.008);
      head.castShadow = castShadows;
      headPivot.add(head);

      const nose = new THREE.Mesh(noseGeo, skinMat);
      nose.position.set(0, 0.156, 0.103);
      nose.rotation.x = -0.18;
      headPivot.add(nose);

      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(earGeo, skinMat);
        ear.position.set(side * 0.088, 0.162, -0.002);
        headPivot.add(ear);
      }

      // Hair sits cleanly on top & back of skull above the forehead
      const hairTop = new THREE.Mesh(hairTopGeo, hairMat);
      hairTop.position.set(0, 0.222, -0.002);
      hairTop.rotation.x = -0.22;
      headPivot.add(hairTop);

      const hairBack = new THREE.Mesh(hairBackGeo, hairMat);
      hairBack.position.set(0, 0.172, 0.004);
      headPivot.add(hairBack);

      const makeArm = (side: -1 | 1) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.172, 0.468, 0);
        bodyPivot.add(shoulder);

        const upper = new THREE.Mesh(upperArmGeo, outerTorsoMat);
        upper.castShadow = castShadows;
        shoulder.add(upper);

        const elbow = new THREE.Group();
        elbow.position.set(0, -0.24, 0);
        shoulder.add(elbow);

        const fore = new THREE.Mesh(forearmGeo, o.jacket ? outerTorsoMat : innerShirtMat);
        fore.castShadow = castShadows;
        elbow.add(fore);

        const hand = new THREE.Mesh(handGeo, skinMat);
        hand.position.set(0, -0.255, 0.005);
        elbow.add(hand);

        return { shoulder, elbow };
      };

      const leftArm = makeArm(-1);
      const rightArm = makeArm(1);

      this.group.add(root);
      this.spectators.push({
        root,
        bodyPivot,
        headPivot,
        leftShoulder: leftArm.shoulder,
        leftElbow: leftArm.elbow,
        rightShoulder: rightArm.shoulder,
        rightElbow: rightArm.elbow,
        shadowDisc,
        baseX: spec.x,
        baseY: floorY,
        baseZ: spec.z,
        baseYaw: yaw,
        phaseOffset: idx * 1.37,
        clapSpeed: 11.2 + (idx % 3) * 1.35,
      });
    });
  }

  public setLowPowerCount(low: boolean) {
    if (this.lowCountMode === low) return;
    this.lowCountMode = low;
    this.spectators.forEach((s, idx) => {
      s.root.visible = !low || idx < 3;
    });
  }

  public setFocusPoint(x: number, z: number) {
    this.focusPoint.set(x, 0, z);
  }

  public triggerReaction(kind: CrowdReaction, duration = 2.6) {
    this.reaction = kind;
    this.reactionTimer = duration;
  }

  public update(dt: number, nowSec: number) {
    if (this.reaction !== 'idle' && this.reaction !== 'victory') {
      this.reactionTimer -= dt;
      if (this.reactionTimer <= 0) {
        this.reaction = 'idle';
      }
    }

    const isClapping = this.reaction === 'applaud' || this.reaction === 'victory';
    const isVictory = this.reaction === 'victory';
    const isGasp = this.reaction === 'gasp';

    for (let i = 0; i < this.spectators.length; i++) {
      const s = this.spectators[i];
      if (!s.root.visible) continue;

      const t = nowSec + s.phaseOffset;

      const lookYaw = Math.atan2(this.focusPoint.x - s.baseX, this.focusPoint.z - s.baseZ);
      let deltaYaw = lookYaw - s.baseYaw;
      while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
      while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
      const clampedHeadYaw = Math.max(-0.55, Math.min(0.55, deltaYaw));

      if (isClapping) {
        const clapWave = Math.sin(t * s.clapSpeed);
        const clapOpen = Math.max(0, clapWave) * 0.36;
        const bounce = Math.abs(Math.sin(t * (isVictory ? 6.4 : 4.1))) * (isVictory ? 0.045 : 0.02);

        s.root.position.y = s.baseY + bounce;
        s.shadowDisc.position.y = 0.005 - bounce;
        s.bodyPivot.rotation.x = 0.07 + Math.sin(t * 4) * 0.025;
        s.headPivot.rotation.y = clampedHeadYaw * 0.65;
        s.headPivot.rotation.x = Math.sin(t * 7) * 0.08;

        if (isVictory && i % 2 === 1) {
          const pump = Math.sin(t * 8) * 0.25;
          s.leftShoulder.rotation.set(-2.35 + pump, 0, -0.38);
          s.leftElbow.rotation.set(-0.25, 0, 0);
          s.rightShoulder.rotation.set(-2.35 - pump, 0, 0.38);
          s.rightElbow.rotation.set(-0.25, 0, 0);
        } else {
          s.leftShoulder.rotation.set(-0.76, 0.24 - clapOpen * 0.58, 0.14 - clapOpen * 0.48);
          s.leftElbow.rotation.set(-1.16, 0, 0.42 - clapOpen * 0.78);

          s.rightShoulder.rotation.set(-0.76, -0.24 + clapOpen * 0.58, -0.14 + clapOpen * 0.48);
          s.rightElbow.rotation.set(-1.16, 0, -0.42 + clapOpen * 0.78);
        }
      } else if (isGasp) {
        s.root.position.y = s.baseY;
        s.shadowDisc.position.y = 0.005;
        s.bodyPivot.rotation.x = -0.04;
        s.headPivot.rotation.y = clampedHeadYaw + Math.sin(t * 10) * 0.14;
        s.headPivot.rotation.x = 0.06;

        s.leftShoulder.rotation.set(-0.22, 0, -0.3);
        s.leftElbow.rotation.set(-0.75, 0, -0.34);
        s.rightShoulder.rotation.set(-0.22, 0, 0.3);
        s.rightElbow.rotation.set(-0.75, 0, 0.34);
      } else {
        s.root.position.y = s.baseY;
        s.shadowDisc.position.y = 0.005;
        s.bodyPivot.rotation.x = Math.sin(t * 1.4) * 0.018;
        s.bodyPivot.rotation.z = Math.sin(t * 0.65) * 0.015;
        s.headPivot.rotation.y = clampedHeadYaw + Math.sin(t * 0.8) * 0.06;
        s.headPivot.rotation.x = 0.1 + Math.sin(t * 1.2) * 0.025;

        s.leftShoulder.rotation.set(Math.sin(t * 1.05) * 0.03, 0, -0.1);
        s.leftElbow.rotation.set(-0.16, 0, 0.04);
        s.rightShoulder.rotation.set(-Math.sin(t * 1.05) * 0.03, 0, 0.1);
        s.rightElbow.rotation.set(-0.16, 0, -0.04);
      }
    }
  }
}
