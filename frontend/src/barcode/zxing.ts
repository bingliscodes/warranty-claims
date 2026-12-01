// Reads the barcodes in a photo with zxing-wasm (design §8). The app serves the reader's wasm
// file itself, like the OCR files: scripts/copy-reader-files.mjs copies it into public/barcode/.
// Not unit-tested: the screen tests mock readBarcodeTexts. Task 14b checks it on the iPhone.
import {
  prepareZXingModule,
  readBarcodes,
  type ReaderOptions,
} from "zxing-wasm/reader";

// Only sets where the wasm file comes from. It's fetched on the first read, not on page load.
prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) =>
      path.endsWith(".wasm")
        ? `${window.location.origin}/barcode/${path}`
        : prefix + path,
  },
});

const OPTIONS: ReaderOptions = {
  // The barcodes VIN labels carry: linear (door stickers) and 2D (windshield plates).
  formats: ["Code39", "Code128", "DataMatrix", "QRCode"],
  // A windshield plate's small Data Matrix only read with this, and only from the full-size photo.
  tryHarder: true,
  maxNumberOfSymbols: 4,
};

/**
 * The text of every barcode found in the photo, possibly none. Pass the original file, not a
 * shrunk copy: a small code needs every pixel. Rejects if the reader can't load.
 */
export async function readBarcodeTexts(image: Blob): Promise<string[]> {
  const results = await readBarcodes(image, OPTIONS);
  return results.map((result) => result.text);
}
