import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BallState,
  CameraPreset,
  CustomizationItem,
  GameMode,
  GraphicsQuality,
  PredictionResult,
  ShotInput,
  SpinInput,
  TableDimensions,
  TurnResolutionInput,
} from '../game/types';
import { getItemById } from '../game/catalog';
import {
  applyCueStrike,
  getPockets,
  getTableDims,
  isValidCueBallPlacement,
  PocketDropPhysics,
  predictShotTrajectory,
  stepBilliardPhysics,
} from '../game/physics';
import {
  createBallTexture,
  createContactShadowTexture,
  createFeltTextures,
  createWoodTextures,
} from './textures';
import { audioEngine } from './audio';
import { CrowdManager, CrowdReaction } from './spectators';

export interface PoolSceneCallbacks {
  onShotComplete: (tracker: TurnResolutionInput, balls: BallState[]) => void;
  onAimChange: (angle: number, prediction: PredictionResult) => void;
  onCueBallPlaced: (x: number, z: number) => void;
  onBallPocketedLive: (ballId: number) => void;
}

export interface PoolSceneOptions {
  mode: GameMode;
  equipped: {
    cue: string;
    table: string;
    lighting: string;
    balls: string;
    effect: string;
  };
  graphicsQuality: GraphicsQuality;
  lowPowerMode: boolean;
  aimLineLength: 'short' | 'medium' | 'pro';
  cameraSensitivity: number;
}

const _vec3 = new THREE.Vector3();
const _vec3b = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _dummy = new THREE.Object3D();
const _feltPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

export class PoolSceneController {
  private container: HTMLElement;
  private callbacks: PoolSceneCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();

  // Game & physics state
  private dims: TableDimensions;
  private balls: BallState[] = [];
  private pocketDrop: PocketDropPhysics;
  private isSimulating = false;
  private turnTracker: TurnResolutionInput | null = null;
  private isLegalTargetFn: (b: BallState) => boolean = () => true;

  // Interactive aiming state
  private phase: 'tour' | 'aiming' | 'shooting' | 'simulating' | 'placing' | 'paused' = 'tour';
  private aimAngle = -Math.PI / 2;
  private pullAmount = 0; // 0..1 visual cue pull-back
  private spin: SpinInput = { x: 0, y: 0 };
  private cameraPreset: CameraPreset = 'aim';
  private userCanControl = true;
  private inKitchenOnly = false;
  private tourTime = 0;

  // Cue strike animation
  private strikeAnimActive = false;
  private strikeAnimT = 0;
  private strikeStartPull = 0;
  private pendingShot: ShotInput | null = null;

  // Camera smooth targets & interactive rotation/zoom
  private desiredCamPos = new THREE.Vector3(0, 1.35, 2.25);
  private desiredCamTarget = new THREE.Vector3(0, 0.04, 0);
  private cameraShakeTrauma = 0;
  private manualOrbitActive = false;
  private camZoomOffset = 0;
  private camYawOffset = 0;
  private camPitchOffset = 0;
  private gyroYawOffset = 0;
  private gyroPitchOffset = 0;
  private gyroBaseAlpha: number | null = null;
  private gyroBaseBeta: number | null = null;
  private gyroPermissionRequested = false;

  // Scene groups & meshes
  private tableGroup = new THREE.Group();
  private loungeGroup = new THREE.Group();
  private lampFixtureGroup = new THREE.Group();
  private ballsGroup = new THREE.Group();
  private cueGroup = new THREE.Group();
  private aimGroup = new THREE.Group();

  private ballMeshes = new Map<number, THREE.Mesh>();
  private ballShadowMeshes = new Map<number, THREE.Mesh>();
  private ballGeo: THREE.SphereGeometry;
  private shadowGeo: THREE.PlaneGeometry;
  private shadowMat: THREE.MeshBasicMaterial;
  private contactShadowTex: THREE.CanvasTexture;

  // Aim visuals (ribbon beams so width works in all WebGL drivers)
  private aimBeam!: THREE.Mesh;
  private targetBeam!: THREE.Mesh;
  private deflectBeam!: THREE.Mesh;
  private ghostRing!: THREE.Mesh;
  private placementRing!: THREE.Mesh;

  // Lights
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private tableLampA!: THREE.PointLight;
  private tableLampB!: THREE.PointLight;

  // Particle pool (chalk / impact sparks)
  private particleMesh!: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private effectColor = new THREE.Color('#60a5fa');

  // Animated spectators & pocket ripple rings
  private crowd!: CrowdManager;
  private pocketRipples: Array<{ mesh: THREE.Mesh; life: number; maxLife: number }> = [];
  private rippleCursor = 0;
  private rackDropT = 0;

  // Pointer interaction
  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2();
  private isDraggingAim = false;
  private isDraggingOrbit = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private resizeObserver: ResizeObserver;

  private options: PoolSceneOptions;

