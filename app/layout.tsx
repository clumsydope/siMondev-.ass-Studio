import type { Metadata } from 'next';
import './globals.css';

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
    <html lang="en" data-theme="dark" suppressHydrationWarning className="dark">
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[var(--bg-workbench)] text-[var(--ink-primary)] font-sans antialiased selection:bg-[var(--accent-action)] selection:text-[var(--accent-action-fg)]"
      >
        {children}
      </body>
    </html>
  );
}
