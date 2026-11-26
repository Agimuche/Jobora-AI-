import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-display',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

export const viewport: Viewport = {
  themeColor: '#0B1220',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'JOBORA AI — Your Career. On Autopilot.',
  description:
    'Autonomous AI career management, multi-source job discovery, tailored CV studio, email intelligence, and interview preparation platform by ZendaForge Technologies Limited.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'JOBORA AI',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'JOBORA AI — Your Career. On Autopilot.',
    description:
      'Autonomous AI career management, job discovery, tailored CV studio, and interview preparation platform.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'JOBORA AI — Your Career. On Autopilot.',
    description:
      'Autonomous AI career management, job discovery, tailored CV studio, and interview preparation platform.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body
        className="font-sans antialiased bg-slate-50 text-slate-900 dark:bg-[#0B1220] dark:text-slate-100 selection:bg-blue-600/20 selection:text-blue-600 dark:selection:text-blue-400"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
