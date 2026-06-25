'use client';

import { useState } from 'react';
import { GuidedCameraCapture } from '@/components/GuidedCameraCapture';
import { ImageUploader } from '@/components/ImageUploader';
import { OcrProgress } from '@/components/OcrProgress';
import { QuantityConfirm } from '@/components/QuantityConfirm';
import { TableCropArea } from '@/components/TableCropArea';
import { BOOKS } from '@/lib/books';
import { cropImageSourceByPercent } from '@/lib/imageProcessing';
import { recognizeTableQuantities } from '@/lib/ocr';
import type { AppStep, PercentRect } from '@/types';

const emptyQuantities = () => BOOKS.map(() => 0);
const emptyCellImages = () => BOOKS.map(() => '');

export default function Home() {
  const [step, setStep] = useState<AppStep>('home');
  const [selectedImage, setSelectedImage] = useState<Blob | string | null>(null);
  const [progress, setProgress] = useState('準備中...');
  const [notice, setNotice] = useState('');
  const [quantities, setQuantities] = useState<number[]>(emptyQuantities);
  const [cellImages, setCellImages] = useState<string[]>(emptyCellImages);

  const resetResults = () => {
    setQuantities(emptyQuantities());
    setCellImages(emptyCellImages());
    setNotice('');
  };

  const startGuidedCamera = () => {
    resetResults();
    setSelectedImage(null);
    setStep('guidedCamera');
  };

  const selectImage = (image: Blob | string) => {
    resetResults();
    setSelectedImage(image);
    setStep('tableCrop');
  };

  const runOcr = async (tableImage: Blob | string) => {
    setStep('ocr');
    setProgress('表の外枠を基準に申込冊数欄を読み取り中...');

    try {
      const result = await recognizeTableQuantities(tableImage, setProgress);
      setQuantities(result.quantities);
      setCellImages(result.cellImages);
      setNotice('');
    } catch (error) {
      console.error(error);
      setQuantities(emptyQuantities());
      setCellImages(emptyCellImages());
      setNotice('OCRに失敗しました。確認画面で冊数を手入力してください。');
    } finally {
      setStep('confirm');
    }
  };

  const cropSelectedImageAndRunOcr = async (cropRect: PercentRect) => {
    if (!selectedImage) return;
    setStep('ocr');
    setProgress('表の外枠を切り出しています...');

    try {
      const tableImage = await cropImageSourceByPercent(selectedImage, cropRect);
      await runOcr(tableImage);
    } catch (error) {
      console.error(error);
      setQuantities(emptyQuantities());
      setCellImages(emptyCellImages());
      setNotice('画像の切り出しまたはOCRに失敗しました。確認画面で冊数を手入力してください。');
      setStep('confirm');
    }
  };

  const retry = () => {
    resetResults();
    setSelectedImage(null);
    setStep('home');
  };

  return (
    <main className="page">
      {step === 'home' && (
        <section className="card hero">
          <h1 className="title">書籍申込 合計計算</h1>
          <p className="lead">1回の撮影で表全体を読み込みます。カメラ上の赤い外枠に表の外枠を合わせ、申込冊数列だけを切り出してOCRします。</p>
          <div className="flow-preview one-shot">
            <span>外枠ガイドに合わせる</span>
            <span>申込冊数列だけ読み取り</span>
            <span>総合計を表示</span>
          </div>
          {notice ? <p className="notice">{notice}</p> : null}
          <div className="actions">
            <button className="button" type="button" onClick={startGuidedCamera}>ガイド付きカメラで撮影</button>
            <ImageUploader onSelect={selectImage} label="画像を選択して読み取る" />
          </div>
        </section>
      )}

      {step === 'guidedCamera' && <GuidedCameraCapture onCapture={runOcr} onCancel={() => setStep('home')} />}

      {step === 'tableCrop' && selectedImage && (
        <TableCropArea image={selectedImage} onConfirm={cropSelectedImageAndRunOcr} onBack={() => setStep('home')} />
      )}

      {step === 'ocr' && <OcrProgress message={progress} />}

      {step === 'confirm' && <QuantityConfirm initialQuantities={quantities} cellImages={cellImages} onRetry={retry} />}
    </main>
  );
}
