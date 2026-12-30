# Fabricar Fighter

Jogo de luta 3D no navegador com os devs da Fabricar. Respostas e commits em **português**.

## Comandos

- `npm run dev`: Vite em http://localhost:5173 (recarrega ao salvar). É o jogo com o Three.js.
- `npm run build` / `npm start`: gera `dist/` com o Vite / gera e serve em http://localhost:3000 (os `.glb` só carregam via servidor, não por `file://`).
- `npm test`: monta a versão antiga em `dist-legacy/` e roda `tests/modulos.js`, `tests/smoke.js`, `tests/scenes.js`, `tests/supers.js`, `tests/determinismo.js` (lutas de 3 min com a mesma semente têm que dar o mesmo hash), `tests/rede.js` (online com rede simulada) e `tests/rollback.js` (voltar no tempo e refazer dá o mesmo estado) (Node, sem navegador, sem WebGL). Rode antes de cada push.
- `node tests/e2e/online.js <url> <segundos>`: dois Chromium de verdade jogando online (precisa de Playwright e internet; ver `docs/online.md`).
- `npm run typecheck`: confere os tipos do `src/render3d` (estrito, `tsconfig.json`) e dos módulos do jogo em `.ts` (não estrito, `tsconfig.jogo.json`).
- `node build.js` (`npm run build:legacy`): só monta a versão antiga (concatena `src/*.js` e `src/*.ts` em ordem alfabética dentro de `template.html`; nos `.ts`, o Node apaga os tipos).
- `FF_SEMENTE=7 node tests/smoke.js` (vale para os outros testes): `Math.random` e relógio fixos, para comparar a saída antes e depois de uma mudança que não deve alterar comportamento.

## Estrutura

