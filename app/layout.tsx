import './globals.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Builders Hub · cidade cyberpunk multiplayer',
  description: 'MVP: mundo 3D multiplayer com chat de texto, áudio e vídeo por proximidade.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
