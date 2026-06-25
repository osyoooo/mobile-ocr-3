import type { PercentRect } from '@/types';

export const TABLE_IMAGE_WIDTH = 497;
export const TABLE_IMAGE_HEIGHT = 1054;
export const TABLE_ASPECT_RATIO = TABLE_IMAGE_WIDTH / TABLE_IMAGE_HEIGHT;
export const BOOK_COUNT = 22;

const ratioX = (x: number) => x / TABLE_IMAGE_WIDTH;
const ratioY = (y: number) => y / TABLE_IMAGE_HEIGHT;

export const TABLE_COLUMN_RATIOS = {
  left: ratioX(2.5),
  noRight: ratioX(43.5),
  titleRight: ratioX(322.5),
  priceRight: ratioX(404.5),
  right: ratioX(493),
} as const;

export const TABLE_ROW_BOUNDARY_RATIOS = [
  26.5,
  72.5,
  120.5,
  166.5,
  213.5,
  259.5,
  306.5,
  353.5,
  399.5,
  446.5,
  492.5,
  539.5,
  585.5,
  633.5,
  679.5,
  726.5,
  772.5,
  819.5,
  865.5,
  912.5,
  959.5,
  1005.5,
  1051,
].map(ratioY);

export const TABLE_HORIZONTAL_GUIDE_RATIOS = [
  0,
  ...TABLE_ROW_BOUNDARY_RATIOS,
];

export const QUANTITY_COLUMN = {
  left: TABLE_COLUMN_RATIOS.priceRight,
  right: TABLE_COLUMN_RATIOS.right,
} as const;

export const QUANTITY_DIGIT_CROP = {
  leftPadding: 0.08,
  rightPrintedUnitTrim: 0.36,
  topPadding: 0.16,
  bottomPadding: 0.16,
} as const;

export const DEFAULT_TABLE_CROP_RECT: PercentRect = {
  x: 5,
  y: 3,
  width: 90,
  height: 94,
};

export const FULL_IMAGE_RECT: PercentRect = {
  x: 0,
  y: 0,
  width: 100,
  height: 100,
};

export const MIN_CROP_SIZE = 12;

export function clampCropRect(rect: PercentRect): PercentRect {
  const width = clamp(rect.width, MIN_CROP_SIZE, 100);
  const height = clamp(rect.height, MIN_CROP_SIZE, 100);
  return {
    x: clamp(rect.x, 0, 100 - width),
    y: clamp(rect.y, 0, 100 - height),
    width,
    height,
  };
}

export function percentRectToPixelRect(rect: PercentRect, imageWidth: number, imageHeight: number) {
  const safeRect = clampCropRect(rect);
  return {
    x: Math.round((safeRect.x / 100) * imageWidth),
    y: Math.round((safeRect.y / 100) * imageHeight),
    width: Math.round((safeRect.width / 100) * imageWidth),
    height: Math.round((safeRect.height / 100) * imageHeight),
  };
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}
