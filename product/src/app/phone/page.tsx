import Link from 'next/link';
import PhoneSimulator from '@/components/phone/PhoneSimulator';

export const metadata = {
  title: 'Try phone registration | Pakka',
  description: 'A browser simulation of Pakka’s voice-first outpatient registration call.',
};

export default function PhonePage() {
  return <main className="shell wide" id="main">
    <div className="eyebrow">Pakka · browser phone simulator</div>
    <h1 className="page-title">Register without a screen</h1>
    <p className="lead">Try the call flow a basic phone could use. The prompts are spoken when audio is available, and every word remains visible here for this demonstration.</p>
    <PhoneSimulator />
    <p className="note">This is a browser simulator. It does not place a call or send a text message. <Link href="/">Back to Pakka</Link></p>
  </main>;
}
