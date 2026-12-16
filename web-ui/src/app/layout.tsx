import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ReelCraft · AI Video Automation",
  description: "Token-efficient automated video editing studio powered by AIVE, auto-editor, faster-whisper & Antigravity.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}>
      <body className="min-h-full bg-[#131314] text-[#e3e3e3] selection:bg-[#8ab4f8]/30 selection:text-[#e3e3e3]">
        {children}
      </body>
    </html>
  );
}
