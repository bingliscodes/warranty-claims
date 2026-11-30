// Small copies of a picked photo, made on the phone. The original always uploads untouched.
// Not unit-tested: jsdom has no canvas. Task 14 checks them on the iPhone.

/** A JPEG data URL at most `maxSize` px on its longer side, small enough to keep in the draft. */
export async function makeThumbnail(file: Blob, maxSize = 200): Promise<string> {
  const canvas = await drawScaled(file, maxSize);
  return canvas.toDataURL("image/jpeg", 0.7);
}

/** A JPEG at most `maxSize` px on its longer side. OCR on a full 12 MP photo is slow and no better. */
export async function downscaleForOcr(file: Blob, maxSize = 2000): Promise<Blob> {
  const canvas = await drawScaled(file, maxSize);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the image"))),
      "image/jpeg",
      0.9,
    );
  });
}

// Decodes the image and draws it onto a canvas, shrunk to fit `maxSize` (never enlarged).
// createImageBitmap applies the photo's EXIF rotation, so a portrait shot stays upright.
async function drawScaled(file: Blob, maxSize: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}
