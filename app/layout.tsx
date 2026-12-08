import './globals.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Builders Hub · cidade cyberpunk multiplayer',
  description: 'Cidade 3D multiplayer para SaaS builders: café, coworking, demo day e voz por proximidade, direto no navegador.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1 };

// Fontes (OFL, via Fontsource) servidas de public/fonts. O @font-face fica inline com URL relativa
// ao documento: no CSS empacotado ela seria resolvida a partir de _next/static/css e quebraria no export estático.
const FACES: [string, number, string][] = [
  ['Space Grotesk', 400, 'space-grotesk-latin-400'],
  ['Space Grotesk', 500, 'space-grotesk-latin-500'],
  ['Space Grotesk', 700, 'space-grotesk-latin-700'],
  ['JetBrains Mono', 400, 'jetbrains-mono-latin-400'],
  ['JetBrains Mono', 700, 'jetbrains-mono-latin-700'],
];
const fontCss = FACES.map(([family, weight, file]) =>
  `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};font-display:swap;src:url(fonts/${file}-normal.woff2) format('woff2')}`,
).join('');

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <style dangerouslySetInnerHTML={{ __html: fontCss }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
