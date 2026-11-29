import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pakka | Your hospital visit, in your language',
  description: 'Register, follow your care plan and find your way through the hospital by voice, in your language.'
};

// Zoom stays allowed (no maximum scale): patients with low vision must be able to enlarge text.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#144f40' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#content">Skip to content</a>
        <header className="site-header">
          <Link href="/" className="site-home" aria-label="Pakka home">Pakka</Link>
        </header>
        <div id="content" tabIndex={-1}>{children}</div>
      </body>
    </html>
  );
}
