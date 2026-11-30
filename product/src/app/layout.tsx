import type { Metadata, Viewport } from 'next';
import AppShell, { type ShellUser } from '@/components/AppShell';
import PasswordReminder from '@/components/PasswordReminder';
import { authStore, getSessionUser } from '@/server/auth';
import { dataMode } from '@/server/config';
import './globals.css';
import './app.css';

export const metadata: Metadata = {
  title: 'Pakka | Close the gap before the claim goes out',
  description: 'A voice-first hospital and claim-preparation workflow: Ayushman Mitras find missing clinical details, doctors confirm the words, and patients register and follow their care in their language.'
};

// Zoom stays allowed (no maximum scale): patients with low vision must be able to enlarge text.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#1F3D2B' };

/** Who is signed in, read on the server so the menu is there on first paint (no jump while it loads). */
async function shellUser(): Promise<ShellUser | null> {
  const user = await getSessionUser();
  if (!user) return null;
  // Patients: their newest visit, so "My visit" and "My token" open it directly.
  const latestVisit = user.role === 'patient' ? authStore().patientVisits(user.id)[0] ?? null : null;
  return { name: user.name, role: user.role, latestVisit };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await shellUser();
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#content">Skip to content</a>
        <PasswordReminder />
        <AppShell user={user} synthetic={dataMode() === 'synthetic'}>{children}</AppShell>
      </body>
    </html>
  );
}