  constructor(
    container: HTMLElement,
    options: PoolSceneOptions,
    callbacks: PoolSceneCallbacks,
  ) {
    this.container = container;
    this.options = options;
    this.callbacks = callbacks;
    this.dims = getTableDims(options.mode);
    this.pocketDrop = new PocketDropPhysics(this.dims);

    // 1. Detect Software WebGL
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // 2. Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && options.graphicsQuality !== 'low',
      powerPreference: options.lowPowerMode ? 'low-power' : 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.applyQualitySettings();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // 3. Scene & Studio Environment reflections
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#130f0d');
    this.scene.fog = new THREE.FogExp2('#130f0d', 0.085);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // 4. Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 45);
    this.camera.position.set(1.85, 1.35, 2.35);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.55;
    this.controls.maxDistance = 4.6;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.08;
    this.controls.enabled = false;

    // 5. Shared ball geometries & contact shadow
    this.ballGeo = new THREE.SphereGeometry(this.dims.ballRadius, 32, 24);
    this.shadowGeo = new THREE.PlaneGeometry(this.dims.ballRadius * 2.7, this.dims.ballRadius * 2.7);
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowTex = createContactShadowTexture();
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });

    // 6. Build scene components
    this.setupLighting();
    this.buildLoungeEnvironment();
    this.buildPoolTable();
    this.buildCueStick();
    this.buildAimLines();
    this.buildParticlePool();
    this.buildPocketRipples();
    this.crowd = new CrowdManager(!this.isSoftwareGl && options.graphicsQuality !== 'low');
    this.crowd.setLowPowerCount(options.lowPowerMode || options.graphicsQuality === 'low');

    this.scene.add(this.loungeGroup);
    this.scene.add(this.lampFixtureGroup);
    this.scene.add(this.tableGroup);
    this.scene.add(this.ballsGroup);
    this.scene.add(this.cueGroup);
    this.scene.add(this.aimGroup);
    this.scene.add(this.crowd.group);

    this.applyCustomization(options.equipped, true);

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 7. Events, ResizeObserver & Orientation handling
    this.bindInputEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.handleResize();

    // 8. Defer initial tick until caller finishes syncRack / startMatch on mount
    this.lastTime = performance.now();
    this.frameId = window.setTimeout(this.tick, 0);
  }

  private applyQualitySettings() {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      return;
    }
    const maxPR =
      this.options.lowPowerMode || this.options.graphicsQuality === 'low'
        ? 1
        : this.options.graphicsQuality === 'medium'
          ? 1.5
          : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPR));
    this.renderer.shadowMap.enabled = this.options.graphicsQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  private setupLighting() {
    this.hemiLight = new THREE.HemisphereLight('#c4d8f2', '#2f1e14', 0.65);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff2dc', 1.85);
    this.keyLight.position.set(0.75, 3.2, 0.9);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 7.5;
    this.keyLight.shadow.camera.left = -1.8;
    this.keyLight.shadow.camera.right = 1.8;
    this.keyLight.shadow.camera.top = 1.8;
    this.keyLight.shadow.camera.bottom = -1.8;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    // Two warm overhead pendant bulb point lights above the playing bed
    this.tableLampA = new THREE.PointLight('#ffe5bd', 1.4, 5.5, 1.6);
    this.tableLampA.position.set(0, 1.35, -0.65);
    this.scene.add(this.tableLampA);

    this.tableLampB = new THREE.PointLight('#ffe5bd', 1.4, 5.5, 1.6);
    this.tableLampB.position.set(0, 1.35, 0.65);
    this.scene.add(this.tableLampB);

    // Soft warm lounge fill from front-ceiling so spectator faces & bar props read cleanly
    const loungeFill = new THREE.PointLight('#fff0dc', 1.15, 9.0, 1.3);
    loungeFill.position.set(0, 1.65, 1.6);
    this.scene.add(loungeFill);
  }

  private buildLoungeEnvironment() {
    this.loungeGroup.clear();
    this.lampFixtureGroup.clear();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Hardwood lounge floor at y = -0.78
    const floorWood = createWoodTextures('#2b1a12', maxAniso);
    floorWood.map.repeat.set(8, 8);
    floorWood.bumpMap.repeat.set(8, 8);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorWood.map,
      bumpMap: floorWood.bumpMap,
      bumpScale: 0.004,
      roughness: 0.52,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.78;
    floor.receiveShadow = true;
    this.loungeGroup.add(floor);

    // Dark luxury woven rug under table
    const rugMat = new THREE.MeshStandardMaterial({
      color: '#1b1d24',
      roughness: 0.92,
      metalness: 0.0,
    });
    const rug = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.012, 4.4), rugMat);
    rug.position.set(0, -0.774, 0);
    rug.receiveShadow = true;
    this.loungeGroup.add(rug);

    // Architectural lounge walls with dark wainscoting
    const wallMat = new THREE.MeshStandardMaterial({
      color: '#181312',
      roughness: 0.82,
      metalness: 0.04,
    });
    const wainscotMat = new THREE.MeshStandardMaterial({
      color: '#281912',
      roughness: 0.55,
      metalness: 0.06,
    });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(14, 4.5, 0.2), wallMat);
    backWall.position.set(0, 1.45, -4.8);
    this.loungeGroup.add(backWall);

    const backWainscot = new THREE.Mesh(new THREE.BoxGeometry(13.8, 1.15, 0.08), wainscotMat);
    backWainscot.position.set(0, -0.2, -4.68);
    this.loungeGroup.add(backWainscot);

    // Architectural Wood Wall Pilasters & Crown Molding
    const pilasterGeo = new THREE.BoxGeometry(0.18, 4.4, 0.14);
    for (const px of [-4.4, -2.2, 2.2, 4.4]) {
      const pil = new THREE.Mesh(pilasterGeo, wainscotMat);
      pil.position.set(px, 1.4, -4.66);
      this.loungeGroup.add(pil);
    }
    const crownMolding = new THREE.Mesh(new THREE.BoxGeometry(14, 0.14, 0.18), wainscotMat);
    crownMolding.position.set(0, 3.6, -4.66);
    this.loungeGroup.add(crownMolding);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.5, 12), wallMat);
    leftWall.position.set(-5.2, 1.45, 0);
    this.loungeGroup.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.5, 12), wallMat);
    rightWall.position.set(5.2, 1.45, 0);
    this.loungeGroup.add(rightWall);

    // Warm Brass Wall Sconces & Framed Billiard Lounge Art on Back/Side Walls
    const sconceBrassMat = new THREE.MeshStandardMaterial({
      color: '#d4af37',
      roughness: 0.25,
      metalness: 0.85,
    });
    const sconceGlowMat = new THREE.MeshBasicMaterial({ color: '#ffd99e' });
    const sconceShadeGeo = new THREE.CylinderGeometry(0.06, 0.1, 0.18, 14, 1, true);
    const sconceBracketGeo = new THREE.BoxGeometry(0.05, 0.18, 0.06);

    for (const sx of [-3.3, 3.3]) {
      const bracket = new THREE.Mesh(sconceBracketGeo, sconceBrassMat);
      bracket.position.set(sx, 1.35, -4.65);
      this.loungeGroup.add(bracket);

      const shade = new THREE.Mesh(sconceShadeGeo, sconceGlowMat);
      shade.position.set(sx, 1.48, -4.55);
      this.loungeGroup.add(shade);

      // Framed classic cue-club artwork
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.64, 0.04), wainscotMat);
      frame.position.set(sx, 1.45, -4.67);
      this.loungeGroup.add(frame);

      const canvasArt = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.52, 0.045),
        new THREE.MeshStandardMaterial({ color: '#1b362a', roughness: 0.68 }),
      );
      canvasArt.position.set(sx, 1.45, -4.668);
      this.loungeGroup.add(canvasArt);
    }

    // Lounge Bar Credenza + Tiered Backlit Shelves + Sculpted Bottles
    const barWoodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorWood.map,
      roughness: 0.32,
      metalness: 0.08,
    });
    const credenza = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.86, 0.55), barWoodMat);
    credenza.position.set(0, -0.35, -4.38);
    this.loungeGroup.add(credenza);

    const barTop = new THREE.Mesh(
      new THREE.BoxGeometry(3.96, 0.045, 0.64),
      new THREE.MeshStandardMaterial({ color: '#16171b', roughness: 0.22, metalness: 0.24 }),
    );
    barTop.position.set(0, 0.1, -4.38);
    this.loungeGroup.add(barTop);

    // Warm recessed bar alcove frame + dark mirror backing + glowing shelves
    const alcoveMat = new THREE.MeshStandardMaterial({
      color: '#2c1b12',
      roughness: 0.45,
      metalness: 0.08,
    });
    const alcoveFrame = new THREE.Mesh(new THREE.BoxGeometry(3.46, 1.38, 0.12), alcoveMat);
    alcoveFrame.position.set(0, 0.92, -4.64);
    this.loungeGroup.add(alcoveFrame);

    const alcoveMirror = new THREE.Mesh(
      new THREE.PlaneGeometry(3.16, 1.18),
      new THREE.MeshStandardMaterial({ color: '#1c1816', roughness: 0.14, metalness: 0.72 }),
    );
    alcoveMirror.position.set(0, 0.92, -4.57);
    this.loungeGroup.add(alcoveMirror);

    const shelfGlowMat = new THREE.MeshBasicMaterial({ color: '#f5b056' });
    for (const sy of [0.55, 0.95, 1.35]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.035, 0.15), shelfGlowMat);
      strip.position.set(0, sy, -4.54);
      this.loungeGroup.add(strip);
    }

    // Realistic LatheGeometry sculpted liquor bottles with shoulders, necks & caps
    const bottleGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.04, 0.005),
        new THREE.Vector2(0.042, 0.14),
        new THREE.Vector2(0.036, 0.165),
        new THREE.Vector2(0.014, 0.195),
        new THREE.Vector2(0.014, 0.245),
        new THREE.Vector2(0.017, 0.255),
        new THREE.Vector2(0.0, 0.258),
      ],
      14,
    );
    const bottleMat = new THREE.MeshPhysicalMaterial({
      color: '#b45309',
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 1,
    });
    const bottleCount = 24;
    const bottles = new THREE.InstancedMesh(bottleGeo, bottleMat, bottleCount);
    const palette = [
      new THREE.Color('#d97706'),
      new THREE.Color('#047857'),
      new THREE.Color('#991b1b'),
      new THREE.Color('#eab308'),
    ];
    for (let i = 0; i < bottleCount; i++) {
      const row = i < 12 ? 0 : 1;
      const col = i % 12;
      _dummy.position.set(-1.32 + col * 0.24, row === 0 ? 0.568 : 0.968, -4.49);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 0.92 + (i % 3) * 0.12, 1);
      _dummy.updateMatrix();
      bottles.setMatrixAt(i, _dummy.matrix);
      bottles.setColorAt(i, palette[i % palette.length]);
    }
    bottles.computeBoundingSphere();
    this.loungeGroup.add(bottles);

    // Overhead suspended brass billiard pendant fixture (high enough & auto-hidden in overhead mode)
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#d4af37',
      roughness: 0.25,
      metalness: 0.88,
    });
    const shadeMat = new THREE.MeshStandardMaterial({
      color: '#11442c',
      roughness: 0.32,
      metalness: 0.15,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#fff3d6' });

    const lightBar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.5, 12), brassMat);
    lightBar.rotation.x = Math.PI / 2;
    lightBar.position.set(0, 1.88, 0);
    this.lampFixtureGroup.add(lightBar);

    for (const zPos of [-0.62, 0.62]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.9, 10), brassMat);
      rod.position.set(0, 2.33, zPos);
      this.lampFixtureGroup.add(rod);

      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 0.16, 20, 1, true),
        shadeMat,
      );
      shade.position.set(0, 1.8, zPos);
      this.lampFixtureGroup.add(shade);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), bulbMat);
      bulb.position.set(0, 1.75, zPos);
      this.lampFixtureGroup.add(bulb);
    }
  }

  private buildPoolTable() {
    this.tableGroup.clear();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const tableItem = getItemById(this.options.equipped.table);
    const feltColor = tableItem?.primaryColor ?? '#0f7a44';
    const woodColor = tableItem?.secondaryColor ?? '#3f2012';
    const accentColor = tableItem?.accentColor ?? '#d4af37';

    const w = this.dims.width;
    const l = this.dims.length;
    const railWidth = 0.115;
    const cushionDepth = 0.036;
    const railHeight = 0.044;

    // 1. Slate playing surface (top at y = -ballRadius so balls sit cleanly at y = 0!)
    const bedY = -this.dims.ballRadius;
    const feltTex = createFeltTextures(feltColor, this.options.mode, maxAniso);
    const feltMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: feltTex.map,
      bumpMap: feltTex.bumpMap,
      bumpScale: 0.0025,
      roughness: 0.88,
      metalness: 0.0,
    });
    const feltMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.024, l + 0.08), feltMat);
    feltMesh.position.set(0, bedY - 0.012, 0);
    feltMesh.receiveShadow = true;
    this.tableGroup.add(feltMesh);

    // 2. Rubber Cushion Strips (same cloth color, distinct beveled silhouette)
    const cushionMat = new THREE.MeshStandardMaterial({
      color: feltColor,
      roughness: 0.82,
      metalness: 0.02,
    });
    const sideSegmentLen = l / 2 - this.dims.cornerPocketRadius - this.dims.sidePocketRadius * 0.75;
    const endSegmentLen = w - this.dims.cornerPocketRadius * 2.1;

    // 4 long side cushions (2 left, 2 right)
    for (const side of [-1, 1]) {
      for (const halfZ of [-1, 1]) {
        const zCenter = halfZ * (l / 4 + this.dims.sidePocketRadius * 0.35 - this.dims.cornerPocketRadius * 0.2);
        const cushion = new THREE.Mesh(
          new THREE.BoxGeometry(cushionDepth, railHeight * 0.82, sideSegmentLen),
          cushionMat,
        );
        cushion.position.set(
          side * (w / 2 + cushionDepth / 2),
          bedY + railHeight * 0.41,
          zCenter,
        );
        cushion.castShadow = true;
        cushion.receiveShadow = true;
        this.tableGroup.add(cushion);
      }
    }

    // 2 end cushions
    for (const end of [-1, 1]) {
      const cushion = new THREE.Mesh(
        new THREE.BoxGeometry(endSegmentLen, railHeight * 0.82, cushionDepth),
        cushionMat,
      );
      cushion.position.set(
        0,
        bedY + railHeight * 0.41,
        end * (l / 2 + cushionDepth / 2),
      );
      cushion.castShadow = true;
      cushion.receiveShadow = true;
      this.tableGroup.add(cushion);
    }

    // 3. Hardwood Apron & Top Rails
    const woodTex = createWoodTextures(woodColor, maxAniso);
    const woodMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: woodTex.map,
      bumpMap: woodTex.bumpMap,
      bumpScale: 0.003,
      roughness: 0.28,
      metalness: 0.05,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
    });

    const outerW = w + cushionDepth * 2 + railWidth * 2;
    const outerL = l + cushionDepth * 2 + railWidth * 2;

    // Left & right top wooden rails
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(railWidth, railHeight, outerL),
        woodMat,
      );
      rail.position.set(
        side * (w / 2 + cushionDepth + railWidth / 2),
        bedY + railHeight / 2,
        0,
      );
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.tableGroup.add(rail);
    }
    // Top & bottom wooden rails
    for (const end of [-1, 1]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(w + cushionDepth * 2, railHeight, railWidth),
        woodMat,
      );
      rail.position.set(
        0,
        bedY + railHeight / 2,
        end * (l / 2 + cushionDepth + railWidth / 2),
      );
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.tableGroup.add(rail);
    }

    // Sub-table hardwood cabinet apron
    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(outerW - 0.08, 0.19, outerL - 0.08),
      woodMat,
    );
    cabinet.position.set(0, bedY - 0.115, 0);
    cabinet.castShadow = true;
    this.tableGroup.add(cabinet);

    // 4. Mother-of-pearl Diamond Sights (InstancedMesh)
    const sightGeo = new THREE.BoxGeometry(0.012, 0.003, 0.012);
    sightGeo.rotateY(Math.PI / 4);
    const sightMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.15,
      metalness: 0.3,
    });
    const sightCoords: Array<[number, number]> = [];
    for (const side of [-1, 1]) {
      const rx = side * (w / 2 + cushionDepth + railWidth * 0.5);
      for (const f of [-0.375, -0.25, -0.125, 0.125, 0.25, 0.375]) {
        sightCoords.push([rx, f * l]);
      }
    }
    for (const end of [-1, 1]) {
      const rz = end * (l / 2 + cushionDepth + railWidth * 0.5);
      for (const f of [-0.25, 0, 0.25]) {
        sightCoords.push([f * w, rz]);
      }
    }
    const sights = new THREE.InstancedMesh(sightGeo, sightMat, sightCoords.length);
    sightCoords.forEach(([sx, sz], idx) => {
      _dummy.position.set(sx, bedY + railHeight + 0.001, sz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      sights.setMatrixAt(idx, _dummy.matrix);
    });
    sights.computeBoundingSphere();
    this.tableGroup.add(sights);

    // 5. Pockets (Dark recessed wells + leather collars + metallic corner castings)
    const pockets = getPockets(this.dims);
    const pocketWellMat = new THREE.MeshBasicMaterial({ color: '#050608' });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: '#181414',
      roughness: 0.65,
      metalness: 0.1,
    });
    const castingMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      roughness: 0.22,
      metalness: 0.88,
    });

    for (const p of pockets) {
      const well = new THREE.Mesh(
        new THREE.CylinderGeometry(p.radius * 0.9, p.radius * 0.75, 0.09, 20),
        pocketWellMat,
      );
      well.position.set(p.x, bedY - 0.04, p.z);
      this.tableGroup.add(well);

      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(p.radius * 0.94, 0.014, 10, 22),
        leatherMat,
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.set(p.x, bedY + railHeight * 0.76, p.z);
      this.tableGroup.add(collar);

      // Outer brass/chrome pocket trim arc seated cleanly on the outer rail edge
      const plate = new THREE.Mesh(
        new THREE.TorusGeometry(p.radius * 1.06, 0.012, 10, 18, Math.PI),
        castingMat,
      );
      plate.rotation.x = Math.PI / 2;
      plate.position.set(p.x, bedY + railHeight + 0.002, p.z);
      if (p.isSide) {
        plate.rotation.z = p.x < 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        // Point outer arc away from table center (0, 0)
        const outAngle = Math.atan2(p.z, p.x);
        plate.rotation.z = outAngle - Math.PI / 2;
      }
      this.tableGroup.add(plate);
    }

    // 6. Four Tapered Hardwood Legs & Brushed Brass Leveler Feet (floor at y = -0.78)
    const legTopY = bedY - 0.21;
    const floorY = -0.78;
    const legH = legTopY - floorY - 0.03;
    const legGeo = new THREE.CylinderGeometry(0.085, 0.055, legH, 16);
    const footGeo = new THREE.CylinderGeometry(0.062, 0.068, 0.03, 16);

    for (const lx of [-1, 1]) {
      for (const lz of [-1, 1]) {
        const px = lx * (outerW * 0.39);
        const pz = lz * (outerL * 0.37);

        const leg = new THREE.Mesh(legGeo, woodMat);
        leg.position.set(px, floorY + 0.03 + legH / 2, pz);
        leg.castShadow = true;
        this.tableGroup.add(leg);

        const foot = new THREE.Mesh(footGeo, castingMat);
        foot.position.set(px, floorY + 0.015, pz);
        this.tableGroup.add(foot);
      }
    }
  }

  private buildCueStick() {
    this.cueGroup.clear();
    const cueItem: CustomizationItem | undefined = getItemById(this.options.equipped.cue);
    const shaftColor = cueItem?.primaryColor ?? '#d9a468';
    const buttColor = cueItem?.secondaryColor ?? '#3a2214';
    const ringColor = cueItem?.accentColor ?? '#d4af37';

    // Pivot at tip (z = 0), extending backward along +Z
    const tipMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.9 });
    const ferruleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.22 });
    const shaftMat = new THREE.MeshPhysicalMaterial({
      color: shaftColor,
      roughness: 0.28,
      clearcoat: 0.5,
    });
    const jointMat = new THREE.MeshStandardMaterial({
      color: ringColor,
      roughness: 0.2,
      metalness: 0.9,
    });
    const buttMat = new THREE.MeshPhysicalMaterial({
      color: buttColor,
      roughness: 0.24,
      clearcoat: 0.7,
    });
    const bumperMat = new THREE.MeshStandardMaterial({ color: '#111317', roughness: 0.85 });

    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0065, 0.009, 14), tipMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.0045;

    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.007, 0.022, 14), ferruleMat);
    ferrule.rotation.x = Math.PI / 2;
    ferrule.position.z = 0.02;

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.0105, 0.72, 16), shaftMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.391;
    shaft.castShadow = true;

    const joint = new THREE.Mesh(new THREE.CylinderGeometry(0.0106, 0.0108, 0.028, 16), jointMat);
    joint.rotation.x = Math.PI / 2;
    joint.position.z = 0.765;

    const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.0108, 0.0148, 0.68, 16), buttMat);
    butt.rotation.x = Math.PI / 2;
    butt.position.z = 1.119;
    butt.castShadow = true;

    const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.0148, 0.014, 0.018, 14), bumperMat);
    bumper.rotation.x = Math.PI / 2;
    bumper.position.z = 1.468;

    this.cueGroup.add(tip, ferrule, shaft, joint, butt, bumper);
  }

  private buildAimLines() {
    this.aimGroup.clear();

    const aimGeo = new THREE.PlaneGeometry(0.009, 1);
    aimGeo.rotateX(-Math.PI / 2);
    const aimMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.aimBeam = new THREE.Mesh(aimGeo, aimMat);

    const targetGeo = new THREE.PlaneGeometry(0.008, 1);
    targetGeo.rotateX(-Math.PI / 2);
    const targetMat = new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.targetBeam = new THREE.Mesh(targetGeo, targetMat);

    const deflectGeo = new THREE.PlaneGeometry(0.007, 1);
    deflectGeo.rotateX(-Math.PI / 2);
    const deflectMat = new THREE.MeshBasicMaterial({
      color: '#93c5fd',
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    });
    this.deflectBeam = new THREE.Mesh(deflectGeo, deflectMat);

    this.ghostRing = new THREE.Mesh(
      new THREE.RingGeometry(this.dims.ballRadius * 0.82, this.dims.ballRadius * 1.05, 32),
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      }),
    );
    this.ghostRing.rotation.x = -Math.PI / 2;

    this.placementRing = new THREE.Mesh(
      new THREE.RingGeometry(this.dims.ballRadius * 1.15, this.dims.ballRadius * 1.45, 32),
      new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      }),
    );
    this.placementRing.rotation.x = -Math.PI / 2;
    this.placementRing.visible = false;

    this.aimGroup.add(this.aimBeam, this.targetBeam, this.deflectBeam, this.ghostRing, this.placementRing);
  }

  private buildParticlePool() {
    const count = 48;
    const geo = new THREE.SphereGeometry(0.0055, 6, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.85,
    });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, count);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
        scale: 1,
      });
      _dummy.position.set(0, -10, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);
  }

  private buildPocketRipples() {
    const geo = new THREE.RingGeometry(0.032, 0.048, 24);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.pocketRipples.push({ mesh, life: 0, maxLife: 0.6 });
    }
  }

  private spawnPocketRipple(x: number, z: number, isGoodPot: boolean) {
    const slot = this.pocketRipples[this.rippleCursor];
    this.rippleCursor = (this.rippleCursor + 1) % this.pocketRipples.length;
    slot.life = 0.001;
    slot.maxLife = 0.62;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, -this.dims.ballRadius + 0.004, z);
    slot.mesh.scale.setScalar(1);
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.set(isGoodPot ? '#fbbf24' : '#ef4444');
    mat.opacity = 0.95;
  }

  private spawnBurst(x: number, y: number, z: number, count: number, speedScale: number) {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      const theta = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.9) * speedScale;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = Math.cos(theta) * spd;
      slot.vy = 0.35 + Math.random() * 0.75 * speedScale;
      slot.vz = Math.sin(theta) * spd;
      slot.life = 0;
      slot.maxLife = 0.25 + Math.random() * 0.25;
      slot.scale = 0.7 + Math.random() * 0.8;
    }
  }

  public syncRack(
    balls: BallState[],
    mode: GameMode,
    isLegalTarget: (b: BallState) => boolean,
  ) {
    const modeChanged = getTableDims(mode).width !== this.dims.width;
    this.dims = getTableDims(mode);
    this.options.mode = mode;
    this.isLegalTargetFn = isLegalTarget;
    this.balls = balls.map((b) => ({ ...b }));
    this.pocketDrop.reset(this.dims);

    if (modeChanged) {
      this.ballGeo.dispose();
      this.ballGeo = new THREE.SphereGeometry(this.dims.ballRadius, 32, 24);
      this.buildPoolTable();
      this.buildAimLines();
    }

    this.rebuildBallMeshes();
    this.rackDropT = 0.34;
    this.updateAimVisuals();
  }

  private rebuildBallMeshes() {
    // Clean old ball textures & materials
    for (const mesh of this.ballMeshes.values()) {
      const mat = mesh.material as THREE.MeshPhysicalMaterial;
      mat.map?.dispose();
      mat.dispose();
      this.ballsGroup.remove(mesh);
    }
    for (const sm of this.ballShadowMeshes.values()) {
      this.ballsGroup.remove(sm);
    }
    this.ballMeshes.clear();
    this.ballShadowMeshes.clear();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    for (const ball of this.balls) {
      const tex = createBallTexture(ball, this.options.equipped.balls, maxAniso);
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: tex,
        roughness: 0.11,
        metalness: this.options.equipped.balls === 'balls_pearl' ? 0.18 : 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.3,
      });

      const mesh = new THREE.Mesh(this.ballGeo, mat);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = true;
      mesh.position.set(ball.x, ball.y, ball.z);
      mesh.visible = !ball.pocketed;
      this.ballsGroup.add(mesh);
      this.ballMeshes.set(ball.id, mesh);

      const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadowMesh.position.set(ball.x, -this.dims.ballRadius + 0.0015, ball.z);
      shadowMesh.visible = !ball.pocketed;
      this.ballsGroup.add(shadowMesh);
      this.ballShadowMeshes.set(ball.id, shadowMesh);
    }
  }

  public applyCustomization(equipped: PoolSceneOptions['equipped'], skipTableCueRebuild = false) {
    const prevBalls = this.options.equipped.balls;
    const prevTable = this.options.equipped.table;
    const prevCue = this.options.equipped.cue;
    this.options.equipped = { ...equipped };

    const lightItem = getItemById(equipped.lighting);
    const bgColor = lightItem?.secondaryColor ?? '#130f0d';
    const lampColor = lightItem?.primaryColor ?? '#ffe5bd';
    this.scene.background = new THREE.Color(bgColor);
    this.scene.fog = new THREE.FogExp2(bgColor, 0.085);
    this.tableLampA.color.set(lampColor);
    this.tableLampB.color.set(lampColor);
    this.keyLight.color.set(lampColor);

    const fxItem = getItemById(equipped.effect);
    this.effectColor.set(fxItem?.primaryColor ?? '#60a5fa');
    (this.particleMesh.material as THREE.MeshBasicMaterial).color.copy(this.effectColor);

    if (!skipTableCueRebuild && prevTable !== equipped.table) {
      this.buildPoolTable();
    }
    if (!skipTableCueRebuild && prevCue !== equipped.cue) {
      this.buildCueStick();
    }
    if (prevBalls !== equipped.balls && this.balls.length > 0) {
      this.rebuildBallMeshes();
    }
  }

  public updatePreferences(prefs: {
    graphicsQuality: GraphicsQuality;
    lowPowerMode: boolean;
    aimLineLength: 'short' | 'medium' | 'pro';
    cameraSensitivity: number;
  }) {
    this.options.graphicsQuality = prefs.graphicsQuality;
    this.options.lowPowerMode = prefs.lowPowerMode;
    this.options.aimLineLength = prefs.aimLineLength;
    this.options.cameraSensitivity = prefs.cameraSensitivity;
    this.crowd?.setLowPowerCount(prefs.lowPowerMode || prefs.graphicsQuality === 'low');
    this.applyQualitySettings();
    this.updateAimVisuals();
  }

  public triggerCrowdReaction(kind: CrowdReaction, duration = 2.8) {
    this.crowd?.triggerReaction(kind, duration);
  }

  public setPhase(
    phase: 'tour' | 'aiming' | 'shooting' | 'simulating' | 'placing' | 'paused',
    options?: { userCanControl?: boolean; inKitchenOnly?: boolean },
  ) {
    const wasTour = this.phase === 'tour';
    this.phase = phase;
    if (options?.userCanControl !== undefined) {
      this.userCanControl = options.userCanControl;
    }
    if (options?.inKitchenOnly !== undefined) {
      this.inKitchenOnly = options.inKitchenOnly;
    }
    this.manualOrbitActive = false;
    if (phase === 'aiming' || phase === 'placing' || phase === 'tour') {
      this.camYawOffset = 0;
    }
    this.placementRing.visible = phase === 'placing' && this.userCanControl;
    this.controls.enabled = this.cameraPreset === 'free' && phase !== 'tour';

    // Snap camera immediately into behind-the-cue position when transitioning from Title tour into match
    if (wasTour && (phase === 'aiming' || phase === 'placing')) {
      const cue = this.balls.find((b) => b.id === 0);
      if (cue) {
        const dirX = Math.cos(this.aimAngle);
        const dirZ = Math.sin(this.aimAngle);
        this.camera.position.set(cue.x - dirX * 0.92, 0.4, cue.z - dirZ * 0.92);
        this.controls.target.set(cue.x + dirX * 0.65, 0.01, cue.z + dirZ * 0.65);
        this.camera.lookAt(this.controls.target);
      }
    }
    this.updateAimVisuals();
  }

  public setCameraPreset(preset: CameraPreset) {
    this.cameraPreset = preset;
    this.manualOrbitActive = false;
    this.camZoomOffset = 0;
    this.camYawOffset = 0;
    this.camPitchOffset = 0;
    this.controls.enabled = preset === 'free' && this.phase !== 'tour';
  }

  public rotateView(dYaw: number, dPitch = 0) {
    if (this.phase === 'tour') return;
    if (this.cameraPreset === 'free') {
      // Orbit around current target in free mode
      _vec3.copy(this.camera.position).sub(this.controls.target);
      const spherical = new THREE.Spherical().setFromVector3(_vec3);
      spherical.theta -= dYaw;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi - dPitch, 0.12, Math.PI * 0.46);
      _vec3.setFromSpherical(spherical);
      this.camera.position.copy(this.controls.target).add(_vec3);
      this.camera.lookAt(this.controls.target);
      return;
    }
    this.camYawOffset += dYaw;
    this.camPitchOffset = THREE.MathUtils.clamp(this.camPitchOffset + dPitch, -0.18, 0.62);
  }

  public resetViewOrbit() {
    this.camYawOffset = 0;
    this.camPitchOffset = 0;
    this.camZoomOffset = 0;
    this.gyroYawOffset = 0;
    this.gyroPitchOffset = 0;
    this.gyroBaseAlpha = null;
    this.gyroBaseBeta = null;
  }

  public setPullAmount(amount: number) {
    this.pullAmount = Math.max(0, Math.min(1, amount));
  }

  public setSpin(spin: SpinInput) {
    this.spin = { ...spin };
  }

  public setAimAngle(angle: number) {
    this.aimAngle = angle;
    this.updateAimVisuals();
  }

  public getAimAngle(): number {
    return this.aimAngle;
  }

  public setLegalTargetChecker(fn: (b: BallState) => boolean) {
    this.isLegalTargetFn = fn;
    this.updateAimVisuals();
  }

  public respotBalls(ids: number[], positions: Record<number, { x: number; z: number }>) {
    for (const id of ids) {
      const b = this.balls.find((item) => item.id === id);
      if (!b) continue;
      const pos = positions[id] ?? { x: 0, z: this.dims.length * 0.25 };
      b.pocketed = false;
      b.pocketIndex = -1;
      b.x = pos.x;
      b.y = 0;
      b.z = pos.z;
      b.vx = 0;
      b.vy = 0;
      b.vz = 0;
      b.wx = 0;
      b.wy = 0;
      b.wz = 0;
      const mesh = this.ballMeshes.get(id);
      if (mesh) mesh.visible = true;
      const sm = this.ballShadowMeshes.get(id);
      if (sm) sm.visible = true;
    }
    this.pocketDrop.reset(this.dims);
    this.updateAimVisuals();
  }

  public executeShot(shot: ShotInput) {
    if (this.isSimulating || this.strikeAnimActive) return;
    this.aimAngle = shot.angle;
    this.spin = { ...shot.spin };
    this.pendingShot = shot;
    this.strikeStartPull = Math.max(0.22, this.pullAmount, shot.power);
    this.strikeAnimActive = true;
    this.strikeAnimT = 0;
    this.phase = 'shooting';
    this.aimGroup.visible = false;
  }

  private commitPendingShot() {
    if (!this.pendingShot) return;
    const shot = this.pendingShot;
    this.pendingShot = null;
    const cue = this.balls.find((b) => b.id === 0);
    if (!cue) return;

    applyCueStrike(cue, shot, this.dims);
    audioEngine.playCueStrike(shot.power);
    this.spawnBurst(cue.x, 0.01, cue.z, Math.round(6 + shot.power * 10), 0.7 + shot.power * 0.7);
    if (shot.power > 0.7) {
      this.cameraShakeTrauma = Math.min(0.45, shot.power * 0.35);
    }

    this.turnTracker = {
      pocketedBallIds: [],
      firstHitBallId: null,
      railContactsAfterHit: 0,
      cuePocketed: false,
    };
    this.isSimulating = true;
    this.phase = 'simulating';
    this.pullAmount = 0;
    this.aimGroup.visible = false;
    this.cueGroup.visible = false;
  }

  private positionBeam(mesh: THREE.Mesh, x1: number, z1: number, x2: number, z2: number, y: number) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.005) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    mesh.position.set((x1 + x2) * 0.5, y, (z1 + z2) * 0.5);
    mesh.scale.set(1, 1, len);
    mesh.rotation.y = Math.atan2(dx, dz);
  }

  private updateAimVisuals() {
    const showAim =
      (this.phase === 'aiming' || this.phase === 'placing') &&
      this.userCanControl;
    const cue = this.balls.find((b) => b.id === 0);

    if (!cue || cue.pocketed) {
      this.cueGroup.visible = false;
      this.aimGroup.visible = false;
      return;
    }

    this.cueGroup.visible =
      this.phase === 'aiming' ||
      this.phase === 'placing' ||
      this.phase === 'shooting' ||
      this.phase === 'tour';
    this.aimGroup.visible = showAim;
    if (!showAim) return;

    const pred = predictShotTrajectory(this.balls, this.aimAngle, this.dims, this.isLegalTargetFn);
    const y = -this.dims.ballRadius + 0.0025; // crisp above felt bed

    // Adjust aim line length by preference
    const lengthScale =
      this.options.aimLineLength === 'short' ? 0.45 : this.options.aimLineLength === 'medium' ? 0.75 : 1.0;

    // 1. Cue ball to ghost contact
    const endX = cue.x + (pred.cueEndX - cue.x) * lengthScale;
    const endZ = cue.z + (pred.cueEndZ - cue.z) * lengthScale;
    this.positionBeam(this.aimBeam, cue.x, cue.z, endX, endZ, y);
    (this.aimBeam.material as THREE.MeshBasicMaterial).color.set(
      pred.isLegalTarget ? '#ffffff' : '#ef4444',
    );

    if (pred.hitType === 'ball' && pred.targetBallX !== null && pred.targetBallZ !== null) {
      this.ghostRing.visible = true;
      this.ghostRing.position.set(pred.cueEndX, y, pred.cueEndZ);
      (this.ghostRing.material as THREE.MeshBasicMaterial).color.set(
        pred.isLegalTarget ? '#ffffff' : '#ef4444',
      );

      const tLen = this.options.aimLineLength === 'short' ? 0.22 : this.options.aimLineLength === 'medium' ? 0.45 : 0.72;
      this.positionBeam(
        this.targetBeam,
        pred.targetBallX,
        pred.targetBallZ,
        pred.targetBallX + pred.targetDirX * tLen,
        pred.targetBallZ + pred.targetDirZ * tLen,
        y,
      );
      this.targetBeam.visible = pred.isLegalTarget;

      const dLen = this.options.aimLineLength === 'pro' ? 0.36 : 0.2;
      this.positionBeam(
        this.deflectBeam,
        pred.cueEndX,
        pred.cueEndZ,
        pred.cueEndX + pred.cueDeflectX * dLen,
        pred.cueEndZ + pred.cueDeflectZ * dLen,
        y,
      );
    } else {
      this.ghostRing.visible = false;
      this.targetBeam.visible = false;
      this.deflectBeam.visible = false;
    }

    if (this.phase === 'placing') {
      this.placementRing.position.set(cue.x, y, cue.z);
    }

    this.callbacks.onAimChange(this.aimAngle, pred);
  }

  private updateCuePosition() {
    // Never follow or render the cue stick while balls are in motion or game is paused
    if (this.phase === 'simulating' || this.phase === 'paused') {
      this.cueGroup.visible = false;
      return;
    }

    const cue = this.balls.find((b) => b.id === 0);
    if (!cue || cue.pocketed) {
      this.cueGroup.visible = false;
      return;
    }

    this.cueGroup.visible =
      this.phase === 'aiming' ||
      this.phase === 'placing' ||
      this.phase === 'shooting' ||
      this.phase === 'tour';

    const dirX = Math.cos(this.aimAngle);
    const dirZ = Math.sin(this.aimAngle);

    // Subtle ready-stance cue breathing when player is aiming (stopped when pulling back)
    const idleFloat =
      (this.phase === 'aiming' || this.phase === 'placing') && this.pullAmount < 0.02
        ? Math.sin(performance.now() * 0.004) * 0.004
        : 0;
    let offset = this.dims.ballRadius + 0.025 + this.pullAmount * 0.26 + idleFloat;
    if (this.strikeAnimActive) {
      const p = Math.min(1, this.strikeAnimT / 0.085);
      offset = this.dims.ballRadius + 0.025 + this.strikeStartPull * 0.26 * (1 - p) - p * 0.018;
    }

    // Slight spin tip visual offset
    const rightX = -dirZ;
    const rightZ = dirX;
    const tipLat = this.spin.x * this.dims.ballRadius * 0.55;
    const tipVert = this.spin.y * this.dims.ballRadius * 0.55;

    this.cueGroup.position.set(
      cue.x - dirX * offset + rightX * tipLat,
      cue.y + tipVert + 0.018,
      cue.z - dirZ * offset + rightZ * tipLat,
    );
    // Point -Z of cueGroup along aim direction (dirX, dirZ), elevated slightly at 5 deg
    this.cueGroup.rotation.order = 'YXZ';
    this.cueGroup.rotation.y = Math.atan2(-dirX, -dirZ);
    this.cueGroup.rotation.x = -0.075;
  }

  private bindInputEvents() {
    const dom = this.renderer.domElement;

    const getRayFeltPoint = (clientX: number, clientY: number): THREE.Vector3 | null => {
      const rect = dom.getBoundingClientRect();
      this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const hit = new THREE.Vector3();
      return this.raycaster.ray.intersectPlane(_feltPlane, hit);
    };

    let isDraggingCueBall = false;
    const activePointers = new Map<number, { x: number; y: number }>();
    let prevPinchDist: number | null = null;
    let prevTwoFingerMid: { x: number; y: number } | null = null;

    const requestMotionPermission = () => {
      if (this.gyroPermissionRequested) return;
      this.gyroPermissionRequested = true;
      const devOri = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (devOri && typeof devOri.requestPermission === 'function') {
        devOri.requestPermission().catch(() => {});
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      audioEngine.unlock();
      requestMotionPermission();
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2) {
        isDraggingCueBall = false;
        this.isDraggingAim = false;
        this.isDraggingOrbit = true;
        const pts = Array.from(activePointers.values());
        prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        prevTwoFingerMid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        return;
      }

      if (this.phase === 'tour') return;
      if (e.button === 2 || this.cameraPreset === 'free' || this.phase === 'simulating') {
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.isDraggingOrbit = true;
        this.manualOrbitActive = true;
        return;
      }

      if (!this.userCanControl || (this.phase !== 'aiming' && this.phase !== 'placing')) return;

      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      if (this.phase === 'placing') {
        const pt = getRayFeltPoint(e.clientX, e.clientY);
        const cue = this.balls.find((b) => b.id === 0);
        if (pt && cue && Math.hypot(pt.x - cue.x, pt.z - cue.z) < 0.14) {
          isDraggingCueBall = true;
          return;
        }
      }

      this.isDraggingAim = true;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // Two-finger pinch zoom & camera orbit rotation on mobile touchscreens
      if (activePointers.size >= 2 && this.cameraPreset !== 'free') {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        if (prevPinchDist !== null) {
          this.camZoomOffset = THREE.MathUtils.clamp(
            this.camZoomOffset + (prevPinchDist - dist) * 0.004,
            -0.35,
            0.95,
          );
        }
        if (prevTwoFingerMid !== null) {
          this.rotateView((mid.x - prevTwoFingerMid.x) * 0.007, (mid.y - prevTwoFingerMid.y) * 0.005);
        }
        prevPinchDist = dist;
        prevTwoFingerMid = mid;
        return;
      }

      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      if (this.isDraggingOrbit && this.cameraPreset !== 'free') {
        this.rotateView(dx * 0.0075 * this.options.cameraSensitivity, dy * 0.0045);
        return;
      }

      if (!this.userCanControl) return;

      if (isDraggingCueBall && this.phase === 'placing') {
        const pt = getRayFeltPoint(e.clientX, e.clientY);
        if (pt && isValidCueBallPlacement(pt.x, pt.z, this.balls, this.dims, this.inKitchenOnly)) {
          const cue = this.balls.find((b) => b.id === 0);
          if (cue) {
            cue.x = pt.x;
            cue.z = pt.z;
            this.callbacks.onCueBallPlaced(pt.x, pt.z);
            this.updateAimVisuals();
          }
        }
        return;
      }

      if (!this.isDraggingAim) return;

      if (this.phase === 'aiming' || this.phase === 'placing') {
        const sens = 0.0055 * this.options.cameraSensitivity;
        this.aimAngle += dx * sens;
        if (Math.abs(dy) > 0.5) {
          this.camPitchOffset = THREE.MathUtils.clamp(this.camPitchOffset + dy * 0.0025, -0.18, 0.58);
        }
        this.updateAimVisuals();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) {
        prevPinchDist = null;
        prevTwoFingerMid = null;
      }
      if (activePointers.size === 0) {
        isDraggingCueBall = false;
        this.isDraggingAim = false;
        this.isDraggingOrbit = false;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (this.phase === 'tour' || this.cameraPreset === 'free') return;
      this.camZoomOffset = THREE.MathUtils.clamp(
        this.camZoomOffset + e.deltaY * 0.001,
        -0.35,
        0.95,
      );
    };

    const onOrientation = () => {
      // Recalibrate gyro neutral point on physical phone screen orientation flip & refit viewport immediately
      this.gyroBaseAlpha = null;
      this.gyroBaseBeta = null;
      this.gyroYawOffset = 0;
      this.gyroPitchOffset = 0;
      this.handleResize();
      window.setTimeout(() => this.handleResize(), 80);
      window.setTimeout(() => this.handleResize(), 250);
    };

    const onDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (this.phase === 'tour' || this.cameraPreset === 'free') return;
      if (e.alpha === null && e.beta === null) return;
      const alpha = e.alpha ?? 0;
      const beta = e.beta ?? 0;
      if (this.gyroBaseAlpha === null || this.gyroBaseBeta === null) {
        this.gyroBaseAlpha = alpha;
        this.gyroBaseBeta = beta;
        return;
      }
      // Shortest signed heading delta around 360deg compass wrap
      let dAlpha = alpha - this.gyroBaseAlpha;
      while (dAlpha > 180) dAlpha -= 360;
      while (dAlpha < -180) dAlpha += 360;
      const dBeta = THREE.MathUtils.clamp(beta - this.gyroBaseBeta, -45, 45);

      const sens = Math.max(0.4, Math.min(1.8, this.options.cameraSensitivity));
      this.gyroYawOffset = THREE.MathUtils.clamp((-dAlpha * Math.PI) / 180 * sens, -1.15, 1.15);
      this.gyroPitchOffset = THREE.MathUtils.clamp((dBeta * Math.PI) / 180 * 0.55 * sens, -0.22, 0.42);
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('resize', onOrientation);
    window.addEventListener('orientationchange', onOrientation);
    window.screen?.orientation?.addEventListener?.('change', onOrientation);
    window.addEventListener('deviceorientation', onDeviceOrientation);
    dom.addEventListener('wheel', onWheel, { passive: true });
    dom.addEventListener('contextmenu', onContextMenu);

    this.cleanupEvents = () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('resize', onOrientation);
      window.removeEventListener('orientationchange', onOrientation);
      window.screen?.orientation?.removeEventListener?.('change', onOrientation);
      window.removeEventListener('deviceorientation', onDeviceOrientation);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('contextmenu', onContextMenu);
    };
  }

  private cleanupEvents: () => void = () => {};

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    const aspect = width / height;
    this.camera.aspect = aspect;
    // Widen vertical FOV automatically on portrait screens so full table width stays visible
    this.camera.fov = aspect < 0.9 ? Math.min(64, 45 + (0.9 - aspect) * 34) : 45;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private updateCamera(dt: number) {
    if (this.phase === 'tour') {
      this.tourTime += dt * 0.22;
      const portraitExtra = this.camera.aspect < 0.9 ? (0.9 - this.camera.aspect) * 1.15 : 0;
      const radius = 2.35 + portraitExtra;
      this.camera.position.set(
        Math.sin(this.tourTime) * radius,
        1.15 + portraitExtra * 0.35 + Math.sin(this.tourTime * 0.7) * 0.14,
        Math.cos(this.tourTime) * radius * 1.15,
      );
      this.camera.lookAt(0, 0.02, -0.1);
      return;
    }

    if (this.cameraPreset === 'free') {
      this.lampFixtureGroup.visible = this.camera.position.y < 1.65;
      this.controls.update();
      return;
    }

    const cue = this.balls.find((b) => b.id === 0);
    const portraitDist = this.camera.aspect < 0.9 ? (0.9 - this.camera.aspect) * 1.15 : 0;

    if (this.cameraPreset === 'overhead') {
      const yawX = Math.sin(this.camYawOffset + this.gyroYawOffset) * 0.35;
      const yawZ = Math.cos(this.camYawOffset + this.gyroYawOffset) * 0.06;
      this.desiredCamPos.set(yawX, 2.75 + portraitDist * 0.85 + this.camZoomOffset, yawZ);
      this.desiredCamTarget.set(0, 0, 0);
    } else if (this.phase === 'simulating' || !cue || cue.pocketed) {
      // Wide cinematic spectator angle during ball motion (respects user + gyro yaw/pitch orbit)
      const specYaw = 0.64 + this.camYawOffset + this.gyroYawOffset;
      const specR = 2.35 + portraitDist * 0.75 + this.camZoomOffset * 0.5;
      const specH = THREE.MathUtils.clamp(
        1.45 + (this.camPitchOffset + this.gyroPitchOffset) * 0.9 + this.camZoomOffset * 0.4,
        0.65,
        2.5,
      );
      this.desiredCamPos.set(Math.sin(specYaw) * specR, specH, Math.cos(specYaw) * specR);
      this.desiredCamTarget.set(0, 0, -0.1);
    } else {
      // Classic 3D pool player behind-the-cue perspective with interactive orbit + gyro yaw/pitch tilt
      const viewAngle = this.aimAngle + this.camYawOffset + this.gyroYawOffset;
      const dirX = Math.cos(viewAngle);
      const dirZ = Math.sin(viewAngle);
      const aimDirX = Math.cos(this.aimAngle);
      const aimDirZ = Math.sin(this.aimAngle);

      const baseDist = 0.95 + portraitDist * 0.72 + this.camZoomOffset;
      const elevAngle = THREE.MathUtils.clamp(
        0.41 + this.camPitchOffset + this.gyroPitchOffset + Math.max(0, this.camZoomOffset * 0.25),
        0.18,
        1.15,
      );
      const horizDist = Math.cos(elevAngle) * baseDist;
      const height = Math.sin(elevAngle) * baseDist + 0.04;

      this.desiredCamPos.set(
        cue.x - dirX * horizDist,
        height,
        cue.z - dirZ * horizDist,
      );
      this.desiredCamTarget.set(
        cue.x + aimDirX * 0.55,
        0.01,
        cue.z + aimDirZ * 0.55,
      );
    }

    this.lampFixtureGroup.visible = this.camera.position.y < 1.65;

    const lambda = this.isSoftwareGl ? 18 : 6.5;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.desiredCamPos.x, lambda, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.desiredCamPos.y, lambda, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.desiredCamPos.z, lambda, dt);

    _vec3.copy(this.controls.target);
    _vec3.x = THREE.MathUtils.damp(_vec3.x, this.desiredCamTarget.x, lambda, dt);
    _vec3.y = THREE.MathUtils.damp(_vec3.y, this.desiredCamTarget.y, lambda, dt);
    _vec3.z = THREE.MathUtils.damp(_vec3.z, this.desiredCamTarget.z, lambda, dt);
    this.controls.target.copy(_vec3);

    if (this.cameraShakeTrauma > 0.001) {
      const shake = this.cameraShakeTrauma * this.cameraShakeTrauma * 0.025;
      _vec3b.copy(this.camera.position);
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
      this.cameraShakeTrauma = Math.max(0, this.cameraShakeTrauma - dt * 2.4);
    }

    this.camera.lookAt(this.controls.target);
  }

  private updateParticles(dt: number) {
    let anyChanged = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -10, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= 2.4 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const fade = 1 - p.life / p.maxLife;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.scale.setScalar(p.scale * fade);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.strikeAnimActive) {
      this.strikeAnimT += Math.min(Math.max(rawDt, 0.001), 0.08);
      if (this.strikeAnimT >= 0.045) {
        this.strikeAnimActive = false;
        this.commitPendingShot();
      }
    }

    if (this.isSimulating && this.phase !== 'paused') {
      const events = stepBilliardPhysics(
        this.balls,
        this.dims,
        dt,
        this.turnTracker ?? undefined,
        this.pocketDrop,
      );

      for (const hit of events.ballCollisions) {
        audioEngine.playBallHit(hit.speed);
      }
      for (const ch of events.cushionHits) {
        audioEngine.playCushionHit(ch.speed);
      }
      for (const pkt of events.pocketed) {
        audioEngine.playPocketDrop();
        this.spawnBurst(pkt.x, 0.015, pkt.z, 16, 1.15);
        this.spawnPocketRipple(pkt.x, pkt.z, pkt.ballId !== 0);
        if (pkt.ballId !== 0) {
          this.crowd.triggerReaction('applaud', 2.8);
          audioEngine.playApplause('pot');
        } else {
          this.crowd.triggerReaction('gasp', 1.6);
        }
        this.callbacks.onBallPocketedLive(pkt.ballId);
      }

      if (events.allStopped) {
        this.isSimulating = false;
        const finishedTracker = this.turnTracker ?? {
          pocketedBallIds: [],
          firstHitBallId: null,
          railContactsAfterHit: 0,
          cuePocketed: false,
        };
        this.turnTracker = null;
        this.callbacks.onShotComplete(finishedTracker, this.balls.map((b) => ({ ...b })));
      }
    }

    if (this.rackDropT > 0) {
      this.rackDropT = Math.max(0, this.rackDropT - dt);
    }

    // Sync Three.js ball meshes & contact shadows (with smooth drop-into-pocket fade & rack settle)
    for (let idx = 0; idx < this.balls.length; idx++) {
      const b = this.balls[idx];
      const mesh = this.ballMeshes.get(b.id);
      const sm = this.ballShadowMeshes.get(b.id);
      if (!mesh) continue;

      if (b.pocketed && b.y < -0.118) {
        mesh.visible = false;
        if (sm) sm.visible = false;
      } else {
        mesh.visible = true;
        let renderY = b.y;
        let renderScale = 1;
        if (b.pocketed) {
          // Smooth shrink once deep inside leather pocket well
          const sinkRatio = Math.max(0, Math.min(1, (-b.y - 0.045) / 0.073));
          renderScale = 1 - sinkRatio * 0.65;
        } else if (this.rackDropT > 0) {
          const wave = Math.max(0, this.rackDropT - idx * 0.008);
          renderY += Math.sin((wave / 0.34) * Math.PI) * 0.045;
        }
        mesh.position.set(b.x, renderY, b.z);
        mesh.scale.setScalar(renderScale);
        _quat.set(b.qx, b.qy, b.qz, b.qw);
        mesh.quaternion.copy(_quat);
        if (sm) {
          sm.visible = !b.pocketed;
          sm.position.set(b.x, -this.dims.ballRadius + 0.0015, b.z);
        }
      }
    }

    // Update pocket ring ripples
    for (const r of this.pocketRipples) {
      if (!r.mesh.visible) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.mesh.visible = false;
        continue;
      }
      const p = r.life / r.maxLife;
      r.mesh.scale.setScalar(1 + p * 2.4);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.9;
    }

    // Animate spectators watching cue ball & clapping on pots/wins
    const cueBall = this.balls.find((b) => b.id === 0);
    if (cueBall && !cueBall.pocketed) {
      this.crowd.setFocusPoint(cueBall.x, cueBall.z);
    }
    this.crowd.update(dt, now * 0.001);

    // Subtle pendant lamp sway
    this.lampFixtureGroup.rotation.z = Math.sin(now * 0.0011) * 0.014;

    // Animate placement & ghost target rings smoothly in 3D space
    const pulseT = now * 0.005;
    if (this.placementRing.visible) {
      const s = 1 + Math.sin(pulseT) * 0.1;
      this.placementRing.scale.set(s, s, 1);
      (this.placementRing.material as THREE.MeshBasicMaterial).opacity = 0.65 + Math.sin(pulseT) * 0.25;
    }
    if (this.ghostRing.visible) {
      const gs = 1 + Math.sin(pulseT * 1.3) * 0.06;
      this.ghostRing.scale.set(gs, gs, 1);
    }

    this.updateCuePosition();
    this.updateParticles(dt);
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.cleanupEvents();
    this.controls.dispose();

    this.ballGeo.dispose();
    this.shadowGeo.dispose();
    this.shadowMat.dispose();
    this.contactShadowTex.dispose();

    for (const mesh of this.ballMeshes.values()) {
      const mat = mesh.material as THREE.MeshPhysicalMaterial;
      mat.map?.dispose();
      mat.dispose();
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
