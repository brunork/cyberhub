# Builders Hub — cidade cyberpunk multiplayer (MVP)

Mundo 3D no navegador: cada pessoa entra com um nick e um personagem, anda por uma cidade cyberpunk de ~550 m e conversa por texto, áudio e vídeo com quem estiver perto.

**Stack:** Next.js 15 (App Router) · React 19 · three.js + @react-three/fiber/drei/postprocessing · zustand · Supabase Realtime · WebRTC.

## Como funciona a rede

Cada usuário é um **peer**. Ao entrar, o navegador se anuncia na sala por relays públicos Nostr (via [Trystero](https://github.com/dmotz/trystero)). Esse é só o "aperto de mão" e vai criptografado. Daí em diante, cada par de usuários abre uma conexão WebRTC direta entre si, e por ela passam:

- presença (quem entrou e quem saiu)
- posição e animação (12 vezes por segundo em movimento)
- chat de texto
- áudio e vídeo

Não há servidor de jogo nem banco de dados, e não precisa de chave nenhuma para funcionar.

## Rodar local

```bash
npm install
npm run dev        # http://localhost:3000
```

Para simular duas pessoas na mesma máquina, abra uma janela normal e outra anônima, ou dois navegadores diferentes. Funciona também entre computadores e celulares diferentes.

## Deploy na Vercel

1. Suba o repo no GitHub e importe na Vercel (Framework: Next.js, sem configuração extra).
2. Não precisa de variável de ambiente para funcionar. As opcionais estão em `.env.example`:
   - `NEXT_PUBLIC_ROOM`: nome da sala. Troque para separar ambientes, por exemplo `cidade-staging`.
   - `NEXT_PUBLIC_TURN_*`: veja abaixo.
3. Câmera e microfone exigem HTTPS, que a Vercel já fornece. Em `localhost` também funciona.

### TURN (recomendado para produção)
O STUN padrão resolve a maioria das conexões. Em redes corporativas, alguns Wi-Fi públicos e no 4G com NAT simétrico, a conexão direta falha e a pessoa aparece "sozinha". Um TURN resolve isso. Opções: Cloudflare Realtime TURN, Metered.ca (tem plano free) ou coturn próprio.
```
NEXT_PUBLIC_TURN_URL=turn:seu.turn:3478
NEXT_PUBLIC_TURN_USERNAME=...
NEXT_PUBLIC_TURN_CREDENTIAL=...
```
Credencial de TURN fixa no front fica exposta. Para produção séria, gere credenciais temporárias numa API route.

### Transportes alternativos
`NEXT_PUBLIC_TRANSPORT=supabase` usa Supabase Realtime para presença, estado e chat, com a malha WebRTC própria (`lib/rtc.ts`) para mídia. Exige `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
`NEXT_PUBLIC_TRANSPORT=local` usa só abas do mesmo navegador, para desenvolver offline.

## Controles
- WASD / setas: andar · Shift: correr
- Arrastar o mouse: girar a câmera · Q/E: girar · Rodinha: zoom
- Enter: chat
- Mobile: joystick na tela
- Mic/câmera: botões no canto inferior direito. Você ouve quem está a até 35 m (o volume cai com a distância) e vê o vídeo de quem está a até 25 m.

## Estrutura
```
app/                 page (Game carregado só no client), layout, CSS
components/Game.tsx  liga transporte, store, WebRTC e a cena
components/world/    City (cidade procedural), Avatar, Players (local + remotos)
components/ui/       Lobby, Overlay (chat, HUD, minimapa, mídia, joystick)
lib/world.ts         layout da cidade (seed fixa), zonas, colisão
lib/p2p.ts           transporte P2P padrão (Trystero): presença, estado, chat e mídia
lib/transport.ts     interface comum + Supabase Realtime + BroadcastChannel
lib/rtc.ts           malha WebRTC própria (usada no modo supabase)
lib/store.ts         estado global (zustand)
```

## Limites do MVP e próximos passos
- **Malha completa:** cada pessoa se conecta a todas as outras da sala. Para chat e posição, isso vai bem até umas 30 a 40 pessoas. Áudio e vídeo pesam mais: acima de umas 8 pessoas falando ao mesmo tempo, a banda de upload de cada uma vira o gargalo. Próximos passos, em ordem:
  1. mandar mídia só para quem está perto (a distância já é calculada);
  2. ligar o plugin `scale()` do Trystero para salas grandes;
  3. mover a mídia para um SFU (LiveKit), mantendo a posição em P2P.
- **Relays públicos:** a descoberta depende de relays Nostr de terceiros. Se algum cair, o Trystero usa os outros. Para controle total, dá para apontar para um relay próprio.
- **Sem auth e sem persistência:** o nick é livre e nada fica salvo. Para produção: login, perfil, moderação do chat e banimento (o Trystero tem o plugin `roles()`).
- **Posição confiada ao cliente:** cada peer só consegue mover o próprio avatar (as mensagens são amarradas à conexão de quem envia), mas não há validação física. Serve para um ambiente social, não para jogo competitivo.
- **Avatares primitivos:** troque por GLB (Ready Player Me ou modelos próprios) em `Avatar.tsx`.