- Todos os módulos de `src/` compartilham o objeto global `window.FF`. A ordem dos arquivos importa (prefixo numérico).
- `src/main.ts` (entrada do Vite) importa os `src/*.js`/`*.ts` na mesma ordem: arquivo novo em `src/` entra lá também (o `tests/modulos.js` confere). Por serem módulos ES, nada de identificador solto compartilhado entre arquivos: tudo vai em `FF`.
- Lógica a 60 Hz fixos: `07-fighter` (estados), `08-combat` (colisão/dano), `09-specials` (especiais e supers), `10-ai`, `13-rounds`, `13b-finisher`, `13c-cenas` (cutscenes dos fechamentos: ação na arena só com zoom/tremida da câmera e inserto 2D em tela cheia), `15b-modes`.
- Modo online (`docs/online.md`): `13d-sincronia` (`FF.Sync`: bitmask das entradas e hash do estado; `FF.Snap`: foto da luta para o rollback), `13e-rede` (`FF.Net`: rollback, o lockstep da v1 e a conexão PeerJS com aceite e reconexão), `15c-online` (telas). O PeerJS fica em `vendor/` e entra no build como texto.
- TypeScript (Fase 4): `03-characters`, `07-fighter`, `08-combat` e `09-specials` são `.ts`, com os tipos (`CharacterDef`, `Move`, `Hit`, `Fighter`, `Battle`, `FF`...) em `src/tipos/jogo.d.ts`. Só sintaxe que se apaga (nada de `enum`, `namespace`, campos de classe: use `interface X extends ...` junto da classe). Um `.js` passa a ser checado ao ganhar `// @ts-check` e entrar no `tsconfig.jogo.json`.
- Personagens em `03-characters.js`. Personagem novo precisa de entrada em: `03-characters` (def + `special()`), `04-animation` (`BASE`, cabeça 2D em `HEADS`), `04b-gl3d` (cabeça/roupa 3D), `13b-finisher` (`SIG`), `13c-cenas` (roteiro da cutscene do fechamento em `ROT`) e `15b-modes` (`LORE` e `ENDINGS`).
- Celular/tablet: `02b-toque` (`FF.Toque`): direcional e botões por cima da tela, que apertam as teclas do Jogador 1 por `FF.Input.injeta` (nada muda na lógica nem no online). Liga sozinho em tela de toque e some ao usar teclado. Tela de toque começa com o realismo desligado.
- Desenho: `04-animation` (poses), `04b-gl3d` (`FF.GL`, WebGL próprio), `04c-skins` (`.glb` presos ao esqueleto), `04d-escultura` (`FF.Escultura`: corpo humano numa malha contínua por SDF, presa aos 14 ossos com dois ossos por vértice; feita aos poucos no começo do jogo, por personagem, com as cores por região; até ficar pronta valem as primitivas; corpo novo ou medida nova pede só mexer ali), `04e-balanco` (`FF.Balanco`: cabelo com mola e cordões Verlet, só no desenho, estado em WeakMap por lutador), `14-battle` também tem a cabeça com atraso e a inércia do tronco/braços no desenho (`cabecaViva`/`corpoVivo`, WeakMap; nunca no quadro ativo dos golpes), `05c-arena` (arenas 3D), `06-fx`, `12-ui`, `14-battle` (`render`).
- Three.js (`src/render3d`, `FF.R3`): desenha a luta num canvas atrás do canvas 2D (HUD). Reaproveita as peças do `FF.GL.buildActor` em lotes instanciados. O `FF.GL` continua nos menus, retratos e na opção "Motor 3D: Clássico".
- Modelos `.glb` ficam em `assets/skins/` (pasta pública do Vite) e são servidos em `skins/`.
- Personagens animados (Fases 2 e 3): `modelos/<id>.glb.gz`, baixados sob demanda, com a tabela de clips em `src/render3d/anim/`. São gerados pelo próprio jogo (`anim/assar.ts`, `FF.R3.baixarModelo(id)` no console, depois `gzip -9`); um modelo do Mixamo também serve, com `prefere: true` no `ModeloDef` (ver `docs/modelos.md`). Com o corpo esculpido pronto, o assado nem é baixado. A cabeça e os objetos na mão vêm sempre das primitivas, e um quadro cuja pose não bate com a gravada volta às primitivas. Sem o arquivo, a luta usa o boneco de primitivas.
- Efeitos no Three.js: faíscas e poeira em `render3d/Fx3D.ts` (o resto do `06-fx` segue no 2D), Cladiio em `render3d/CladiioView.ts`, escurecimento dos especiais com luz (`Renderer3D`). Sem luz extra no super: o bloom só pega o que emite luz (limiar pelo canal mais forte, emissivo `emit` ~1 vira HDR).
- Realismo (`render3d/Realismo.ts` + `materials.ts`, opção "Realismo" nas Configurações): luz de ambiente (PMREM por arena), mapa de normais procedural (as formas não têm UV), verniz, reflexo planar com poças (mapa alfa), chuva/brasas/poeira na GPU, feixes de luz, hologramas, relâmpagos e desfoque pelo movimento da câmera. Cada arena configura em `FF.Arena.DEFS[id].look3d` (só o Three.js lê). A view do jogo tem determinante −1: malha nova precisa de `DoubleSide` (senão some) e plano com texto precisa de `scale.x = -1`.
- Arena nova entra no **fim** de `FF.Arena.LIST` (o online manda o índice).

## Regras

- A **lógica manda**: hitbox, dano e quadros dos golpes vêm dos dados dos personagens; o visual só lê o estado.
- A lógica é **determinística** (o online depende disso): sorteio que muda a luta usa `FF.RNG`, nunca `Math.random`/`U.rand` (esses ficam para efeito e som). A lógica não lê nada que o desenho calcula (`headPos`, `emberPos`...: use `FF.Anim.joints`), nem relógio, FPS, motor gráfico, `.glb` carregado ou fim de voz. O `tests/determinismo.js` pega isso. Estado novo da luta tem que estar em objetos que saem da `Battle` (o `FF.Snap` só fotografa o que alcança a partir dela e não entra nos objetos guardados em campos `_`): o `tests/rollback.js` pega o que ficar de fora.
- `git pull` antes de começar. A `main` é publicada no GitHub Pages a cada push.
- Commits pequenos, em português, `feat:`/`fix:`/`refactor:`/`perf:`. Sem linhas `Co-Authored-By` ou de sessão.
- Migração para Three.js: siga `docs/plano-threejs.md` com a skill `/migrar-threejs`, sempre na branch `migracao-threejs`.
