import type { LivenessResult } from "@/lib/types";

let modelPromise: Promise<unknown> | null = null;

/**
 * Lazy-load the TF.js liveness detection model.
 * Caches the model promise so subsequent calls reuse the same model.
 */
async function loadModel() {
  const tf = await import("@tensorflow/tfjs");

  if (!modelPromise) {
    modelPromise = tf.loadLayersModel("/models/liveness/model.json");
  }

  return modelPromise;
}

/**
 * Preprocess an image blob into a 224×224×3 tensor normalized to [0,1].
 */
async function preprocessImage(imageBlob: Blob) {
  const tf = await import("@tensorflow/tfjs");

  // Create an ImageBitmap from the blob
  const bitmap = await createImageBitmap(imageBlob);

  // Draw onto a canvas at 224×224
  const canvas = new OffscreenCanvas(224, 224);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to create canvas context for image preprocessing");
  }
  ctx.drawImage(bitmap, 0, 0, 224, 224);
  bitmap.close();

  const imageData = ctx.getImageData(0, 0, 224, 224);

  // Convert to tensor: [1, 224, 224, 3], normalized to [0, 1]
  const tensor = tf.browser
    .fromPixels(imageData)
    .toFloat()
    .div(tf.scalar(255))
    .expandDims(0);

  return tensor;
}

/**
 * Run liveness detection on a captured image.
 *
 * Lazy-loads the TF.js liveness model from /public/models/liveness/model.json,
 * preprocesses the image to a 224×224×3 tensor, runs binary classification
 * (live/spoofed), and returns {is_live, confidence}.
 *
 * Output > 0.5 = live, <= 0.5 = spoofed.
 * Handles model load failures.
 */
export async function runLivenessDetection(
  imageBlob: Blob
): Promise<LivenessResult> {
  const tf = await import("@tensorflow/tfjs");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let model: any;
  try {
    model = await loadModel();
  } catch (error) {
    // Reset model promise so next call can retry
    modelPromise = null;
    console.error("Failed to load liveness model:", error);
    throw new Error(
      `Model load failed: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }

  let inputTensor: ReturnType<typeof tf.tensor> | null = null;

  try {
    inputTensor = await preprocessImage(imageBlob);

    // Run inference
    const output = model.predict(inputTensor);

    // Handle both single tensor and array outputs
    const predictions = Array.isArray(output) ? output[0] : output;
    const data: Float32Array | Int32Array | Uint8Array = await predictions.data();

    // Binary classification: output > 0.5 = live
    const rawConfidence = data[0];
    const is_live = rawConfidence > 0.5;
    const confidence = parseFloat(
      Math.min(Math.max(rawConfidence, 0), 1).toFixed(4)
    );

    const result: LivenessResult = {
      status: is_live ? "pass" : "fail",
      is_live,
      confidence,
    };

    return result;
  } finally {
    // Clean up tensors to prevent memory leaks
    if (inputTensor) {
      (inputTensor as { dispose: () => void }).dispose();
    }
  }
}
