import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SakhiVani – आपकी आवाज़, आपका व्यापार',
  description:
    'Real-time vernacular voice AI for women-led micro-enterprises and community wellness across India.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hi">
      <body>{children}</body>
    </html>
  );
}
