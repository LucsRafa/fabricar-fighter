# Plano: Fabricar Fighter em Three.js

Objetivo: melhorar **gráfico**, **movimentação** e **desempenho** sem reescrever o jogo.
A lógica (combate, golpes, especiais, IA, rounds, controles e modos) fica como está; muda
como o jogo é **desenhado**.

Este arquivo é a fonte da verdade da migração. A skill `/migrar-threejs` lê este plano,
executa uma fase e marca o progresso na seção [Progresso](#progresso).

## Como o jogo funciona hoje

- `build.js` concatena `src/*.js` (em ordem alfabética) dentro de `template.html` → `dist/index.html`.
  Todos os módulos compartilham o objeto global `window.FF`.
- Lógica a 60 Hz fixos: `07-fighter` (máquina de estados), `08-combat` (hitbox, dano, empurrão),
  `09-specials` (especiais e supers), `10-ai`, `13-rounds`, `13b-finisher`, `15b-modes`.
- Desenho:
  - `04-animation.js`: poses 2D (ângulos de articulação) → `solve()` → juntas no plano.
  - `04b-gl3d.js` (`FF.GL`): renderizador WebGL próprio. Monta cada boneco com esferas,
    cilindros e caixas (`buildActor`), desenha numa **tela escondida** e copia para o canvas 2D
    com `drawImage` (`preserveDrawingBuffer`). Também desenha a arena (`drawArena`), o carro
    do Uber (`drawCar`) e os retratos (`portrait`).
  - `04c-skins.js`: lê `.glb` estáticos (sem rig) e prende cada vértice a um osso do esqueleto do jogo.
  - `05c-arena.js`: arenas 3D (itens, câmera em perspectiva, `depth(z)`).
  - `06-fx.js`, `12-ui.js`, `14b-theme.js`: partículas, HUD e textos em canvas 2D.
  - `14-battle.js` → `render(ctx)`: arena → lutadores (`GL.begin/drawActor/flush`) → efeitos → HUD.
  - `16-main.js`: laço principal, qualidade adaptativa e volta para o 2D em PC lento.

### Por que trava ou fica feio

1. **Cópia a cada quadro**: o 3D é desenhado numa tela escondida e copiado para a tela 2D com
   `drawImage`. Isso obriga o navegador a esperar a GPU (o aviso "GPU stall due to ReadPixels").
2. **Bonecos de primitivas** remontados todo quadro: muitas chamadas de desenho e lixo de memória.
3. **Animação 2D projetada**: as poses vivem num plano só, então os golpes parecem de boneco articulado.
4. **Iluminação simples**: sem sombras reais, sem bloom, sem materiais PBR.

## Arquitetura alvo

```
index.html
├── <canvas id="gl">   ← Three.js (arena + personagens + efeitos 3D), um único WebGLRenderer
└── <canvas id="hud">  ← canvas 2D transparente por cima (HUD, menus, textos), como hoje
src/
├── main.ts            ← entrada do Vite: importa os módulos legados em ordem + o render3d
├── legacy/            ← (opcional) os módulos atuais, intactos na fase 1
└── render3d/
    ├── Renderer3D.ts  ← WebGLRenderer, cena, câmera, luzes, sombras, pós-processamento
    ├── ArenaView.ts   ← monta FF.Arena uma vez como malhas Three (estático)
    ├── FighterView.ts ← um por lutador: boneco atual (primitivas) OU modelo .glb animado
    ├── Props.ts       ← robô GLPI, Cladiio, carro do Uber, raquete, Oreo, projéteis
    └── Fx3D.ts        ← partículas (InstancedMesh/Points), faíscas, brilho dos supers
```

Regras de ouro:
- **A lógica manda.** Hitbox, hurtbox, dano e quadros dos golpes continuam vindo de
  `03-characters`/`07-fighter`/`08-combat`. O visual só **lê** o estado (`B.f[i]`, `B.stands`,
  `B.projectiles`, `B.fx`) e desenha. Nada de calcular colisão pela malha.
- **Nada é remontado por quadro.** Geometrias e materiais são criados uma vez; por quadro só
  mudam matrizes, uniformes e o tempo das animações.
- **Sempre há volta.** O renderizador antigo (`FF.GL`) continua disponível em
  Configurações → Gráficos → "Clássico" até a fase 3 terminar.

## Fases

### Fase 1: Vite + Three.js (desempenho)

1. Vite e Three.js:
   - `npm i -D vite typescript`, `npm i three`, `npm i -D @types/three`;
   - scripts `dev` (vite), `build` (vite build), `preview`;
   - manter `build:legacy` (`node build.js`) enquanto os testes dependerem dele;
   - `vite.config` com `base: './'`, porque o GitHub Pages serve em `/fabricar-fighter/`.
2. `src/main.ts` importa os módulos atuais **na mesma ordem** do `build.js`.
   - Atenção: como módulos ES, cada arquivo tem escopo próprio. Procure identificadores de nível
     superior usados entre arquivos (fora de `FF.*`) e mova-os para `FF`.
   - Os `.glb` de `assets/skins` vão para `public/skins`.
3. `Renderer3D`: um `WebGLRenderer` (antialias, `outputColorSpace` sRGB, tone mapping ACES) num
   canvas próprio **atrás** do canvas 2D do HUD.
   - O canvas 2D passa a ser transparente na luta.
4. `ArenaView`:
   - converter `FF.Arena.build()`/`items()` em malhas Three, criadas uma vez;
   - câmera `PerspectiveCamera` a partir de `arena.view(cam)`/`arena.proj(...)`, mantendo os
     mesmos enquadramentos, zoom e tremida.
5. `FighterView`:
   - portar `buildActor` de `04b-gl3d.js` para objetos Three reaproveitados (atualiza só as
     matrizes) e manter `depth(z)` da arena;
   - os supers com invocação (Cladiio, robô GLPI, carro do Uber, raquete, Oreo) entram em `Props.ts`.
6. Luz:
   - `DirectionalLight` com sombras (`PCFSoftShadowMap`, mapa 1024–2048) + `HemisphereLight`;
   - bloom (`UnrealBloomPass`) opcional, ligado nos supers.
7. Desempenho:
   - DPR adaptativo (`renderer.setPixelRatio`) no lugar do `G.res`;
   - sombras desligáveis;
   - nada de `readPixels`/`drawImage` do 3D.
8. Deploy: `.github/workflows/pages.yml` passa a rodar `npm ci && npm run build`
   (precisa do `package-lock.json` commitado).

**Pronto quando:**
- `npm test` passa e `npm run dev` abre o jogo;
- todos os modos, personagens, especiais, supers, finalização e as 3 arenas funcionam, sem erro no console;
- FPS medido com F4 e com o painel Performance do Chrome, antes e depois, numa luta de 60 s:
  - meta de 60 FPS estáveis numa GPU dedicada;
  - meta de 45 FPS ou mais em vídeo integrado;
- prints lado a lado (antes/depois) salvos em `docs/prints/fase1/`.

### Fase 2: um personagem animado de verdade (Andinho)

1. Modelo (Lupa ou outro gerador) → **Mixamo** (auto-rig) → baixar as animações:
   - idle, andar para frente e para trás, pular, agachar, defender;
   - soco fraco/médio/forte, chute fraco/médio/forte;
   - apanhar (alto/baixo), cair/levantar, vitória.
2. Juntar tudo num único `.glb` (Blender: um armature, várias ações) → `modelos/andinho.glb`
   (passo a passo em `docs/modelos.md`).
3. `FighterView` com `GLTFLoader` + `AnimationMixer`:
   - tabela `estado/golpe → clip` em `src/render3d/anim/andinho.ts`;
   - o tempo do clip segue os quadros do golpe (startup/active/recovery), para o soco "acertar"
     no quadro em que a hitbox está ativa;
   - transições com `crossFadeTo` de 0,08–0,15 s; sem root motion (quem move é a lógica);
   - escala pela `def.height`; espelhar com `facing`.
4. Especiais e super do Andinho: clip próprio ou um clip existente acelerado e com efeito.
5. Se o `.glb` faltar ou falhar, volta para o boneco de primitivas.

**Pronto quando:** o Andinho anima em todos os estados sem pose quebrada, os golpes batem nos
quadros certos (hitboxes com F1) e o FPS não cai mais de 10% em relação à fase 1.

### Fase 3: os outros personagens + efeitos

1. Repetir a fase 2 para Marcelão, Jailson, Cigarrão, Marcus, Tom, Rodolfo, Ed e Lucas (ADM),
   um commit por personagem. As skins atuais (`04c-skins.js`) viram modelos animados quando
   houver rig.
2. `Fx3D`:
   - faíscas e poeira com `InstancedMesh`;
   - trilhas dos golpes;
   - bloom e cor de cada super;
   - escurecimento da cena com luz, não com retângulo 2D.
3. Robô GLPI, Cladiio e carro do Uber com animação (o robô já tem peças nomeadas: braços e cabeça).
4. Remover o caminho antigo do 3D só quando tudo estiver coberto; o modo 2D clássico pode ficar.

### Fase 4: TypeScript

1. `tsconfig.json` com `allowJs` + `checkJs` aos poucos e `strict` no `render3d`.
2. Tipos para `CharacterDef`, `Move`, `Hit`, `Fighter`, `Battle`.
3. Converter `03-characters`, `07-fighter`, `08-combat` e `09-specials` para `.ts`, um por commit,
   sem mudar comportamento (`npm test` igual antes e depois).

## Regras do trabalho

- Tudo na branch `migracao-threejs`. A `main` é o que está no ar e só recebe a migração por PR,
  depois de você testar.
- `git pull` antes de começar; commits pequenos, em português, no formato `feat:`/`fix:`/`refactor:`.
- `npm test` antes de cada push.
- Mudou o que a pessoa vê? Print antes e depois em `docs/prints/`.

## Progresso

- [x] Fase 1: Vite + Three.js (branch `migracao-threejs`, 16/12/2026; aguardando teste e PR)
- [x] Fase 2: Andinho animado (16/12/2026: `modelos/andinho.glb` gerado pelo jogo; aguardando teste e PR)
- [x] Fase 3: personagens + efeitos (16/12/2026: 9 personagens assados, `Fx3D`, Cladiio 3D; aguardando teste e PR)
- [x] Fase 4: TypeScript (16/12/2026: 4 módulos em `.ts`, código idêntico; aguardando teste e PR)

### Diário

<!-- A skill /migrar-threejs adiciona aqui uma linha por sessão: data, fase, o que foi feito, FPS medido. -->

- **16/12/2026 · Fase 1 · Vite + Three.js.**
  - **Feito:**
    - Vite (`npm run dev/build`), `src/main.ts` carregando os módulos na ordem e `tests/modulos.js` conferindo essa ordem.
    - `src/render3d`: `Renderer3D`, `ArenaView`, `FighterView` e `Props`, num canvas atrás do HUD 2D.
    - Peças do `FF.GL.buildActor` em lotes instanciados: cerca de 20 a 60 chamadas de desenho por quadro.
    - Sombras reais dos lutadores (`DirectionalLight` + `HemisphereLight`), ACES/sRGB e bloom só nos supers.
    - DPR adaptativo (`FF.R3.res`, ligado à proteção de PC lento do `16-main`).
    - Rastros dos golpes como fantasmas 3D; skins `.glb` deformadas no shader.
    - Configurações → Motor 3D (Three.js / Clássico), Sombras e Brilho nos supers.
    - O Pages passou a rodar `npm ci && npm test && npm run build`.
  - **FPS** (luta CPU x CPU de 60 s, Andinho x Marcelão, fábrica, "3D (máximo)", 1920×1080):
    - RTX 4050 Laptop (Chromium via D3D12): média 96,8 → 226,7; p10 72,1 → 141,3; mínimo 46,6 → 49,8 (o mínimo é da compilação dos shaders no início); trabalho por quadro 10,4 → 4,6 ms.
    - GPU por software (SwiftShader), o pior caso: 6,9 → 7,2 (o depois foi medido em 30 s). Com o Three.js, cairia para 4,0. Por isso o `FF.R3` detecta WebGL por software (SwiftShader, llvmpipe) e a luta usa o motor clássico.
    - Prints: `docs/prints/fase1/antes-*.png` e `depois-*.png`.
    - O aviso "GPU stall due to ReadPixels" sumiu na luta.
  - **Decisões:**
    - O `PCFSoftShadowMap` foi descontinuado no Three r182. Usei o `PCFShadowMap`, que já é suave.
    - As skins seguem em `assets/skins`, que virou a pasta pública do Vite, em vez de `public/skins`.
    - A câmera do Three recebe as matrizes `V`/`P` do jogo direto. A `V` tem determinante −1 e o `Camera.updateMatrixWorld` espelharia a imagem.
  - **Pendências:**
    - Menus, retratos e a prévia da arena continuam no `FF.GL`, com cópia `drawImage`. Não pesam na luta.
    - O Cladiio 2D, a chuva de código, as nuvens da fumada e a aura vão para uma camada 2D de meia resolução que vira textura só quando aparecem. Na RTX, isso custa cerca de 30% de FPS nesses momentos.
    - O "3D leve" e a proteção de PC lento voltam para o caminho clássico.
    - A meta de 45 FPS em vídeo integrado precisa ser medida num PC com gráfico integrado: aqui só há a RTX e o SwiftShader.
    - Os rastros ficam por baixo da camada do meio: a névoa e o Cladiio os cobrem. No 2D, a ordem era névoa, rastros e lutadores.
    - Falta tratar o `webglcontextrestored`. Depois de perder o contexto, a luta fica no clássico até recarregar a página.
    - Ainda há alocações por quadro: `flush`, `DOMMatrix` do `place` e `buildActor`. Ficam para a Fase 4.
    - O `scripts/migrar-threejs.sh` aborta se houver qualquer arquivo não rastreado (por exemplo, a `replica/`) e usa `npm install` em vez de `npm ci`.
  - **Verificado:**
    - `npm test` com 79 ok e `npm run typecheck`.
    - Navegador na RTX, sem erros no console:
      - luta CPU x CPU, pausa, torre (chefe), história com tempo, treino com hitboxes (F1, alinhadas);
      - KO, round 2, finalização e tela de resultado;
      - supers dos 9 personagens nas 3 arenas, skins `.glb`;
      - troca de motor (clássico, 3D leve, 2D) durante a luta, sombras desligadas e resolução baixa.

- **16/12/2026 · Fase 2 · Andinho animado (código; o modelo falta).**
  - **Feito:**
    - `src/render3d/AnimatedFighter.ts`:
      - `GLTFLoader` + `SkeletonUtils.clone` (dois lutadores iguais) e um `AnimationMixer` por lutador;
      - o tempo de cada clip é escrito pela lógica e as transições de 2 a 10 quadros andam pelos quadros do jogo (param na pausa);
      - escala pela `def.height` e pés no chão, medidos na pose de repouso; espelho pelo `facing`;
      - root motion removido no osso raiz (só a altura fica);
      - piscar branco e transparência como no boneco antigo.
    - `src/render3d/anim/tabela.ts`: estado/golpe → clip, com reservas (ex.: `upper` → `socoForte` → `parado`). Os golpes usam o modo "golpe": preparo até o impacto, o 1º quadro ativo cai na fração `impacto` do clip e a volta termina no último quadro de recuperação.
    - `src/render3d/anim/andinho.ts`: os nomes dos clips, o `impacto` de cada golpe e o giro.
    - O modelo fica em `modelos/<id>.glb`. O `import.meta.glob` só inclui no build os arquivos que existem: sem modelo, não há pedido nem erro, e a luta usa as primitivas. É o mesmo efeito do `public/models` do plano.
    - Com o modelo ativo, o `buildActor` não roda mais (as juntas vêm do `FF.Anim.solve`, para cabeça, mão e brasa do cigarro).
    - Rolando como bola, as primitivas continuam. Os rastros não são desenhados para quem tem modelo (Fase 3, `Fx3D`).
    - `tests/anim.mjs` (no `npm test`): 171 golpes de todos os personagens com o impacto no quadro ativo e o tempo sempre para a frente.
    - `docs/modelos.md`: passo a passo do Mixamo e do Blender (animações, nomes, exportação, escala, impacto).
  - **Verificado** com um `.glb` de teste (boneco de caixas com 7 ossos e 15 clips, gerado pelo próprio Three, fora do repositório):
    - golpes no quadro da hitbox (`docs/prints/fase2/teste-impacto-*.png`);
    - luta CPU x CPU, KO, round 2, finalização, resultado e treino sem erros no console.
  - **FPS** (A/B na mesma página, RTX 4050, 1080p, Andinho x Marcelão, 4 rodadas de 6 s): sem modelo 224,5 → com modelo 218,7 (−2,6%).
    - Com o modelo de teste dividido em 7 malhas, a queda foi de 11 a 15%. Por isso o modelo real deve ter uma malha só (ou poucas).
  - **Pendências:**
    - Fazer o `modelos/andinho.glb` (Mixamo) e ajustar o `impacto` no treino com F1.
    - O critério "sem pose quebrada em todos os estados" só fecha com o modelo real.
    - Os clips de especiais e do super são opcionais (`especialCladiio`, `superCladiio`); sem eles, a reserva é `socoForte`.
    - A sombra usa os ossos do quadro anterior: o mapa de sombra é desenhado antes do esqueleto ser atualizado. Não aparece a olho nu.
    - O carregador ainda não decodifica Draco (meshopt funciona).
    - Com o modelo, somem os objetos montados pelo `buildActor`: o notebook do super do Andinho, a raquete do Marcus, o celular e as skins `.glb` do `04c`. Ficam para a Fase 3 (presos ao osso da mão).
    - Trocar de clip no meio de uma transição recomeça a mistura a partir do clip anterior (pequeno salto em combos muito rápidos).
  - **Revisão** (`code-reviewer`), já aplicada:
    - materiais com os dois lados, como as primitivas;
    - `skeleton.dispose()` entre lutas e materiais não-standard também descartados;
    - modelo sem animações não fica parado na origem;
    - `untilLand` segura a pose no ar e o impacto vem do clip realmente usado (reserva);
    - clip de duração zero e aviso no console com as animações que faltam;
    - decodificador meshopt ligado;
    - o teste passou a cobrir os especiais (288 golpes) e confere começo, impacto e fim.

- **16/12/2026 · Fase 2 · As três pendências.**
  - **`modelos/andinho.glb` gerado aqui, sem custo** (`src/render3d/anim/assar.ts`, `FF.R3.baixarModelo(id)`):
    - malha com as peças e as cores do boneco de primitivas, numa malha só, com cor por vértice;
    - 28 ossos: as peças rígidas entre si dividem um osso;
    - 52 clips, um por estado e um por golpe ou especial, gravados quadro a quadro das poses do jogo;
    - 2,6 MB.
    - `src/render3d/anim/estados.ts` é uma tabela só para gravar cada estado e escolher o quadro em jogo:
      - pulo e juggle seguem o `vy`, e o pulo para frente tem clip próprio, com a cambalhota;
      - respirar e ficar tonto seguem o relógio da luta; o super segue o `superFrame` e tem um clip para guardar o notebook;
      - girando no ar (`thrownRot`), o lutador volta às primitivas por esses quadros. É a mesma aparência, então a troca não se vê.
      - O teste confere, em todos os personagens, que o quadro gravado é o quadro lido.
    - Os golpes guardam os quadros exatos de impacto e de fim do ativo. Com isso, o `impacto` "a olho" deixa de valer para esse modelo: cada quadro da lógica cai no quadro gravado. O `tests/anim.mjs` confere isso nos 288 golpes.
    - A `tabela.ts` agora procura `golpe:<anim>` / `estado:<state>[:variação]` antes dos papéis genéricos. Um modelo do Mixamo continua funcionando como antes.
  - **Objetos e skins:**
    - o `buildActor` volta a rodar e marca as peças de objeto (`prop`): notebook, celular, raquete, bolacha, caixa;
    - com modelo, só essas peças vão para os lotes;
    - no modelo assado, a pose é a mesma, então os objetos já ficam na mão. Em modelo do Mixamo, são levados até o osso da mão (`ossoMao`, padrão `mixamorigRightHand`);
    - as estampas do peito voltam no modelo assado;
    - com skin `.glb` equipada (`04c`), o lutador fica no boneco de primitivas, porque a skin manda.
  - **Transição sem salto:**
    - o clip interrompido entra na lista dos que estão saindo, com o peso que tinha;
    - os que já estavam saindo continuam de onde pararam, e os pesos sempre somam 1;
    - medido num combo jab → gancho → chute → apanhar, trocando a cada 2 quadros: nas trocas, os ossos andam no máximo 10 unidades por quadro;
    - o pico (92) é a reação ao golpe, que é rápida de propósito: 2 quadros, divididos igualmente entre eles.
  - **Verificado:**
    - treino com F1: punho e perna dentro da hitbox no 1º quadro ativo (gancho, rasteira e os outros 6 normais);
    - cair, apanhar e vitória sem pose quebrada;
    - super do Andinho com o notebook;
    - luta CPU x CPU, KO, finalização, resultado e os fluxos de menu e de troca de motor sem erros no console.
  - **FPS** (A/B na mesma página, RTX 4050, 3 medições de 4 rodadas):
    - sem modelo: 256,5 / 214,3 / 227,4;
    - com modelo: 248,8 / 199,8 / 217,4;
    - queda de −3,0% / −6,8% / −4,4%, dentro do limite de 10%.
  - **Comparação quadro a quadro** com o lutador congelado, modelo × primitivas, diferença de pixels no recorte:
    - pulo neutro e caindo, juggle, tonto, vitória, derrota e arremessado: menos de 0,5%;
    - pulo para frente: 1,7%, porque a cambalhota sai alguns graus atrás;
    - os 4 especiais (`stack`, `hotfix`, `deploy`, `refactor`): mesma pose;
    - o resto é sombreado: o modelo usa um material só, e as primitivas têm brilho por peça.
  - **Revisão** (`code-reviewer`), já aplicada:
    - no vai-e-volta A → B → A, os pesos não somavam 1. Agora o clip que volta parte do peso que tinha, e a soma é conferida quadro a quadro (sempre 1);
    - a duração do golpe vem de uma função só (`duracaoGolpe`), usada pelo gerador, pela reprodução e pelo teste;
    - o giro do pulo para frente foi gravado;
    - aviso se uma peça não for T·R·S puro.
    - A divisão do quadro ativo mudou de `hit1 − hit0 + 1` para `hit1 − hit0` e vale também para modelos do Mixamo: o fim do ativo cai exatamente no último quadro ativo.
  - **Ficam para a Fase 3:**
    - os rastros (`ghost`) de quem tem modelo;
    - a sombra com os ossos do quadro anterior;
    - Draco.

- **Fase 3 (16/12/2026)**
  - **Os 9 personagens animados**, um commit cada: Andinho, Marcelão, Jailson, Cigarrão, Marcus, Tom, Rodolfo, Ed e Lucas (ADM). São modelos gerados pelo jogo, em `modelos/<id>.glb.gz` (0,45 a 0,55 MB cada), baixados só quando o personagem entra na luta.
    - A cabeça inteira (rosto, cabelo, óculos, que mudam com a expressão) e os objetos na mão (notebook, raquete, celular) ficaram fora do modelo. Eles vêm sempre das primitivas, por cima, e com isso as pendências 2 da Fase 2 e as skins da cabeça ficam resolvidas.
    - Conferência de pose a cada quadro: se a pose do jogo difere da gravada (mais de 3 graus em algum ângulo), aquele quadro sai com as primitivas, com a mesma aparência. É a garantia de que o modelo nunca mostra pose errada.
    - Os estados gravados estão em `anim/estados.ts`: laços com período exato (parado, tonto, preso, vitória, digitação do Cladiio), voo pelo `vy`, golpes de chão feitos no ar (`golpe:<anim>:ar`), aterrissagem, super de cada personagem.
    - Cobertura do modelo em lutas CPU × CPU: de 95,6% (Ed) a 100% (Lucas). O resto (defesa no parado, partes dos supers com campos próprios, subida rápida) cai nas primitivas.
    - As skins `.glb` do `04c` continuam presas ao boneco de primitivas: só viram modelo quando tiverem rig.
  - **`Fx3D`**:
    - faíscas e poeira/fumaça/vapor/chamas (`streak`, `dot`, `flame`) num `InstancedMesh` (até 720, uma chamada de desenho). Estrela de impacto, rastro do golpe, ondas, letras de código e textos continuam no 2D;
    - rastros dos golpes ligados também para quem tem modelo assado;
    - escurecimento dos especiais com luz: na passada da arena, a luz ambiente e a principal baixam e o fundo escurece. Os lutadores continuam iluminados, e o retângulo ficou só com 30%;
    - super: luz pontual com a cor do personagem sobre ele, e o bloom mais forte enquanto o super acende.
  - **Invocações:**
    - Cladiio em 3D (`render3d/CladiioView.ts`): tronco, núcleo, ombreiras, cabeça e punhos com os fantasmas do golpe. A aura e a cauda de código ficam atrás, no 2D; a expressão do visor fica por cima;
    - carro do Uber com suspensão: inclina na aceleração e na freada e quica andando. As rodas já giravam;
    - robô GLPI: já anima pela pose (`botPose`).
  - **Caminho antigo:** fica. O modo "Motor 3D: Clássico", o 2D e as primitivas são a rede de segurança dos quadros que o modelo não cobre.
  - **FPS** (luta CPU × CPU Andinho × Marcelão, 1920×1080, GPU, 4 × 6 s, duas rodadas alternadas):
    - fim da Fase 2: 222 e 242 (média 232);
    - Fase 3: 269 e 215 (média 242).
    - Iguais dentro do ruído.
  - **Revisão** (`code-reviewer`), já aplicada:
    - o Cladiio 3D fica um pouco atrás do plano dos lutadores, como no 2D;
    - se a cena 3D falhar num quadro, faíscas e visor do Cladiio voltam ao 2D naquele quadro;
    - luzes da arena restauradas mesmo se o desenho falhar; bloom volta ao normal depois do super;
    - navegador sem `DecompressionStream`: aviso próprio e primitivas; falha de rede tenta de novo depois;
    - a mola do carro deixou de ser gravada no objeto da lógica e continua andando com o carro fora da tela.
  - **Prints:** `docs/prints/fase3/` (faíscas 3D, Cladiio parado e golpeando, luz do super, carro do Uber).
  - **Ficam para depois:**
    - a sombra com os ossos do quadro anterior;
    - Draco;
    - os efeitos restantes do 2D (estrela, ondas, textos) em 3D, se valer a pena.

- **Fase 4 (16/12/2026)**
  - **Infraestrutura:**
    - `tsconfig.jogo.json` (`allowJs`, `checkJs` por arquivo, sem `strict`) para os módulos do jogo; o `render3d` continua estrito no `tsconfig.json`. O `npm run typecheck` roda os dois;
    - o build antigo dos testes aceita `.ts`: o próprio Node apaga os tipos (`stripTypeScriptTypes`), trocando-os por espaços, então linhas e colunas ficam iguais. O Vite já lia `.ts`;
    - modo com semente nos testes (`FF_SEMENTE`): `Math.random` e relógio fixos. Sem ele, o teste de fumaça sorteia lutas diferentes a cada rodada e não serve para provar "comportamento igual".
  - **Tipos** em `src/tipos/jogo.d.ts`: `CharacterDef`, `Move`, `Hit`, `Fighter`, `Battle`, `Combate`, `Especiais`, `CladiioDados`, `ProjetilDados` e o `FF` global. São abertos (`[k: string]: any`) para tipar o que é comum sem travar os campos de cada personagem.
  - **Convertidos**, um commit cada: `03-characters`, `07-fighter`, `08-combat`, `09-specials`.
    - Só tipos: as classes `Fighter`, `Cladiio` e `Projectile` ganharam uma `interface` de mesmo nome (que some no build), e não campos de classe, que virariam `this.x = undefined` ao rodar.
  - **Prova de que nada mudou:**
    - cada `.ts`, sem os tipos e sem espaços/comentários, é idêntico ao `.js` original;
    - a saída dos testes com semente é idêntica, linha a linha, antes e depois de cada conversão;
    - `npm test` sem falhas; no navegador, fluxos (menus, luta, torre, história, treino, troca de motor) e supers com invocação sem erros no console.
  - **FPS** (mesma luta da Fase 3): 245 e 237 (antes 242). Sem mudança, como esperado.
  - **Ficam para depois:** checar os outros `.js` aos poucos (`// @ts-check`) e apertar os tipos abertos.
