---
name: migrar-threejs
description: Executa uma fase da migração do Fabricar Fighter para Three.js (gráfico, animação e desempenho), seguindo docs/plano-threejs.md e usando as skills de front-end, NVIDIA/GPU e jogos instaladas.
argument-hint: "[fase 1-4, vazio = continuar de onde parou]"
disable-model-invocation: true
---

# Migração do Fabricar Fighter para Three.js — fase $ARGUMENTS

Você vai executar **uma fase** do plano em `docs/plano-threejs.md`. Leia o plano inteiro e o
`CLAUDE.md` antes de qualquer outra coisa. Se nenhuma fase foi informada, continue a primeira
fase que não está marcada como concluída na seção "Progresso" do plano.

## Passo 0: escolher as skills (obrigatório, antes de qualquer código)

1. Levante as skills disponíveis nesta sessão: a lista de skills que já está no seu contexto
   (pessoais, do projeto e de plugins). Se houver dúvida, leia o frontmatter de
   `~/.claude/skills/*/SKILL.md`, `.claude/skills/*/SKILL.md` e das skills dos plugins
   habilitados. **Nunca invente nome de skill.**
2. Se existir uma skill de triagem/roteamento (por exemplo `roteador-skills`), acione-a primeiro.
3. Classifique as skills encontradas pelo nome e pela descrição:
   - **Front-end, design e animação**: por exemplo `frontend-design`, `animate`, ou qualquer uma
     que fale de UI, CSS, layout, motion.
   - **NVIDIA, GPU e gráficos**: qualquer uma que mencione nvidia, gpu, rtx, cuda, shader, render,
     webgl, webgpu, three, 3d, performance gráfica.
   - **Jogos**: qualquer uma que mencione game, gamedev, jogo, física, animação de personagem,
     rig, mixamo, blender, godot, unity, sprites.
   - **Qualidade**: revisão de código, testes, pipeline, segurança.
4. Diga em **uma linha** quais vai usar e em que etapa, por exemplo:
   `Skills: <nvidia-x> (shaders/sombras), frontend-design (HUD), <game-y> (AnimationMixer), code-review-senior (antes do push)`.
   Se uma categoria não tiver nenhuma skill, diga "nenhuma skill de <categoria> instalada" e siga.
5. Acione cada skill com a ferramenta Skill **na etapa em que ela se aplica** (não todas de uma vez)
   e siga as instruções dela. Quando a skill conflitar com o plano ou com o `CLAUDE.md`, o plano
   e o `CLAUDE.md` vencem.

## Passo 1: preparar

1. Confirme que está na branch `migracao-threejs` e que a árvore está limpa (`git status`).
   Se não estiver, pare e explique.
2. `git pull` e `npm install`.
3. **Linha de base**: rode `npm test` e anote o resultado. Na fase 1, meça o FPS do jogo atual
   (F4 numa luta de 60 s) e tire prints de referência para `docs/prints/fase<N>/antes-*.png`.

## Passo 2: planejar a fase

Crie uma lista de tarefas (TaskCreate) com os itens da fase no plano, quebrados em passos que
caibam num commit cada. Mostre a lista e comece; só pare para perguntar se um item do plano for
ambíguo ou exigir decisão que não dá para desfazer.

## Passo 3: executar

Para cada item:
1. Implemente seguindo a arquitetura alvo do plano. A lógica do jogo **não muda**: o visual só lê
   o estado (`B.f`, `B.stands`, `B.projectiles`, `B.fx`) e desenha.
2. `npm test` e, se o item muda o que aparece na tela, abra o jogo (`npm run dev`) e confira.
   Use Playwright/Chrome headless para prints quando não houver navegador.
3. Commit pequeno em português (`feat:`, `fix:`, `refactor:`, `perf:`), sem linhas de
   `Co-Authored-By` nem de sessão.

Específico por fase:
- **Fase 1**: o maior ganho de desempenho vem de eliminar a cópia `drawImage` do 3D e de não
  remontar os bonecos por quadro. Mantenha o renderizador antigo como opção "Clássico".
- **Fase 2**: se não houver `public/models/andinho.glb`, prepare todo o código com o boneco de
  primitivas como reserva e escreva em `docs/modelos.md` o passo a passo do Mixamo/Blender
  (quais animações baixar, nomes dos clips, escala, exportação) para a pessoa gerar o modelo.
- **Fase 3**: um personagem por commit; confira cada super com invocação (Cladiio, robô GLPI,
  carro do Uber, tamboréu, chicote, rolamento).
- **Fase 4**: nenhuma mudança de comportamento; `npm test` igual antes e depois.

## Passo 4: fechar a fase

1. Verifique cada critério de "Pronto quando" da fase. Meça o FPS de novo e salve os prints de
   depois ao lado dos de antes.
2. Atualize `docs/plano-threejs.md`: marque a fase em "Progresso" se terminou e adicione uma
   linha no "Diário" (data, fase, o que foi feito, FPS antes → depois, pendências).
3. `git push origin migracao-threejs`. **Nunca** faça push para a `main` nem merge na `main`:
   ao terminar uma fase, sugira abrir um PR (`gh pr create`) e espere a pessoa testar.
4. Termine com um resumo curto: o que mudou, números de FPS, o que ficou pendente e como testar
   (`npm run dev`).
