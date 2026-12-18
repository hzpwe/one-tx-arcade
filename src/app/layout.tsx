import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import './globals.css';

const sans = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-grotesk',
  weight: ['400', '500', '600', '700'],
});

const mono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains',
  weight: ['400', '500'],
});

export const metadata: Metadata = {
  title: 'ONE-TX — 4 KB Single-Tx Arcade',
  description: 'Playable HTML games stored in one 8 KB ML-DSA-44 transaction on Solana Edgenet. Zero servers, zero IPFS, zero smart contracts.',
};

export const viewport: Viewport = {
  themeColor: '#F2F0EB',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${sans.variable} ${mono.variable} ${sans.className} antialiased`}>{children}</body>
    </html>
  );
}
