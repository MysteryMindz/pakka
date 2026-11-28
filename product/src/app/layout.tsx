import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pakka | Voice-led hospital handoffs',
  description: 'Synthetic prototype for reviewed voice handoffs across a hospital visit.'
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
