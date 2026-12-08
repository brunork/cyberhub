'use client';
import { useEffect, useState } from 'react';
import { useProgress } from '@react-three/drei';

const TIPS = [
  'Chegue perto de alguém para ouvir e ver. Quem está longe não escuta.',
  'Aperte F perto de uma cadeira, banqueta ou sofá para sentar.',
  'Os prédios com porta de vidro têm interior: café, coworking, AI Labs e Hacker House.',
  'Segure Shift para correr. A tecla 1 faz o personagem dançar.',
  'Tem patinete elétrico nas estações ⚡ das calçadas: F para pegar, F de novo para devolver.',
  'Sexta tem Demo Day na arena. Suba no palco e mostre o que você shippou.',
];

// Cobre a cena enquanto os modelos terminam de chegar e os shaders compilam; some com um fade.
export default function Loading({ ready }: { ready: boolean }) {
  const { progress } = useProgress();
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));
  const [gone, setGone] = useState(false);
  useEffect(() => { const t = setInterval(() => setTip((i) => (i + 1) % TIPS.length), 3800); return () => clearInterval(t); }, []);
  useEffect(() => { if (ready) { const t = setTimeout(() => setGone(true), 900); return () => clearTimeout(t); } }, [ready]);
  if (gone) return null;
  const pct = ready ? 100 : Math.min(96, Math.round(progress * 0.9 + 6));
  return (
    <div className={'loading-screen' + (ready ? ' done' : '')} role="status" aria-live="polite">
      <div className="lobby-bg" style={{ backgroundImage: 'url(art/hero.webp)' }} aria-hidden />
      <div className="loading-box">
        <div className="brand"><span className="brand-mark" />BUILDERS HUB</div>
        <p className="loading-title">{pct < 90 ? 'Baixando a cidade…' : 'Acendendo os letreiros…'}</p>
        <div className="dl-bar big"><span style={{ width: `${pct}%` }} /></div>
        <p className="loading-tip" key={tip}>{TIPS[tip]}</p>
      </div>
    </div>
  );
}
