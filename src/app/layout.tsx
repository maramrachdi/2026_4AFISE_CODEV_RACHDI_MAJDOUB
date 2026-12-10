import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Serious Game MVP",
  description: "2D top-down simulation and management game — 2026_4AFISE_CODEV",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
