import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OCEAN TECH — M-01 Cable inspection",
  description:
    "OCEAN TECH — a deterministic 2D underwater serious game about inspecting and repairing subsea cables (2026_4AFISE_CODEV).",
  applicationName: "OCEAN TECH",
};

export const viewport: Viewport = {
  themeColor: "#04101e",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
