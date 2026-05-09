"use client";

import { type ReactNode } from "react";
import dynamic from "next/dynamic";
import { ThemeProvider } from "next-themes";
import { SupabaseProvider } from "@/components/providers/SupabaseProvider";

// Lazy-load WalletProvider with ssr: false since it uses browser APIs
// (ssr: false is only allowed in Client Components in Next.js 16)
const WalletProvider = dynamic(
  () =>
    import("@/components/providers/WalletProvider").then(
      (mod) => mod.WalletProvider
    ),
  { ssr: false }
);

interface ClientProvidersProps {
  children: ReactNode;
}

export function ClientProviders({ children }: ClientProvidersProps) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
      <WalletProvider>
        <SupabaseProvider>{children}</SupabaseProvider>
      </WalletProvider>
    </ThemeProvider>
  );
}
