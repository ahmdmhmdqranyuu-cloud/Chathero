import * as THREE from 'three';

export function createPitchTexture(maxAniso: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 1536;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base mowed grass alternating stripes
  const stripes = 14;
  const stripeH = height / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1e7e34' : '#258f3d';
    ctx.fillRect(0, i * stripeH, width, stripeH + 1);
  }

  // Subtle turf grain noise
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.03)';
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    ctx.fillRect(x, y, 2, 2);
  }

  // Pitch dimensions mapped inside texture (44m x 68m)
  // Let's map world X [-22..22] -> [60..width-60], Z [-34..34] -> [70..height-70]
  const padX = 64;
  const padZ = 80;
  const fieldW = width - padX * 2;
  const fieldH = height - padZ * 2;

  const toPxX = (wx: number) => padX + ((wx + 22) / 44) * fieldW;
  const toPxY = (wz: number) => padZ + ((wz + 34) / 68) * fieldH;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 5;

  // Outer touchlines & goal lines
  ctx.strokeRect(padX, padZ, fieldW, fieldH);

  // Halfway line (Z = 0)
  ctx.beginPath();
  ctx.moveTo(padX, toPxY(0));
  ctx.lineTo(padX + fieldW, toPxY(0));
  ctx.stroke();

  // Center circle (radius ~7m)
  const centerRadius = (7 / 44) * fieldW;
  ctx.beginPath();
  ctx.arc(toPxX(0), toPxY(0), centerRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Center spot
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(toPxX(0), toPxY(0), 7, 0, Math.PI * 2);
  ctx.fill();

  // Attacking Penalty Box (top: Z -34 to -17.5, X -11 to 11)
  const drawBox = (zStart: number, zEnd: number, xHalf: number) => {
    const x0 = toPxX(-xHalf);
    const x1 = toPxX(xHalf);
    const y0 = toPxY(zStart);
    const y1 = toPxY(zEnd);
    ctx.strokeRect(x0, Math.min(y0, y1), x1 - x0, Math.abs(y1 - y0));
  };

  // Attacking penalty box & 6-yard box
  drawBox(-34, -17.5, 11.0);
  drawBox(-34, -28.5, 5.8);

  // Defending penalty box & 6-yard box
  drawBox(17.5, 34, 11.0);
  drawBox(28.5, 34, 5.8);

  // Penalty spots
  ctx.beginPath();
  ctx.arc(toPxX(0), toPxY(-23.0), 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(toPxX(0), toPxY(23.0), 6, 0, Math.PI * 2);
  ctx.fill();

  // Penalty arcs
  const penArcR = (7 / 44) * fieldW;
  ctx.beginPath();
  ctx.arc(toPxX(0), toPxY(-23.0), penArcR, 0.22 * Math.PI, 0.78 * Math.PI);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(toPxX(0), toPxY(23.0), penArcR, 1.22 * Math.PI, 1.78 * Math.PI);
  ctx.stroke();

  // Corner arcs
  const cR = 18;
  const corners: [number, number, number, number][] = [
    [padX, padZ, 0, Math.PI * 0.5],
    [padX + fieldW, padZ, Math.PI * 0.5, Math.PI],
    [padX + fieldW, padZ + fieldH, Math.PI, Math.PI * 1.5],
    [padX, padZ + fieldH, Math.PI * 1.5, Math.PI * 2],
  ];
  corners.forEach(([cx, cy, a0, a1]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, cR, a0, a1);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createBallTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, size, size);

  // Subtle leather panel seam lines
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  for (let y = 0; y < size; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Classic dark pentagon-style patches across UV space
  const drawPatch = (cx: number, cy: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  };

  const cols = 4;
  const rows = 3;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cx = ((col + (row % 2) * 0.5) / cols) * size;
      const cy = ((row + 0.5) / rows) * size;
      drawPatch(cx, cy, 34, '#0f172a');
      drawPatch(cx, cy, 18, '#1e293b');
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createNetTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.78)';
  ctx.lineWidth = 3.5;

  const step = 32;
  for (let x = -size; x <= size * 2; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - size, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createJerseyTexture(
  primary: string,
  secondary: string,
  squadNumber: number,
  maxAniso: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, size, size);

  // Athletic vertical stripe / sash accent
  ctx.fillStyle = secondary;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(size * 0.15, 0, size * 0.12, size);
  ctx.fillRect(size * 0.73, 0, size * 0.12, size);
  ctx.globalAlpha = 1;

  // Collar band
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, size, 18);

  // Squad number on back & subtle crest on front
  ctx.fillStyle = secondary;
  ctx.font = 'bold 92px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(squadNumber), size * 0.5, size * 0.54);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createAdBoardTexture(
  label: string,
  bgColor: string,
  textColor: string,
  maxAniso: number
): THREE.CanvasTexture {
  const width = 512;
  const height = 96;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = textColor;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, width - 12, height - 12);
  ctx.globalAlpha = 1;

  ctx.fillStyle = textColor;
  ctx.font = 'bold 38px "Cairo", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, width / 2, height / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    4,
    size / 2,
    size / 2,
    size / 2
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
