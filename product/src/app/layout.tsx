import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import PasswordReminder from '@/components/PasswordReminder';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pakka | Close the gap before the claim goes out',
  description: 'A voice-first hospital and claim-preparation workflow: Ayushman Mitras find missing clinical details, doctors confirm the words, and patients register and follow their care in their language.'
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
        <PasswordReminder />
        <div id="content" tabIndex={-1}>{children}</div>
      </body>
    </html>
  );
}
