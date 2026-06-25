import {
  BOOK_COUNT,
  DEFAULT_TABLE_CROP_RECT,
  QUANTITY_COLUMN,
  QUANTITY_DIGIT_CROP,
  TABLE_COLUMN_RATIOS,
  TABLE_ROW_BOUNDARY_RATIOS,
  clamp,
  percentRectToPixelRect,
} from './layout';
import type { PercentRect } from '@/types';

export type CellForOcr = {
  canvas: HTMLCanvasElement;
  dataUrl: string;
  inkRatio: number;
  hasInk: boolean;
};

type GridDetection = {
  xLines: number[];
  yLines: number[];
};

type PixelRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const MAX_IMAGE_SIDE = 2600;
const MIN_INK_RATIO = 0.0025;
const TEMPLATE_COLUMN_LINES = [
  TABLE_COLUMN_RATIOS.left,
  TABLE_COLUMN_RATIOS.noRight,
  TABLE_COLUMN_RATIOS.titleRight,
  TABLE_COLUMN_RATIOS.priceRight,
  TABLE_COLUMN_RATIOS.right,
];

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export async function imageSourceToCanvas(source: Blob | string): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.decoding = 'async';
  const objectUrl = typeof source === 'string' ? '' : URL.createObjectURL(source);
  image.src = typeof source === 'string' ? source : objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('画像の読み込みに失敗しました。'));
    });

    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.round(image.naturalWidth * scale);
    const height = Math.round(image.naturalHeight * scale);
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvasを初期化できませんでした。');
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(image, 0, 0, width, height);
    return canvas;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function cropCanvasByPercent(sourceCanvas: HTMLCanvasElement, cropRect: PercentRect): HTMLCanvasElement {
  const rect = percentRectToPixelRect(cropRect, sourceCanvas.width, sourceCanvas.height);
  return cropCanvasByPixelRect(sourceCanvas, rect);
}

export function cropCanvasByPixelRect(sourceCanvas: HTMLCanvasElement, rect: PixelRect): HTMLCanvasElement {
  const safeRect = {
    x: clamp(Math.round(rect.x), 0, sourceCanvas.width - 1),
    y: clamp(Math.round(rect.y), 0, sourceCanvas.height - 1),
    width: clamp(Math.round(rect.width), 1, sourceCanvas.width),
    height: clamp(Math.round(rect.height), 1, sourceCanvas.height),
  };
  safeRect.width = Math.min(safeRect.width, sourceCanvas.width - safeRect.x);
  safeRect.height = Math.min(safeRect.height, sourceCanvas.height - safeRect.y);

  const cropped = createCanvas(safeRect.width, safeRect.height);
  const ctx = cropped.getContext('2d');
  if (!ctx) return cropped;
  ctx.drawImage(sourceCanvas, safeRect.x, safeRect.y, safeRect.width, safeRect.height, 0, 0, safeRect.width, safeRect.height);
  return cropped;
}

export async function cropImageSourceByPercent(source: Blob | string, cropRect: PercentRect = DEFAULT_TABLE_CROP_RECT): Promise<string> {
  const sourceCanvas = await imageSourceToCanvas(source);
  const tableCanvas = cropCanvasByPercent(sourceCanvas, cropRect);
  return tableCanvas.toDataURL('image/jpeg', 0.94);
}

