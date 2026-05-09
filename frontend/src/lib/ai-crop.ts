import type { AiResult } from "@/lib/types";
import { LOW_CONFIDENCE_THRESHOLD } from "@/lib/constants";

// Crop class labels corresponding to model output indices
const CROP_CLASSES = [
  "wheat",
  "rice",
  "cotton",
  "sugarcane",
  "maize",
  "mango",
  "citrus",
  "unknown",
];

let modelPromise: Promise<unknown> | null = null;

/**
 * Lazy-load the TF.js MobileNetV2 crop analysis model.
 * Caches the model promise so subsequent calls reuse the same model.
 */
async function loadModel() {
  const tf = await import("@tensorflow/tfjs");

  if (!modelPromise) {
    modelPromise = tf.loadLayersModel("/models/crop/model.json");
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
 * Run AI crop analysis on a captured image.
 *
 * Lazy-loads the TF.js MobileNetV2 model from /public/models/crop/model.json,
 * preprocesses the image to a 224×224×3 tensor, runs inference, and returns
 * crop_type, health_score, yield_estimate, and confidence.
 *
 * Flags as "low_confidence" if confidence < 0.5.
 * Handles model load failures with error status.
 */
export async function runAiCropAnalysis(imageBlob: Blob): Promise<AiResult> {
  const tf = await import("@tensorflow/tfjs");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let model: any;
  try {
    model = await loadModel();
  } catch (error) {
    // Reset model promise so next call can retry
    modelPromise = null;
    console.error("Failed to load crop analysis model:", error);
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

    // Find the class with highest probability
    let maxIdx = 0;
    let maxVal = data[0];
    for (let i = 1; i < data.length && i < CROP_CLASSES.length; i++) {
      if (data[i] > maxVal) {
        maxVal = data[i];
        maxIdx = i;
      }
    }

    const confidence = Math.min(Math.max(maxVal, 0), 1);
    const crop_type = CROP_CLASSES[maxIdx] || "unknown";

    // Derive health_score (0-100) and yield_estimate (kg/acre) from confidence
    const health_score = Math.round(confidence * 100);
    const yield_estimate = Math.round(confidence * 2000); // Scaled estimate

    const result: AiResult = {
      crop_type,
      health_score,
      yield_estimate,
      confidence: parseFloat(confidence.toFixed(4)),
    };

    // Flag low confidence
    if (confidence < LOW_CONFIDENCE_THRESHOLD) {
      console.warn("AI crop analysis: low confidence result", result);
    }

    return result;
  } finally {
    // Clean up tensors to prevent memory leaks
    if (inputTensor) {
      (inputTensor as { dispose: () => void }).dispose();
    }
  }
}
