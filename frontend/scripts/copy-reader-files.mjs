// Copies the barcode reader's wasm file into public/barcode/, so the app serves it itself instead
// of the jsDelivr CDN (design §8). Vite serves public/ in development and copies it into dist/ on
// build. Runs before `npm run dev` and `npm run build`.
import { copyFileSync, mkdirSync } from "node:fs";

// node_modules path → path under public/.
const FILES = {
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