export function cropTableQuantityCells(tableCanvas: HTMLCanvasElement): CellForOcr[] {
  const trimmedTable = trimToDetectedTable(tableCanvas);
  const grid = detectTableGrid(trimmedTable);
  const width = trimmedTable.width;
  const height = trimmedTable.height;

  const quantityLeft = resolveLine(grid.xLines, TABLE_COLUMN_RATIOS.priceRight, width, 0.05) ?? Math.round(QUANTITY_COLUMN.left * width);
  const quantityRight = resolveLine(grid.xLines, TABLE_COLUMN_RATIOS.right, width, 0.04) ?? Math.round(QUANTITY_COLUMN.right * width);
  const quantityWidth = Math.max(12, quantityRight - quantityLeft);

  return Array.from({ length: BOOK_COUNT }, (_, index) => {
    const templateTop = TABLE_ROW_BOUNDARY_RATIOS[index];
    const templateBottom = TABLE_ROW_BOUNDARY_RATIOS[index + 1];
    const rowTop = resolveLine(grid.yLines, templateTop, height, 0.025) ?? Math.round(templateTop * height);
    const rowBottom = resolveLine(grid.yLines, templateBottom, height, 0.025) ?? Math.round(templateBottom * height);
    const rowHeight = Math.max(8, rowBottom - rowTop);

    const x = quantityLeft + quantityWidth * QUANTITY_DIGIT_CROP.leftPadding;
    const y = rowTop + rowHeight * QUANTITY_DIGIT_CROP.topPadding;
    const cellWidth = quantityWidth * (1 - QUANTITY_DIGIT_CROP.leftPadding - QUANTITY_DIGIT_CROP.rightPrintedUnitTrim);
    const cellHeight = rowHeight * (1 - QUANTITY_DIGIT_CROP.topPadding - QUANTITY_DIGIT_CROP.bottomPadding);

    const cell = cropCanvasByPixelRect(trimmedTable, { x, y, width: cellWidth, height: cellHeight });
    return preprocessCell(cell);
  });
}

export function preprocessCell(sourceCanvas: HTMLCanvasElement): CellForOcr {
  const scale = 5;
  const enlarged = createCanvas(sourceCanvas.width * scale, sourceCanvas.height * scale);
  const enlargedCtx = enlarged.getContext('2d', { willReadFrequently: true });
  if (!enlargedCtx) {
    const dataUrl = sourceCanvas.toDataURL('image/png');
    return { canvas: sourceCanvas, dataUrl, inkRatio: 0, hasInk: false };
  }

  enlargedCtx.fillStyle = '#fff';
  enlargedCtx.fillRect(0, 0, enlarged.width, enlarged.height);
  enlargedCtx.imageSmoothingEnabled = false;
  enlargedCtx.drawImage(sourceCanvas, 0, 0, enlarged.width, enlarged.height);

  binarize(enlarged, enlargedCtx);
  removeBorderNoise(enlarged, enlargedCtx);
  const bounds = findInkBounds(enlarged, enlargedCtx);
  const inkRatio = bounds.count / (enlarged.width * enlarged.height);
  const hasInk = inkRatio >= MIN_INK_RATIO && bounds.width > 4 && bounds.height > 4;

  if (!hasInk) {
    const blank = createCanvas(180, 120);
    const blankCtx = blank.getContext('2d');
    if (blankCtx) {
      blankCtx.fillStyle = '#fff';
      blankCtx.fillRect(0, 0, blank.width, blank.height);
    }
    return { canvas: blank, dataUrl: blank.toDataURL('image/png'), inkRatio, hasInk: false };
  }

  const padded = padAndCenterInk(enlarged, bounds);
  return { canvas: padded, dataUrl: padded.toDataURL('image/png'), inkRatio, hasInk };
}

export function canvasToDataUrl(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/png');
}

function trimToDetectedTable(sourceCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const grid = detectTableGrid(sourceCanvas);
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;

  const left = resolveLine(grid.xLines, 0, width, 0.08);
  const right = resolveLine(grid.xLines, 1, width, 0.08);
  const top = resolveLine(grid.yLines, 0, height, 0.08);
  const bottom = resolveLine(grid.yLines, 1, height, 0.08);

  if (left == null || right == null || top == null || bottom == null) return sourceCanvas;
  if (right - left < width * 0.65 || bottom - top < height * 0.65) return sourceCanvas;

  return cropCanvasByPixelRect(sourceCanvas, {
    x: Math.max(0, left - 2),
    y: Math.max(0, top - 2),
    width: Math.min(width - left, right - left + 4),
    height: Math.min(height - top, bottom - top + 4),
  });
}

function detectTableGrid(canvas: HTMLCanvasElement): GridDetection {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { xLines: [], yLines: [] };

  const { width, height } = canvas;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const rowCounts = new Array<number>(height).fill(0);
  const colCounts = new Array<number>(width).fill(0);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      if (gray < 92) {
        rowCounts[y] += 1;
        colCounts[x] += 1;
      }
    }
  }

  const yLines = groupLineCenters(rowCounts, Math.max(8, width * 0.32));
  const xLines = groupLineCenters(colCounts, Math.max(8, height * 0.24));
  return { xLines, yLines };
}

