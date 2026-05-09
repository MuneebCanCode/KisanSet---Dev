"use client";

import { QRCodeSVG } from "qrcode.react";

interface QRCodeDisplayProps {
  sessionToken: string;
}

/**
 * Renders a 256×256px QR code encoding the mobile scan URL.
 * Includes a manual-entry fallback showing the session token.
 */
export default function QRCodeDisplay({ sessionToken }: QRCodeDisplayProps) {
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const scanUrl = `${appUrl}/mobile/scan?token=${sessionToken}`;

  return (
    <div className="flex flex-col items-center gap-4">
      {/* QR Code */}
      <div className="rounded-xl border border-white/10 bg-white p-4">
        <QRCodeSVG
          value={scanUrl}
          size={256}
          bgColor="#FFFFFF"
          fgColor="#000000"
          level="M"
        />
      </div>

      {/* Instructions */}
      <p className="text-sm text-gray-400 text-center max-w-xs">
        Scan this QR code with your mobile phone to start verification
      </p>

      {/* Manual entry fallback */}
      <div className="w-full max-w-xs space-y-1">
        <p className="text-xs text-gray-500 text-center">
          Or enter this code manually:
        </p>
        <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-center">
          <code className="text-xs text-emerald break-all font-mono">
            {sessionToken}
          </code>
        </div>
      </div>
    </div>
  );
}
