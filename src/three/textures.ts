import * as THREE from 'three';
import { BallState, GameMode } from '../game/types';

export function createFeltTextures(
  baseColorHex: string,
  mode: GameMode,
  maxAnisotropy: number,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const width = 512;
  const height = 1024;

  // Albedo canvas
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColorHex;
  ctx.fillRect(0, 0, width, height);

  // Subtle overhead lamp vignette gradient on the cloth
  const rad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    width * 0.1,
    width * 0.5,
    height * 0.5,
    height * 0.65,
  );
  rad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  rad.addColorStop(0.65, 'rgba(0, 0, 0, 0.02)');
  rad.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, width, height);

  // Fine worsted cloth fiber weave
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < height; y += 4) {
    ctx.fillRect(0, y, width, 1);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.03)';
  for (let x = 0; x < width; x += 4) {
    ctx.fillRect(x, 0, 1, height);
  }

  // Table chalk markings (head string / baulk line, foot spot, snooker D)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.lineWidth = 2;
  const baulkY = height * 0.75; // +Z head/baulk end
  ctx.beginPath();
  ctx.moveTo(0, baulkY);
  ctx.lineTo(width, baulkY);
  ctx.stroke();

  if (mode === 'snooker') {
    // Snooker "D" arc facing +Z baulk cushion
    const dRadius = width * 0.16;
    ctx.beginPath();
    ctx.arc(width * 0.5, baulkY, dRadius, 0, Math.PI, false);
    ctx.stroke();
  }

  // Foot spot & center spot
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.arc(width * 0.5, height * 0.25, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(width * 0.5, height * 0.5, 3, 0, Math.PI * 2);
  ctx.fill();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  // Bump map for cloth micro-weave
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;
  const imgData = bCtx.createImageData(256, 256);
  for (let i = 0; i < imgData.data.length; i += 4) {
    const n = 120 + ((Math.sin(i * 0.7) * 43758.5453) % 1) * 28;
    imgData.data[i] = n;
    imgData.data[i + 1] = n;
    imgData.data[i + 2] = n;
    imgData.data[i + 3] = 255;
  }
  bCtx.putImageData(imgData, 0, 0);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(10, 20);

  return { map, bumpMap };
}

export function createWoodTextures(
  baseColorHex: string,
  maxAnisotropy: number,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColorHex;
  ctx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Procedural cathedral wood grain lines
  for (let y = 0; y < size; y += 2) {
    const wave = Math.sin(y * 0.045) * 14 + Math.cos(y * 0.12) * 5;
    const alpha = 0.04 + 0.06 * Math.abs(Math.sin(y * 0.09 + wave * 0.1));
    ctx.strokeStyle = y % 4 === 0 ? `rgba(0,0,0,${alpha})` : `rgba(255,215,170,${alpha * 0.45})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size * 0.33, y + wave, size * 0.66, y - wave, size, y);
    ctx.stroke();

    bCtx.strokeStyle = y % 4 === 0 ? 'rgba(105,105,105,0.4)' : 'rgba(150,150,150,0.4)';
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.bezierCurveTo(size * 0.33, y + wave, size * 0.66, y - wave, size, y);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

export function createBallTexture(
  ball: BallState,
  ballSetId: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const ivory = '#f5f1e6';

  if (ball.kind === 'cue') {
    // Pro-cup cue ball with 6 subtle red rotation dots so spin is clearly visible!
    ctx.fillStyle = ivory;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c81e1e';
    const spots = [
      [w * 0.25, h * 0.5],
      [w * 0.75, h * 0.5],
      [w * 0.5, h * 0.25],
      [w * 0.5, h * 0.75],
      [0, h * 0.5],
      [w, h * 0.5],
    ];
    for (const [sx, sy] of spots) {
      ctx.beginPath();
      ctx.arc(sx, sy, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (ball.kind === 'snooker_red' || ball.kind === 'snooker_color') {
    ctx.fillStyle = ball.color;
    ctx.fillRect(0, 0, w, h);
    if (ballSetId === 'balls_pearl') {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, 'rgba(255,255,255,0.16)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.18)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
  } else if (ball.kind === 'stripe') {
    ctx.fillStyle = ivory;
    ctx.fillRect(0, 0, w, h);
    // Central colored band
    const bandTop = h * 0.24;
    const bandHeight = h * 0.52;
    ctx.fillStyle = ball.color;
    ctx.fillRect(0, bandTop, w, bandHeight);

    // Subtle edge trim on stripe
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(0, bandTop, w, 2);
    ctx.fillRect(0, bandTop + bandHeight - 2, w, 2);
  } else {
    // Solid or 8-ball or 9-ball (note: 9-ball is striped in pool!)
    if (ball.number === 9) {
      ctx.fillStyle = ivory;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = ball.color;
      ctx.fillRect(0, h * 0.24, w, h * 0.52);
    } else {
      ctx.fillStyle = ball.color;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // Number medallions on front and back (u = 0.25 and u = 0.75) for numbered pool balls
  if (ball.kind !== 'cue' && ball.kind !== 'snooker_red' && ball.kind !== 'snooker_color') {
    const centers = [w * 0.25, w * 0.75];
    for (const cx of centers) {
      const cy = h * 0.5;
      if (ballSetId === 'balls_pearl') {
        ctx.fillStyle = '#d4af37';
        ctx.beginPath();
        ctx.arc(cx, cy, 38, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = ivory;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#111827';
      ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(ball.number), cx, cy + 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}