function groupLineCenters(counts: number[], threshold: number): number[] {
  const centers: number[] = [];
  let start = -1;
  let weightedSum = 0;
  let totalWeight = 0;

  for (let i = 0; i < counts.length; i += 1) {
    if (counts[i] >= threshold) {
      if (start === -1) start = i;
      weightedSum += i * counts[i];
      totalWeight += counts[i];
    } else if (start !== -1) {
      centers.push(totalWeight > 0 ? weightedSum / totalWeight : (start + i - 1) / 2);
      start = -1;
      weightedSum = 0;
      totalWeight = 0;
    }
  }

  if (start !== -1) centers.push(totalWeight > 0 ? weightedSum / totalWeight : (start + counts.length - 1) / 2);
  return centers;
}

function resolveLine(lines: number[], templateRatio: number, imageSize: number, toleranceRatio: number): number | null {
  if (lines.length === 0) return null;
  const target = templateRatio * imageSize;
  const tolerance = Math.max(4, toleranceRatio * imageSize);
  let best: number | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const line of lines) {
    const distance = Math.abs(line - target);
    if (distance < bestDistance) {
      best = line;
      bestDistance = distance;
    }
  }

  return best != null && bestDistance <= tolerance ? Math.round(best) : null;
}

function binarize(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void {
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  const histogram = new Array<number>(256).fill(0);

  for (let i = 0; i < data.length; i += 4) {
    const gray = Math.round(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
    histogram[gray] += 1;
  }

  const threshold = Math.min(212, Math.max(105, otsuThreshold(histogram, canvas.width * canvas.height) + 10));

  for (let i = 0; i < data.length; i += 4) {
    const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    const value = gray < threshold ? 0 : 255;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    data[i + 3] = 255;
  }

  ctx.putImageData(imageData, 0, 0);
}

function removeBorderNoise(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void {
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  const edge = Math.max(2, Math.round(Math.min(canvas.width, canvas.height) * 0.025));

  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const isEdge = x < edge || x >= canvas.width - edge || y < edge || y >= canvas.height - edge;
      if (!isEdge) continue;
      const i = (y * canvas.width + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = 255;
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

function otsuThreshold(histogram: number[], total: number): number {
  let sum = 0;
  for (let i = 0; i < histogram.length; i += 1) sum += i * histogram[i];

  let sumB = 0;
  let wB = 0;
  let maxVariance = 0;
  let threshold = 160;

  for (let i = 0; i < histogram.length; i += 1) {
    wB += histogram[i];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += i * histogram[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;

    if (between > maxVariance) {
      maxVariance = between;
      threshold = i;
    }
  }

  return threshold;
}

function findInkBounds(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  let minX = canvas.width;
  let minY = canvas.height;
  let maxX = -1;
  let maxY = -1;
  let count = 0;

  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const i = (y * canvas.width + x) * 4;
      if (data[i] < 128) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        count += 1;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, width: 0, height: 0, count };
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    count,
  };
}

function padAndCenterInk(canvas: HTMLCanvasElement, bounds: { x: number; y: number; width: number; height: number }): HTMLCanvasElement {
  const margin = 30;
  const sourceX = Math.max(0, bounds.x - margin);
  const sourceY = Math.max(0, bounds.y - margin);
  const sourceRight = Math.min(canvas.width, bounds.x + bounds.width + margin);
  const sourceBottom = Math.min(canvas.height, bounds.y + bounds.height + margin);
  const sourceWidth = sourceRight - sourceX;
  const sourceHeight = sourceBottom - sourceY;

  const targetWidth = Math.max(180, Math.min(460, sourceWidth + margin * 2));
  const targetHeight = Math.max(120, Math.min(280, sourceHeight + margin * 2));
  const target = createCanvas(targetWidth, targetHeight);
  const ctx = target.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, target.width, target.height);

  const maxDrawWidth = target.width - margin;
  const maxDrawHeight = target.height - margin;
  const scale = Math.min(maxDrawWidth / sourceWidth, maxDrawHeight / sourceHeight, 2.0);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  const drawX = (target.width - drawWidth) / 2;
  const drawY = (target.height - drawHeight) / 2;

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, sourceX, sourceY, sourceWidth, sourceHeight, drawX, drawY, drawWidth, drawHeight);
  return target;
}
