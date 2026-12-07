import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, Public_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
});

const publicSans = Public_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'ASS Studio — VS Code Extension Architect & Karaoke Scripter',
  description:
    'High-contrast monochrome broadcast workbench for architecting and scripting a three-pane SubStation Alpha (.ass) VS Code extension with bundled FFmpeg and AI-assisted batch karaoke editing.',
  openGraph: {
    title: 'ASS Studio — VS Code Extension Architect & Karaoke Scripter',
    description:
      'High-contrast monochrome broadcast workbench for architecting and scripting a three-pane SubStation Alpha (.ass) VS Code extension with bundled FFmpeg and AI-assisted batch karaoke editing.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ASS Studio — VS Code Extension Architect & Karaoke Scripter',
    description:
      'High-contrast monochrome broadcast workbench for architecting and scripting a three-pane SubStation Alpha (.ass) VS Code extension with bundled FFmpeg and AI-assisted batch karaoke editing.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`dark ${plusJakarta.variable} ${publicSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#09090B] text-[#FAFAFA] font-sans antialiased selection:bg-[#FAFAFA] selection:text-[#09090B]"
      >
        {children}
      </body>
    </html>
  );
}
