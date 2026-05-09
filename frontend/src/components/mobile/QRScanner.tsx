"use client";

import { useEffect, useRef, useState } from "react";
import { Html5QrcodeScanner, Html5QrcodeScanType } from "html5-qrcode";

interface QRScannerProps {
  onTokenScanned: (token: string) => void;
}

/**
 * QR code scanner component using html5-qrcode.
 * Activates the rear camera and extracts the session token from scanned URLs.
 */
export function QRScanner({ onTokenScanned }: QRScannerProps) {
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scannerId = "qr-reader";

    // Ensure the container element exists before initializing
    if (!containerRef.current) return;

    const scanner = new Html5QrcodeScanner(
      scannerId,
      {
        fps: 10,
        qrbox: { width: 250, height: 250 },
        supportedScanTypes: [Html5QrcodeScanType.SCAN_TYPE_CAMERA],
        rememberLastUsedCamera: true,
        // Prefer rear camera on mobile
        videoConstraints: {
          facingMode: "environment",
        },
      },
      /* verbose= */ false
    );

    scannerRef.current = scanner;

    scanner.render(
      (decodedText: string) => {
        // Extract token from scanned URL
        // Expected format: {APP_URL}/mobile/scan?token={sessionToken}
        try {
          const url = new URL(decodedText);
          const token = url.searchParams.get("token");
          if (token) {
            // Stop scanning after successful read
            scanner.clear().catch(() => {});
            onTokenScanned(token);
          }
        } catch {
          // If it's not a valid URL, treat the entire text as the token
          scanner.clear().catch(() => {});
          onTokenScanned(decodedText);
        }
      },
      (errorMessage: string) => {
        // Scan failure callback — fires on every frame without a QR code.
        // Only surface actual camera permission errors.
        if (
          errorMessage.includes("NotAllowedError") ||
          errorMessage.includes("Permission") ||
          errorMessage.includes("denied")
        ) {
          setCameraError(
            "Camera permission denied. Please allow camera access or enter the token manually below."
          );
        }
      }
    );

    return () => {
      scanner.clear().catch(() => {});
      scannerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="w-full">
      {cameraError ? (
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-center text-sm text-destructive">
          {cameraError}
        </div>
      ) : (
        <div
          ref={containerRef}
          id="qr-reader"
          className="mx-auto w-full max-w-sm overflow-hidden rounded-lg"
        />
      )}
    </div>
  );
}
