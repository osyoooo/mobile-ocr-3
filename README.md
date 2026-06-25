# 書籍申込 合計計算

Next.js + TypeScript + App Routerで作成した、スマホブラウザ向けの手書き冊数OCR計算アプリです。

この版では、**3分割撮影をやめて1回撮影** に戻しています。ライブカメラ上に、添付表の外枠比率に合わせた赤いガイドを表示し、その外枠に表全体を合わせて撮影します。OCRではTesseract.jsの位置情報を使わず、固定レイアウトの表外枠を基準にして **右端の申込冊数列だけ** を切り出します。

## 主な機能

- iOS Safari / Android Chrome のブラウザで利用可能
- Vercelにそのままデプロイ可能
- 外部AI APIや有料OCR APIを使わないブラウザ完結OCR
- `getUserMedia` のライブカメラに外枠ガイドを重ねて撮影
- ガイドは表全体の外枠比率に合わせた縦長フレーム
- 申込冊数列をカメラ上でハイライト表示
- 1回の撮影でNo1〜No22を処理
- OCRの位置情報に依存せず、固定表レイアウトと検出した罫線で切り出し
- 画像アップロード時は、表の外枠を手動で合わせて読み取り可能
- 「冊」の印字部分を内部で除外
- グレースケール、二値化、余白トリミング、拡大などの前処理
- Tesseract.jsによるブラウザ内OCR
- OCR結果と切り出し画像をNo別に並べて表示
- 誤読した冊数を手修正可能
- 小計は表示せず、総合計のみ大きく表示

## 利用フロー

1. トップ画面で「ガイド付きカメラで撮影」を押す
2. 赤い外枠に、申込表の外枠を合わせる
3. 右端の申込冊数列が緑色のハイライト内に入っていることを確認する
4. 「撮影して読み取る」を押す
5. OCR処理後、確認画面で切り出し画像と冊数を見比べる
6. 誤読があれば冊数を修正する
7. 総合計を確認する

## 撮影のコツ

- 紙の外枠と赤いガイド枠をできるだけ平行に合わせてください。
- 表全体が赤い枠からはみ出さないようにしてください。
- 右端の申込冊数列が緑のハイライトに入るようにしてください。
- 影や反射が数字部分にかからないようにしてください。
- 手書き数字が薄い、細い、罫線に重なる場合はOCR精度が下がります。
- OCRは仮読み取りです。最終的には確認画面で修正してください。

## ローカル起動手順

```bash
npm install
npm run dev
```

ブラウザで `http://localhost:3000` を開きます。

スマホ実機で検証する場合は、同一ネットワーク内で開発サーバーへアクセスしてください。ブラウザの仕様上、カメラ利用にはHTTPSまたはlocalhostが必要です。本番確認はVercelのHTTPS URLで行うのが簡単です。

## ビルド確認

```bash
npm run build
```

## GitHubへpushする手順

```bash
git status
git add .
git commit -m "Use guided one-shot table capture"
git push origin main
```

別ブランチで作業する場合:

```bash
git checkout -b guided-one-shot-capture
git add .
git commit -m "Use guided one-shot table capture"
git push -u origin guided-one-shot-capture
```

## Vercelデプロイ手順

1. GitHubにこのリポジトリをpushします。
2. Vercelで対象プロジェクトを開きます。
3. GitHub連携済みなら、Production Branchへのpushで自動デプロイされます。
4. Preview Deploymentを本番化する場合は、VercelのDeployments画面から対象Deploymentの三点メニューを開き、Promote to Productionを選びます。

## 主要ファイル

- `app/page.tsx`
  アプリ全体の状態管理。ガイド付きカメラ、画像外枠調整、OCR、確認画面を切り替えます。

- `components/GuidedCameraCapture.tsx`
  ライブカメラに表外枠ガイドと申込冊数列ハイライトを重ね、ガイド内だけを表画像として切り出します。

- `components/TableCropArea.tsx`
  画像アップロード時に、表の外枠を手動で合わせる画面です。

- `components/QuantityConfirm.tsx`
  切り出し画像とOCR結果をNo別に並べ、冊数を修正する画面です。

- `lib/layout.ts`
  添付表の外枠比率、列位置、行境界、申込冊数欄の切り出し設定を定義しています。

- `lib/imageProcessing.ts`
  表外枠の切り出し、罫線検出、申込冊数列の固定座標切り出し、OCR前処理を行います。

- `lib/ocr.ts`
  Tesseract.jsで各セルを数字OCRします。

- `lib/books.ts`
  No、書籍名、斡旋価格の固定マスタです。

## 調整ポイント

実際の用紙と手書きサンプルで試しながら、まずは `lib/layout.ts` の以下を調整してください。

```ts
export const QUANTITY_DIGIT_CROP = {
  leftPadding: 0.08,
  rightPrintedUnitTrim: 0.36,
  topPadding: 0.16,
  bottomPadding: 0.16,
} as const;
```

- `rightPrintedUnitTrim`
  右端の「冊」印字をどれだけ除外するか。OCRに「冊」が混ざる場合は大きくします。

- `topPadding` / `bottomPadding`
  セル上下の罫線を避ける量。罫線がOCR画像に入る場合は大きくします。

- `leftPadding`
  左側の罫線や余白を避ける量です。

## 注意

Tesseract.jsは印刷文字向けのOCRであり、手書き数字認識は完全ではありません。このアプリでは、OCRを「仮入力」として使い、最終確認・修正しやすいUIで実務上のミスを減らす設計にしています。
