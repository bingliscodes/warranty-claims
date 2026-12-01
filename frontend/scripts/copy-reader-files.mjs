// Copies the photo readers' files into public/, so the app serves them itself instead of the
// jsDelivr CDN (design §8): Tesseract.js's worker, OCR engine and English language data into
// public/ocr/, and zxing-wasm's barcode reader into public/barcode/. Vite serves public/ in
// development and copies it into dist/ on build. Runs before `npm run dev` and `npm run build`.
import { copyFileSync, mkdirSync } from "node:fs";

// node_modules path → path under public/.
const FILES = {
  "tesseract.js/dist/worker.min.js": "ocr/worker.min.js",
  // Tesseract.js uses its LSTM engine by default and picks the build the device supports.
  "tesseract.js-core/tesseract-core-lstm.wasm.js": "ocr/core/tesseract-core-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-simd-lstm.wasm.js": "ocr/core/tesseract-core-simd-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js":
    "ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz": "ocr/lang/eng.traineddata.gz",
  // src/barcode/zxing.ts asks for it at /barcode/zxing_reader.wasm.
  "zxing-wasm/dist/reader/zxing_reader.wasm": "barcode/zxing_reader.wasm",
};

const nodeModules = new URL("../node_modules/", import.meta.url);
const publicDir = new URL("../public/", import.meta.url);

for (const [from, to] of Object.entries(FILES)) {
  const target = new URL(to, publicDir);
  mkdirSync(new URL(".", target), { recursive: true });
  copyFileSync(new URL(from, nodeModules), target);
}
