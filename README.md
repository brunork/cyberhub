# Builders Hub — cidade cyberpunk multiplayer (MVP)

Mundo 3D no navegador para uma comunidade de SaaS builders: cada pessoa entra com um nick e um avatar, anda por uma Neo-Califórnia cyberpunk de ~550 m ao pôr do sol e conversa por texto, áudio e vídeo com quem estiver perto.

## Espaços

| Espaço | O que tem |
|---|---|
| Praça do Launch (centro) | holograma de foguete, painel de lançamentos do dia com votos e letreiro rolante |
| Café Commit | **dá pra entrar:** balcão com banquetas, mesas redondas, sofás, cardápio em tela; pátio com guarda-sóis |
| Coworking Monorepo | **dá pra entrar:** ilhas de mesas com monitores de código, copa, sala de reunião de vidro, cabines de telefone, neon "SHIP > PERFECT"; praça com bancos e bicicletário |
| A Garagem | casa de subúrbio com garagem aberta: bancada, monitores, lousa, rack e sofá |
| Arena Demo Day | palco elevado, telão com slides, arquibancada em degraus (dá pra subir) |
| Feira de SaaS | 9 barracas de produtos da comunidade, varal de luzes |
| Hacker House | **dá pra entrar:** sala, cozinha, mesas de trabalho e beliches; piscina, deck, espreguiçadeiras e fogueira |
| AI Labs | **dá pra entrar:** recepção, mesas com dois monitores, telão com a curva de loss, sala de servidores atrás do vidro; rede neural holográfica |
| Parque das Palmeiras | lago, pufes, mesas de piquenique e food truck |
| Orla & Pier do Deploy | praia, guarda-sóis, vôlei, salva-vidas, pier caminhável com roda-gigante |
| Downtown SoMa / Sand Hill · VC Row | torres neon a leste; campus baixos de VC a noroeste |

Prédios, fachadas e ruas usam o kit modular **Downtown City MegaKit** (Quaternius, CC0): janelas, vitrines, cornijas, colunas, ar-condicionado, calçadas com meio-fio, frades e floreiras. Cada peça vira um `InstancedMesh` (`components/world/Modular.tsx`), e só os quarteirões perto da câmera recebem as peças; de longe, cada prédio é uma caixa com shader de janelas. Céu, mar, palmeiras, letreiros e os marcos continuam gerados em código. A geometria que colide ou tem altura (palco, pier) fica em `SITE`, em `lib/world.ts`; `components/world/Landmarks.tsx` desenha a partir dela. As faixas de pedestre e as linhas de pista também são peças do kit.

### Interiores
Café, Coworking, AI Labs e Hacker House têm o térreo aberto: pé-direito duplo, vitrine de vidro e uma porta de correr de 4 m que abre quando alguém chega perto. A planta de cada sala (mobília, vidros, telas, luminárias) fica em `lib/interiors.ts`, em coordenadas locais. A partir dela, `lib/world.ts` gera as paredes com o vão da porta, a colisão da mobília e os assentos (`ROOMS`, `SEATS`), e `components/world/Interiors.tsx` desenha a sala com a mobília do **Furniture Kit** (Kenney, CC0) instanciada. Cada sala tem uma luz própria, que só acende com o jogador a até 70 m, e o miolo some quando a câmera está a mais de 130 m. Dentro da sala, a câmera não atravessa as paredes.

Perto de uma cadeira, banqueta ou sofá livre, aparece **F · sentar**; **1** dança. A ação viaja no estado como o campo opcional `act` (`sit`/`dance`/`ride`), junto com a altura, e clientes antigos ignoram valores que não conhecem.

