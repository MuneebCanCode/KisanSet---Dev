"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

interface MobileCaptureViewProps {
  onCapture: (blob: Blob) => void;
}

/**
 * Mobile crop photo capture component.
 * Activates the rear camera, shows a live video preview,
 * and captures a photo at 1024×768 compressed to WebP format.
 */
export default function MobileCaptureView({ onCapture }: MobileCaptureViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  const startCamera = useCallback(async () => {
    setError(null);
    setPermissionDenied(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "environment",
          width: { ideal: 1024 },
          height: { ideal: 768 },
        },
        audio: false,
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraReady(true);
      }
    } catch (err) {
      const errorObj = err as DOMException;
      if (
        errorObj.name === "NotAllowedError" ||
        errorObj.name === "PermissionDeniedError"
      ) {
        setPermissionDenied(true);
        setError(
          "Camera permission denied. Please allow camera access in your browser settings to capture crop photos."
        );
      } else if (errorObj.name === "NotFoundError") {
        setError(
          "No camera found on this device. Please use a device with a camera."
        );
      } else {
        setError(
          `Failed to access camera: ${errorObj.message || "Unknown error"}`
        );
      }
    }
  }, []);

  useEffect(() => {
    startCamera();

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [startCamera]);

  const handleCapture = useCallback(() => {
    if (!videoRef.current || !canvasRef.current || capturing) return;

    setCapturing(true);

    const canvas = canvasRef.current;
    const video = videoRef.current;

    // Set canvas to target resolution
    canvas.width = 1024;
    canvas.height = 768;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setError("Failed to create canvas context");
      setCapturing(false);
      return;
    }

    // Draw the video frame onto the canvas at 1024×768
    ctx.drawImage(video, 0, 0, 1024, 768);

    // Convert to WebP blob
    canvas.toBlob(
      (blob) => {
        if (blob) {
          // Stop the camera stream after capture
          if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
          }
          setCameraReady(false);
          onCapture(blob);
        } else {
          setError("Failed to capture image. Please try again.");
        }
        setCapturing(false);
      },
      "image/webp",
      0.85
    );
  }, [capturing, onCapture]);

  if (permissionDenied) {
    return (
      <div className="flex flex-col items-center gap-4 p-6">
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-center">
          <p className="text-sm text-destructive">{error}</p>
        </div>
        <Button
          onClick={startCamera}
          variant="outline"
          className="border-white/20"
        >
          Retry Camera Access
        </Button>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-4 p-6">
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-center">
          <p className="text-sm text-destructive">{error}</p>
        </div>
        <Button
          onClick={startCamera}
          variant="outline"
          className="border-white/20"
        >
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative w-full overflow-hidden rounded-lg bg-black">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full object-cover"
          style={{ aspectRatio: "4/3" }}
        />
        {!cameraReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80">
            <div className="flex flex-col items-center gap-2">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
              <p className="text-sm text-gray-400">Starting camera…</p>
            </div>
          </div>
        )}
      </div>

      {/* Hidden canvas for capture */}
      <canvas ref={canvasRef} className="hidden" />

      <Button
        onClick={handleCapture}
        disabled={!cameraReady || capturing}
        className="w-full bg-emerald text-white hover:bg-emerald-dark disabled:opacity-50"
        size="lg"
      >
        {capturing ? (
          <span className="flex items-center gap-2">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            Capturing…
          </span>
        ) : (
          "Capture Crop Photo"
        )}
      </Button>
    </div>
  );
}
