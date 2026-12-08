import kidChromakeyUrl from '../assets/images/kid_runner_chromakey_1796741786821.jpg';
import kidRunningFrontUrl from '../assets/images/kid_running_front_1796744437696.jpg';
import kidRunningFrontAltUrl from '../assets/images/kid_running_front_alt_1796744668418.jpg';
import kidRunningBackUrl from '../assets/images/kid_running_back_1796744441643.jpg';
import kidRunningBackPassUrl from '../assets/images/kid_running_back_pass_1796744670298.jpg';
import kidJumpBackUrl from '../assets/images/kid_jump_back_1796744670434.jpg';
import kidSlideBackUrl from '../assets/images/kid_slide_back_1796744671241.jpg';

export interface CutoutImage {
  canvas: HTMLCanvasElement;
  aspect: number;
  dataUrl: string;
}

export interface ProcessedCutout {
  fullCanvas: HTMLCanvasElement;
  fullDataUrl: string;
  portraitDataUrl: string;
  fullAspect: number;
  frontRunA: CutoutImage;
  frontRunB: CutoutImage;
  backRunStride: CutoutImage;
  backRunPass: CutoutImage;
  backJump: CutoutImage;
  backSlide: CutoutImage;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

async function chromaKeyAndCrop(src: string): Promise<CutoutImage> {
  const img = await loadImage(src);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = w;
  rawCanvas.height = h;
  const rawCtx = rawCanvas.getContext('2d', { willReadFrequently: true })!;
  rawCtx.drawImage(img, 0, 0, w, h);

  const imageData = rawCtx.getImageData(0, 0, w, h);
  const data = imageData.data;

  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const maxRB = Math.max(r, b);
      const greenExcess = g - maxRB;

      if (g > 70 && greenExcess > 24 && g > r * 1.15 && g > b * 1.15) {
        const matte = 1 - smoothstep(24, 78, greenExcess);
        const alpha = Math.round(matte * 255);
        data[idx + 3] = alpha;

        if (alpha > 0 && g > maxRB) {
          data[idx + 1] = Math.min(g, maxRB + 2);
        }
      } else if (greenExcess > 8 && g > maxRB) {
        data[idx + 1] = Math.round(maxRB + (greenExcess - 8) * 0.25);
      }

      if (data[idx + 3] > 28) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  rawCtx.putImageData(imageData, 0, 0);

  const pad = 2;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(w - 1, maxX + pad);
  maxY = Math.min(h - 1, maxY + pad);

  const cw = Math.max(16, maxX - minX + 1);
  const ch = Math.max(16, maxY - minY + 1);

  const cropped = document.createElement('canvas');
  cropped.width = cw;
  cropped.height = ch;
  const ctx = cropped.getContext('2d')!;
  ctx.drawImage(rawCanvas, minX, minY, cw, ch, 0, 0, cw, ch);

  return {
    canvas: cropped,
    aspect: cw / ch,
    dataUrl: cropped.toDataURL('image/png'),
  };
}

export async function processRunnerCutout(): Promise<ProcessedCutout> {
  const [standing, frontRunA, frontRunB, backRunStride, backRunPass, backJump, backSlide] =
    await Promise.all([
      chromaKeyAndCrop(kidChromakeyUrl),
      chromaKeyAndCrop(kidRunningFrontUrl),
      chromaKeyAndCrop(kidRunningFrontAltUrl),
      chromaKeyAndCrop(kidRunningBackUrl),
      chromaKeyAndCrop(kidRunningBackPassUrl),
      chromaKeyAndCrop(kidJumpBackUrl),
      chromaKeyAndCrop(kidSlideBackUrl),
    ]);

  const cw = standing.canvas.width;
  const ch = standing.canvas.height;
  const portraitCanvas = document.createElement('canvas');
  const pSize = 180;
  portraitCanvas.width = pSize;
  portraitCanvas.height = pSize;
  const pCtx = portraitCanvas.getContext('2d')!;
  const pSrcH = Math.round(ch * 0.36);
  const pSrcW = Math.min(cw, pSrcH);
  const pSrcX = Math.max(0, Math.round((cw - pSrcW) * 0.5));
  pCtx.drawImage(standing.canvas, pSrcX, 0, pSrcW, pSrcH, 0, 0, pSize, pSize);

  return {
    fullCanvas: standing.canvas,
    fullDataUrl: standing.dataUrl,
    portraitDataUrl: portraitCanvas.toDataURL('image/png'),
    fullAspect: standing.aspect,
    frontRunA,
    frontRunB,
    backRunStride,
    backRunPass,
    backJump,
    backSlide,
  };
}
