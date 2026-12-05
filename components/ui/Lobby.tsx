'use client';
import type { TransportMode } from '../../lib/transport';
import { useState } from 'react';
import { CHARACTERS, type CharacterId } from '../../lib/characters';

export default function Lobby({ onEnter, mode }: { onEnter: (nick: string, char: CharacterId) => void; mode: TransportMode }) {
  const [nick, setNick] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('ch_nick')) || '');
  const [char, setChar] = useState<CharacterId>(() => ((typeof window !== 'undefined' && localStorage.getItem('ch_char')) as CharacterId) || 'alien');
  const valid = nick.trim().length >= 2;
  const go = () => {
    if (!valid) return;
    try { localStorage.setItem('ch_nick', nick.trim()); localStorage.setItem('ch_char', char); } catch {}
    onEnter(nick.trim().slice(0, 18), char);
  };
  return (
    <div className="lobby">
      <div className="lobby-card">
        <div className="tag">BUILDERS HUB · MVP</div>
        <h1>Entre na cidade.</h1>
        <p className="muted">Uma cidade cyberpunk pra builders se encontrarem, conversarem e trocarem ideia de produto. Escolha um nick e um personagem.</p>
        <label>Seu nick</label>
        <input autoFocus maxLength={18} value={nick} placeholder="ex: bruno.dev" onChange={(e) => setNick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
        <label>Personagem</label>
        <div className="chars">
          {CHARACTERS.map((c) => (
            <button key={c.id} className={'char' + (c.id === char ? ' on' : '')} onClick={() => setChar(c.id)} style={{ ['--c' as string]: c.primary, ['--a' as string]: c.accent }}>
              <span className="dot" />
              <b>{c.name}</b>
              <small>{c.desc}</small>
            </button>
          ))}
        </div>
        <button className="enter" disabled={!valid} onClick={go}>Entrar na cidade →</button>
        <p className="tiny">
          {mode === 'local' ? 'Modo local: o multiplayer funciona só entre abas deste navegador.' : 'Online: todo mundo que abrir este link entra na mesma cidade, conectado direto entre si.'}
        </p>
      </div>
    </div>
  );
}
