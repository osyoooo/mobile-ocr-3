'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  TABLE_ASPECT_RATIO,
  TABLE_COLUMN_RATIOS,
  TABLE_HORIZONTAL_GUIDE_RATIOS,
} from '@/lib/layout';

type GuidedCameraCaptureProps = {
  onCapture: (tableImageDataUrl: string) => void;
  onCancel: () => void;
};

type VideoContentRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export function GuidedCameraCapture({ onCapture, onCancel }: GuidedCameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  const columnLines = useMemo(
    () => [TABLE_COLUMN_RATIOS.noRight, TABLE_COLUMN_RATIOS.titleRight, TABLE_COLUMN_RATIOS.priceRight],
    [],
  );

  useEffect(() => {
    let mounted = true;
    navigator.mediaDevices
      ?.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 2560 },
        },
        audio: false,
      })
      .then((stream) => {
        if (!mounted) return;
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      })
      .catch(() => setError('カメラを起動できませんでした。ブラウザのカメラ権限を許可するか、画像選択を利用してください。'));

    return () => {
      mounted = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const capture = () => {
    const video = videoRef.current;
    const guide = guideRef.current;
    if (!video || !guide || video.videoWidth === 0 || video.videoHeight === 0) return;

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = video.videoWidth;
    fullCanvas.height = video.videoHeight;
    const fullCtx = fullCanvas.getContext('2d');
    if (!fullCtx) return;
    fullCtx.drawImage(video, 0, 0, fullCanvas.width, fullCanvas.height);

    const videoRect = video.getBoundingClientRect();
    const guideRect = guide.getBoundingClientRect();
    const contentRect = getRenderedVideoContentRect(videoRect, video.videoWidth, video.videoHeight);

    const relativeGuide = {
      x: guideRect.left - contentRect.left,
      y: guideRect.top - contentRect.top,
      width: guideRect.width,
      height: guideRect.height,
    };

    const crop = {
      x: clamp(relativeGuide.x / contentRect.width, 0, 1) * video.videoWidth,
      y: clamp(relativeGuide.y / contentRect.height, 0, 1) * video.videoHeight,
      width: clamp(relativeGuide.width / contentRect.width, 0, 1) * video.videoWidth,
      height: clamp(relativeGuide.height / contentRect.height, 0, 1) * video.videoHeight,
    };

    const safeCrop = clampCropToCanvas(crop, fullCanvas.width, fullCanvas.height);
    const tableCanvas = document.createElement('canvas');
    tableCanvas.width = Math.max(1, Math.round(safeCrop.width));
    tableCanvas.height = Math.max(1, Math.round(safeCrop.height));
    const tableCtx = tableCanvas.getContext('2d');
    if (!tableCtx) return;
    tableCtx.drawImage(
      fullCanvas,
      safeCrop.x,
      safeCrop.y,
      safeCrop.width,
      safeCrop.height,
      0,
      0,
      tableCanvas.width,
      tableCanvas.height,
    );

    onCapture(tableCanvas.toDataURL('image/jpeg', 0.94));
  };

  return (
    <section className="card guided-camera-card">
      <h1>ガイドに合わせて撮影</h1>
      <p className="lead left">赤い外枠に表全体の外枠を合わせてください。右端の申込冊数列だけを内部で切り出して読み取ります。</p>

      {error ? (
        <p className="notice">{error}</p>
      ) : (
        <div className="guided-stage">
          <video
            ref={videoRef}
            className="guided-video"
            autoPlay
            playsInline
            muted
            onLoadedMetadata={() => setReady(true)}
          />
          <div className="table-guide-frame" ref={guideRef} style={{ aspectRatio: `${TABLE_ASPECT_RATIO}` }} aria-hidden="true">
            <div
              className="quantity-column-highlight"
              style={{
                left: `${TABLE_COLUMN_RATIOS.priceRight * 100}%`,
                width: `${(TABLE_COLUMN_RATIOS.right - TABLE_COLUMN_RATIOS.priceRight) * 100}%`,
              }}
            >
              <span>申込冊数</span>
            </div>
            {columnLines.map((line) => (
              <span key={`v-${line}`} className="guide-line vertical" style={{ left: `${line * 100}%` }} />
            ))}
            {TABLE_HORIZONTAL_GUIDE_RATIOS.map((line, index) => (
              <span key={`h-${index}`} className="guide-line horizontal" style={{ top: `${line * 100}%` }} />
            ))}
            <span className="guide-corner top-left" />
            <span className="guide-corner top-right" />
            <span className="guide-corner bottom-left" />
            <span className="guide-corner bottom-right" />
          </div>
        </div>
      )}

      <div className="capture-guide compact">
        <strong>撮影のコツ</strong>
        <p>紙の外枠と赤枠をできるだけ平行に合わせます。申込冊数欄の手書き数字が暗くならないよう、影を避けてください。</p>
      </div>

      <div className="actions two">
        <button className="button" type="button" onClick={capture} disabled={Boolean(error) || !ready}>撮影して読み取る</button>
        <button className="button ghost" type="button" onClick={onCancel}>戻る</button>
      </div>
    </section>
  );
}

function getRenderedVideoContentRect(videoRect: DOMRect, videoWidth: number, videoHeight: number): VideoContentRect {
  const videoAspect = videoWidth / videoHeight;
  const boxAspect = videoRect.width / videoRect.height;

  if (boxAspect > videoAspect) {
    const height = videoRect.height;
    const width = height * videoAspect;
    return {
      left: videoRect.left + (videoRect.width - width) / 2,
      top: videoRect.top,
      width,
      height,
    };
  }

  const width = videoRect.width;
  const height = width / videoAspect;
  return {
    left: videoRect.left,
    top: videoRect.top + (videoRect.height - height) / 2,
    width,
    height,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampCropToCanvas(crop: { x: number; y: number; width: number; height: number }, width: number, height: number) {
  const x = clamp(Math.round(crop.x), 0, width - 1);
  const y = clamp(Math.round(crop.y), 0, height - 1);
  const cropWidth = clamp(Math.round(crop.width), 1, width - x);
  const cropHeight = clamp(Math.round(crop.height), 1, height - y);
  return { x, y, width: cropWidth, height: cropHeight };
}
