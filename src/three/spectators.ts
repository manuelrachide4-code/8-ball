import * as THREE from 'three';

export type CrowdReaction = 'idle' | 'applaud' | 'victory' | 'gasp';

interface SpectatorOutfit {
  shirt: string;
  tie?: string;
  jacket?: string;
  trousers: string;
  skin: string;
  hair: string;
  beard?: boolean;
  shoes: string;
}

interface SpectatorRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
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
  // Featured lead spectator matching user's reference (white dress shirt, royal blue tie, navy trousers, beard)
  {
    x: -1.78,
    z: -2.68,
    scale: 0.88,
    outfit: {
      shirt: '#f8fafc',
      tie: '#1d4ed8',
      trousers: '#1e293b',
      skin: '#e8b99a',
      hair: '#a17347',
      beard: true,
      shoes: '#6b3e26',
    },
  },
  // Back lounge bar spectators watching the championship table
  {
    x: 0.72,
    z: -2.95,
    scale: 0.86,
    outfit: {
      shirt: '#e2e8f0',
      jacket: '#1c1917',
      tie: '#b91c1c',
      trousers: '#111827',
      skin: '#d49e7c',
      hair: '#292524',
      shoes: '#1c1917',
    },
  },
  {
    x: 1.98,
    z: -1.45,
    scale: 0.85,
    outfit: {
      shirt: '#0f766e',
      trousers: '#1e293b',
      skin: '#f1c6ab',
      hair: '#451a03',
      shoes: '#3f2012',
    },
  },
  {
    x: -2.05,
    z: -0.35,
    scale: 0.87,
    outfit: {
      shirt: '#f8fafc',
      jacket: '#312e81',
      trousers: '#0f172a',
      skin: '#8d5524',
      hair: '#171717',
      shoes: '#1c1917',
    },
  },
  {
    x: 2.08,
    z: 0.55,
    scale: 0.86,
    outfit: {
      shirt: '#fef3c7',
      jacket: '#7c2d12',
      trousers: '#1f2937',
      skin: '#e5b293',
      hair: '#78350f',
      beard: true,
      shoes: '#451a03',
    },
  },
  {
    x: -0.58,
    z: -3.15,
    scale: 0.84,
    outfit: {
      shirt: '#f1f5f9',
      tie: '#047857',
      trousers: '#1e293b',
      skin: '#c68642',
      hair: '#1c1917',
      shoes: '#29170e',
    },
  },
];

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

    // Tapered athletic capsule/lathe-like human proportions
    const legGeo = new THREE.CapsuleGeometry(0.058, 0.72, 6, 12);
    const shoeGeo = new THREE.CapsuleGeometry(0.042, 0.11, 4, 8);
    shoeGeo.rotateX(Math.PI / 2);
    const torsoGeo = new THREE.CylinderGeometry(0.158, 0.125, 0.52, 14);
    const shoulderCapGeo = new THREE.CapsuleGeometry(0.056, 0.25, 6, 10);
    shoulderCapGeo.rotateZ(Math.PI / 2);
    const beltGeo = new THREE.CylinderGeometry(0.132, 0.132, 0.036, 14);
    const collarGeo = new THREE.CylinderGeometry(0.068, 0.088, 0.045, 12);
    const tieGeo = new THREE.BoxGeometry(0.034, 0.31, 0.015);
    const neckGeo = new THREE.CylinderGeometry(0.048, 0.054, 0.075, 10);
    const headGeo = new THREE.SphereGeometry(0.105, 16, 14);
    const hairGeo = new THREE.SphereGeometry(0.111, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const beardGeo = new THREE.SphereGeometry(0.101, 12, 10, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.44);
    const eyeGeo = new THREE.SphereGeometry(0.012, 8, 8);
    const upperArmGeo = new THREE.CapsuleGeometry(0.042, 0.21, 6, 10);
    const forearmGeo = new THREE.CapsuleGeometry(0.035, 0.2, 6, 10);
    const handGeo = new THREE.SphereGeometry(0.036, 10, 8);

    const floorY = -0.78;
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.3 });

    SPECTATOR_LAYOUTS.forEach((spec, idx) => {
      const o = spec.outfit;
      const root = new THREE.Group();
      const yaw = Math.atan2(-spec.x, -spec.z);
      root.position.set(spec.x, floorY, spec.z);
      root.rotation.y = yaw;
      root.scale.setScalar(spec.scale);

      const trouserMat = new THREE.MeshStandardMaterial({ color: o.trousers, roughness: 0.72 });
      const shirtMat = new THREE.MeshStandardMaterial({ color: o.jacket ?? o.shirt, roughness: 0.58 });
      const innerShirtMat = new THREE.MeshStandardMaterial({ color: o.shirt, roughness: 0.52 });
      const skinMat = new THREE.MeshStandardMaterial({ color: o.skin, roughness: 0.65 });
      const hairMat = new THREE.MeshStandardMaterial({ color: o.hair, roughness: 0.85 });
      const shoeMat = new THREE.MeshStandardMaterial({ color: o.shoes, roughness: 0.45 });
      const beltMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.5 });

      // Legs + Tapered Shoes
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, trouserMat);
        leg.position.set(side * 0.082, 0.44, 0);
        leg.castShadow = castShadows;
        root.add(leg);

        const shoe = new THREE.Mesh(shoeGeo, shoeMat);
        shoe.position.set(side * 0.082, 0.035, 0.045);
        root.add(shoe);
      }

      // Upper Body Pivot
      const bodyPivot = new THREE.Group();
      bodyPivot.position.set(0, 0.84, 0);
      root.add(bodyPivot);

      const torso = new THREE.Mesh(torsoGeo, shirtMat);
      torso.position.set(0, 0.26, 0);
      torso.scale.set(1.05, 1, 0.68);
      torso.castShadow = castShadows;
      bodyPivot.add(torso);

      // Sloped soft shoulders bridge
      const shoulders = new THREE.Mesh(shoulderCapGeo, shirtMat);
      shoulders.position.set(0, 0.485, 0);
      shoulders.scale.set(1, 0.85, 0.88);
      bodyPivot.add(shoulders);

      if (o.jacket) {
        const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.34, 0.025), innerShirtMat);
        shirtFront.position.set(0, 0.33, 0.088);
        bodyPivot.add(shirtFront);
      }

      const collar = new THREE.Mesh(collarGeo, innerShirtMat);
      collar.position.set(0, 0.525, 0.01);
      bodyPivot.add(collar);

      const belt = new THREE.Mesh(beltGeo, beltMat);
      belt.position.set(0, 0.02, 0);
      belt.scale.set(1.02, 1, 0.72);
      bodyPivot.add(belt);

      if (o.tie) {
        const tieMat = new THREE.MeshStandardMaterial({ color: o.tie, roughness: 0.38 });
        const tie = new THREE.Mesh(tieGeo, tieMat);
        tie.position.set(0, 0.31, 0.105);
        bodyPivot.add(tie);
      }

      // Head Pivot
      const headPivot = new THREE.Group();
      headPivot.position.set(0, 0.55, 0);
      bodyPivot.add(headPivot);

      const neck = new THREE.Mesh(neckGeo, skinMat);
      neck.position.set(0, 0.03, 0);
      headPivot.add(neck);

      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.set(0, 0.145, 0);
      head.scale.set(0.9, 1.06, 0.94);
      head.castShadow = castShadows;
      headPivot.add(head);

      // Eyes for lively expression
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(eyeGeo, eyeMat);
        eye.position.set(side * 0.034, 0.152, 0.088);
        headPivot.add(eye);
      }

      const hair = new THREE.Mesh(hairGeo, hairMat);
      hair.position.set(0, 0.158, -0.008);
      hair.scale.set(0.94, 1.04, 0.98);
      headPivot.add(hair);

      if (o.beard) {
        const beard = new THREE.Mesh(beardGeo, hairMat);
        beard.position.set(0, 0.125, 0.012);
        beard.scale.set(0.92, 1.04, 0.96);
        headPivot.add(beard);
      }

      // Articulated Arms
      const makeArm = (side: -1 | 1) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.19, 0.48, 0);
        bodyPivot.add(shoulder);

        const upper = new THREE.Mesh(upperArmGeo, shirtMat);
        upper.position.set(0, -0.13, 0);
        upper.castShadow = castShadows;
        shoulder.add(upper);

        const elbow = new THREE.Group();
        elbow.position.set(0, -0.26, 0);
        shoulder.add(elbow);

        const fore = new THREE.Mesh(forearmGeo, o.jacket ? shirtMat : innerShirtMat);
        fore.position.set(0, -0.12, 0);
        fore.castShadow = castShadows;
        elbow.add(fore);

        const hand = new THREE.Mesh(handGeo, skinMat);
        hand.position.set(0, -0.25, 0);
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
        baseX: spec.x,
        baseY: floorY,
        baseZ: spec.z,
        baseYaw: yaw,
        phaseOffset: idx * 1.37,
        clapSpeed: 11.5 + (idx % 3) * 1.4,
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
        const bounce = Math.abs(Math.sin(t * (isVictory ? 6.5 : 4.2))) * (isVictory ? 0.05 : 0.025);

        s.root.position.y = s.baseY + bounce;
        s.bodyPivot.rotation.x = 0.08 + Math.sin(t * 4) * 0.03;
        s.headPivot.rotation.y = clampedHeadYaw * 0.65;
        s.headPivot.rotation.x = Math.sin(t * 7) * 0.09;

        if (isVictory && i % 2 === 1) {
          const pump = Math.sin(t * 8) * 0.25;
          s.leftShoulder.rotation.set(-2.35 + pump, 0, -0.38);
          s.leftElbow.rotation.set(-0.25, 0, 0);
          s.rightShoulder.rotation.set(-2.35 - pump, 0, 0.38);
          s.rightElbow.rotation.set(-0.25, 0, 0);
        } else {
          s.leftShoulder.rotation.set(-0.78, 0.25 - clapOpen * 0.6, 0.15 - clapOpen * 0.5);
          s.leftElbow.rotation.set(-1.18, 0, 0.42 - clapOpen * 0.8);

          s.rightShoulder.rotation.set(-0.78, -0.25 + clapOpen * 0.6, -0.15 + clapOpen * 0.5);
          s.rightElbow.rotation.set(-1.18, 0, -0.42 + clapOpen * 0.8);
        }
      } else if (isGasp) {
        s.root.position.y = s.baseY;
        s.bodyPivot.rotation.x = -0.04;
        s.headPivot.rotation.y = clampedHeadYaw + Math.sin(t * 10) * 0.16;
        s.headPivot.rotation.x = 0.08;

        s.leftShoulder.rotation.set(-0.2, 0, -0.32);
        s.leftElbow.rotation.set(-0.75, 0, -0.35);
        s.rightShoulder.rotation.set(-0.2, 0, 0.32);
        s.rightElbow.rotation.set(-0.75, 0, 0.35);
      } else {
        s.root.position.y = s.baseY;
        s.bodyPivot.rotation.x = Math.sin(t * 1.4) * 0.02;
        s.headPivot.rotation.y = clampedHeadYaw + Math.sin(t * 0.8) * 0.06;
        s.headPivot.rotation.x = 0.14 + Math.sin(t * 1.2) * 0.03;

        s.leftShoulder.rotation.set(Math.sin(t * 1.1) * 0.04, 0, -0.09);
        s.leftElbow.rotation.set(-0.18, 0, 0.06);
        s.rightShoulder.rotation.set(-Math.sin(t * 1.1) * 0.04, 0, 0.09);
        s.rightElbow.rotation.set(-0.18, 0, -0.06);
      }
    }
  }
}
