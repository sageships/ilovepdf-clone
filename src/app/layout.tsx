import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ 
  subsets: ["latin"],
  display: 'swap',
});

export const metadata: Metadata = {
  title: "UnlockPDF - Remove PDF Password Protection Free",
  description: "Unlock PDF files and remove password protection instantly. Free, secure, and works entirely in your browser. No file uploads required.",
  keywords: ["PDF unlock", "remove PDF password", "PDF decrypt", "free PDF unlocker"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.className} antialiased`}>{children}</body>
    </html>
  );
}