### Patinetes
Há 18 estações de patinete elétrico nas calçadas (`DOCKS` em `lib/world.ts`), uma em cada marco e outras pelo caminho. Perto de uma, **F** pega um patinete; **F** de novo devolve (ele volta para a frota e some), e entrar num salão também devolve. O patinete acelera até 11 m/s (15 com Shift), faz curva com raio, freia com o comando para trás e inclina nas curvas. O avatar usa o clipe `ride` (tronco e braços do `Driving_Loop` da Universal Animation Library, pernas paradas em pé), e uma IK de dois ossos põe as mãos nas manoplas e os pés na prancha, para qualquer corpo. O patinete é feito em código (`components/world/Scooter.tsx`); os das estações são instanciados.

### Colisão
Os sólidos são caixas (que podem estar giradas) e círculos, guardados numa grade de 8 m (`resolveCollision` em `lib/world.ts`). Prédios, salas, palmeiras, postes e estações são fixos ali. O resto é registrado por quem desenha: `<Solid>` (`components/world/Solid.tsx`) mede o próprio desenho e vira uma caixa no referencial do objeto (bancos, mesas, pufes, espreguiçadeiras, postes de varal...), e `Modular.tsx` registra frades, floreiras e colunas de canto pelo contorno real da peça do kit. O movimento anda em passos de até 25 cm, então nem o patinete atravessa parede fina.

## Avatares

Personagens com rig humanoide completo (**Universal Base Characters**, Quaternius, CC0), 2 corpos e 8 cabelos/barbas, animados pela **Universal Animation Library**: parado, falando, andando, trotando, correndo, sentado, dançando e de patinete. O clipe é escolhido e acelerado conforme a velocidade real do avatar, então os pés não deslizam. Cada um dos 7 arquétipos (Founder, Indie Hacker, Hacker, Designer, Ciborgue, Agente IA, Alien) veste uma roupa própria, pintada por shader sobre o corpo (colete puffer, moletom, capuz com visor, jaqueta aberta, braço cromado, androide com juntas neon) e com acessórios presos aos ossos (óculos, mochila, antenas). Há 6 tons de pele/acabamento e 6 cores de roupa, com preview 3D no lobby. O shader também afina braços, coxas e tronco do corpo base, para uma silhueta menos atarracada.

## Lobby e carregamento
A página de entrada (`components/ui/Lobby.tsx`) apresenta a cidade e os lugares para visitar, com artes em `public/art/` (WebP, ~300 KB no total), e monta o avatar com preview 3D giratório. Os modelos já começam a baixar enquanto a pessoa escolhe o visual, e uma barra mostra o progresso. Depois de **Entrar**, `components/ui/Loading.tsx` cobre a tela com o progresso e dicas até a cena estar pronta, e some com fade.

O visual viaja na rede como um código curto no campo `char` (`founder.2.4.0.5`: arquétipo, pele, cor, corpo, cabelo), então o protocolo não mudou. Códigos antigos ou inválidos caem num visual padrão (`parseLook` em `lib/characters.ts`).

