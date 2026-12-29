# Fabricar Fighter

Jogo de luta 3D em arena, no navegador, com os devs da Fabricar: Andinho, Marcelão, Jailson, Cigarrão, Marcus, Tom, Rodolfo e Ed, cada um com os mesmos poderes de sempre. O Ed, analista de TI, come uma bolacha recheada e invoca o robô GLPI, que pega ele pelos pés e usa ele de espada (4 golpes de 7). Bonecos e arenas em WebGL próprio, sem bibliotecas. Tem suporte a controle (Gamepad API).

## Modos

- **Torre**: 6 lutas com dificuldade crescente e, no topo, o chefe **Bug de Produção** (uma cópia corrompida do seu lutador). Cada personagem tem um final próprio.
- **História, "A Sprint Infinita"**: 8 capítulos com diálogos e regras especiais (round curto, barra cheia, vida alterada, chefe).
- **Luta rápida** contra a CPU, **dois jogadores** no mesmo teclado e **treinamento**.
- **Cofre**: gaste Commits, a moeda do jogo, em arenas, paletas, fichas do RH e truques (Modo Turbo, Barra Cheia).
- **Visual**: escolha a paleta de cada lutador.

## Visual

- **Menus no tema "Forja"**: medalhão de engrenagem com o monograma FF, letreiro em metal, placas de ferro que acendem em brasa e uma arena 3D escura girando ao fundo, com brasas subindo.
- **Seleção de lutador**: grade de retratos em molduras de bronze no centro e os dois lutadores grandes sobre pedestais (fogo para o jogador 1, luz azul para o 2).
- **Bonecos**: luz de três pontos (contorno quente e frio), sombreamento mais suave, mistura de poses entre movimentos, golpes com antecipação e estalo no impacto, reação a golpe e queda animadas.

## Sistemas de luta

- **Arena 3D circular**: a câmera gira em volta da dupla. São 3 arenas: Escritório da Fábrica, Sala do Servidor e Praia do Tamboréu.
- **Passo lateral**: desvia de golpes retos e de projéteis. Golpes baixos e especiais acompanham o rival.
- **Combate aéreo**: depois de um lançador no chão, segure ↑ para pular atrás do rival.
- **Quebra-combo**: aperte o agarrão no meio do combo do rival. Gasta 34% da barra e só vale 2 vezes por partida (losangos ao lado da barra).
- **Perigos de arena**: arremesse o rival contra o rack, a cafeteira, o exaustor, o cabo, o mar ou a churrasqueira. Se zerar a vida, é **Nocaute de Arena**.
- **Fechamento**: no fim da luta, o perdedor fica tonto. Encadeie golpes antes que a barra acabe; o especial definitivo encerra com o fechamento cômico do personagem. A nota vai de *Entrega Parcial* a *Deploy Lendário* e rende Commits.

## Como jogar

| Ação | Jogador 1 | Jogador 2 |
|---|---|---|
| Mover / pular / agachar | W A S D | Setas |
| Socos (leve, médio, forte) | U I O | Num 4 5 6 |
| Chutes (leve, médio, forte) | J K L | Num 1 2 3 |
| Especiais 1 a 4 | Q E R F | Num 0 , + − |
| Agarrão / secundário / definitivo | H / Y / Espaço | Num 7 / 8 / 9 |
| Passo lateral (fundo / frente) | Z / X | Num / e Num * |
| Pausar | Esc | Esc |

No controle, o analógico direito faz o passo lateral (↑/↓) e os especiais 3 e 4 (←/→). Os comandos clássicos (meia-lua, quarto de lua, U+J, O+L…) também funcionam. Todas as teclas podem ser trocadas em **Controles**.

## Rodar localmente

Precisa só do Node 18 ou mais novo.

```bash
npm start                # gera dist/index.html e serve em http://localhost:3000 (escuta em todos os endereços, para o Windows enxergar)
# ou, sem npm:
node build.js && npx serve dist
```

Para testar sem navegador (lutas CPU x CPU em todas as arenas, chefe, regras e todas as telas):

```bash
npm test
```

O progresso (Commits, compras, Torre e História) fica no `localStorage` do navegador.

## Estrutura

```
src/
  00-core.js        constantes, utilitários, configurações
  01-audio.js       música e efeitos (WebAudio) + falas (Web Speech)
  02-input.js       teclado, controle, buffer e comandos (meia-lua etc.)
  03-characters.js  atributos, golpes e especiais de cada lutador
  04-animation.js   esqueleto, poses e desenho 2D
  04b-gl3d.js       renderizador 3D (WebGL) dos bonecos
  00b-save.js       progresso: Commits, compras, Torre e História
  05-collision.js   hitboxes, hurtboxes e pushboxes
  05c-arena.js      arenas 3D circulares, eixo da luta e perigos
  06-fx.js          partículas e câmera
  07-fighter.js     máquina de estados do lutador
  08-combat.js      acertos, defesa, combos, dano
  09-specials.js    Cladiio, Uber (Marcelão + Vitor), Tester Culposo, Gaiola de Fumaça, Rolamento, Chicote, Tamboréu, Chamado no GLPI (Ed + robô)
  10-ai.js          CPU
  11-stage.js       cenário Fabricar Arena
  12-ui.js          HUD
  13-rounds.js      rounds, tempo e vencedor
  13b-finisher.js   Fechamento (finalizador em cadeia)
  14-battle.js      partida
  14b-theme.js      tema Forja dos menus (fundo, emblema, placas, molduras)
  15-scenes.js      menus, seleção, VS, resultado
  15b-modes.js      arena, Torre, História, Cofre e Visual
  16-main.js        laço principal (60 Hz fixo)
tests/            teste de fumaça (lutas) e das telas, sem navegador
template.html       página base
build.js            gera dist/index.html
```

## Publicação

Todo push na branch `main` gera o jogo e publica no GitHub Pages pelo workflow em `.github/workflows/pages.yml`.
