import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SVG Relief — Flat to 3D",
  description: "Turn SVG art into printable layered relief models",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@300;400;500&display=swap" rel="stylesheet" />
      </head>
      <body style={{ fontFamily: "'DM Mono', 'Courier New', monospace" }}>{children}</body>
    </html>
  );
}