### Modelos 3D
Os GLBs ficam em `public/models/` (~7 MB no total, carregados em paralelo com o lobby: animações 2,6 MB, kit da cidade 2,5 MB, dois corpos 0,8 MB cada, mobília 0,35 MB) e saem de `scripts/build-assets.mjs`, que junta corpo e cabelos, filtra os clipes, escolhe as peças do kit e comprime tudo (texturas WebP, malhas meshopt). Para regerar, baixe as versões gratuitas [Standard] dos três packs em [quaternius.itch.io](https://quaternius.itch.io) e o [Furniture Kit](https://kenney.nl/assets/furniture-kit) da Kenney, extraia em `ubc/`, `ual/`, `city/` e `furn/` e rode `node scripts/build-assets.mjs <pasta>`. Créditos em `public/models/CREDITS.md`.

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
- F: sentar/levantar (perto de um assento) · pegar/devolver patinete (perto de uma estação ⚡) · 1: dançar
- De patinete: W acelera, A/D viram, S freia, Shift dá turbo
- Mobile: joystick e botões de ação (sentar, patinete) e dançar na tela
- Mic/câmera: botões no canto inferior direito. Você ouve quem está a até 35 m (o volume cai com a distância) e vê o vídeo de quem está a até 25 m.

### Mídia por proximidade
Quem fala só envia áudio e vídeo para quem está perto, o que poupa o upload de cada pessoa. A cada 0,4 s, cada navegador decide, peer a peer, o que mandar: áudio até 35 m, vídeo até 25 m. Começa a enviar 6 m antes de entrar no alcance, porque a negociação leva cerca de 1 s, e só para 14 m depois de sair, para não ficar ligando e desligando na borda. Junto vai um aviso do que está sendo enviado, e quem recebe só toca o que foi anunciado. A regra fica em `lib/proximity.ts` e vale para os dois modos de mídia: no P2P (Trystero) com `addStream`/`removeStream` por peer, na malha própria (`lib/rtc.ts`) com `replaceTrack`, que liga e desliga sem renegociar.

## Estrutura
```
app/                 page (Game carregado só no client), layout, CSS
components/Game.tsx  liga transporte, store, WebRTC e a cena
components/world/    City (céu, mar, prédios, palmeiras), Modular (fachadas e ruas do kit), Landmarks (espaços), Interiors (salas),
                     Scooter (patinete e estações), Solid (colisão do mobiliário), Avatar, Players
public/models/       GLBs (personagens, animações, kit da cidade, mobília) e créditos
public/art/          artes do lobby
scripts/             build-assets.mjs: gera os GLBs a partir dos packs CC0
components/ui/       Lobby, Loading, Overlay (chat, HUD, minimapa, mídia, joystick)
lib/world.ts         layout da cidade (seed fixa), marcos, zonas, salas, assentos, colisão e altura do chão
lib/interiors.ts     planta de cada sala (mobília, vidros, telas)
lib/characters.ts    arquétipos, paletas e o código de visual do avatar
lib/p2p.ts           transporte P2P padrão (Trystero): presença, estado, chat e mídia
lib/transport.ts     interface comum + Supabase Realtime + BroadcastChannel
lib/rtc.ts           malha WebRTC própria (usada no modo supabase)
lib/store.ts         estado global (zustand)
```

## Limites do MVP e próximos passos
- **Malha completa:** cada pessoa se conecta a todas as outras da sala. Para chat e posição, isso vai bem até umas 30 a 40 pessoas. Áudio e vídeo só vão para quem está perto, então o limite agora é de pessoas falando na mesma roda (umas 8 com câmera), não na sala inteira. Próximos passos, em ordem:
  1. ~~mandar mídia só para quem está perto~~ (feito, veja "Mídia por proximidade");
  2. ligar o plugin `scale()` do Trystero para salas grandes;
  3. mover a mídia para um SFU (LiveKit), mantendo a posição em P2P.
- **Relays públicos:** a descoberta depende de relays Nostr de terceiros. Se algum cair, o Trystero usa os outros. Para controle total, dá para apontar para um relay próprio.
- **Sem auth e sem persistência:** o nick é livre e nada fica salvo. Para produção: login, perfil, moderação do chat e banimento (o Trystero tem o plugin `roles()`).
- **Posição confiada ao cliente:** cada peer só consegue mover o próprio avatar (as mensagens são amarradas à conexão de quem envia), mas não há validação física. Serve para um ambiente social, não para jogo competitivo.
- **Roupas por shader:** as roupas são pintadas sobre o corpo base, sem malhas próprias. Para trajes com silhueta realmente diferente (sobretudo, saia), dá para somar malhas de roupa com rig ao mesmo esqueleto em `build-assets.mjs`.
- **Marcos ainda procedurais:** Arena, Feira e Pier seguem em primitivas, e a Garagem ainda não tem interior. Só o térreo das salas é acessível; os andares de cima são fachada.
- **Câmera:** dentro das salas ela não atravessa paredes; na rua, ainda pode entrar em prédios em ângulos fechados.
- **Mobile:** no celular só o quarteirão atual recebe as peças do kit; o desempenho em aparelhos fracos ainda não foi medido.
