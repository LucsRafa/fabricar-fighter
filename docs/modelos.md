# Modelos animados (.glb): como gerar

O jogo usa personagens com esqueleto e animações de verdade (Fases 2 e 3 do
`docs/plano-threejs.md`). Basta colocar o arquivo em **`modelos/<id>.glb`** (ou `.glb.gz`,
comprimido com gzip) e rodar `npm run dev` (ou `npm run build`). Cada arquivo só é baixado
quando o personagem entra na luta. Sem o arquivo, a luta usa o boneco de primitivas de sempre.

Ninguém precisa mexer em código para trocar o modelo: o código lê os nomes das animações abaixo.

## 0. O modelo atual: "assado" pelo próprio jogo

Os `modelos/<id>.glb.gz` do repositório (os 9 personagens) foram gerados pelo jogo, sem Mixamo
nem Blender (`src/render3d/anim/assar.ts`):

- **Malha:** as mesmas peças do boneco de primitivas (`FF.GL.buildActor`), com as mesmas cores, juntas numa malha só com cor por vértice. Ficam de fora a cabeça inteira (rosto, cabelo, óculos: muda com a expressão) e os objetos na mão (notebook, raquete, celular): esses vêm sempre das primitivas, por cima do modelo.
- **Esqueleto:** peças que andam sempre juntas dividem um osso.
- **Conferência:** a cada quadro, a pose do jogo é comparada com a pose gravada. Se algum ângulo diferir mais de 3 graus (um estado com campos que a gravação não cobre), aquele quadro é desenhado com as primitivas, com a mesma aparência.
- **Clips:** um por estado (`estado:idle`, `estado:walkF`, `estado:hitstun:corpo`...) e um por golpe (`golpe:hook`, `golpe:cast`...). Cada clip é gravado quadro a quadro a partir das poses do jogo (`FF.Anim.pose`).
- **Golpes:** os quadros de impacto e de fim do ativo ficam marcados no arquivo. Assim, cada quadro da lógica cai exatamente no quadro gravado.

Para gerar de novo, depois de mudar uma pose ou uma peça:

1. Rode `npm run dev` e abra o jogo.
2. No console do navegador, rode `await FF.R3.baixarModelo('andinho')`.
3. Comprima (`gzip -9 <id>.glb`) e ponha o `<id>.glb.gz` em `modelos/`.

Funciona para qualquer personagem: troque o id. Os estados gravados estão em `src/render3d/anim/estados.ts`.

Com o corpo esculpido (`src/04d-escultura.js`, ligado por padrão), o assado deixa de ser usado: o corpo esculpido é desenhado no lugar das primitivas e o `.glb.gz` nem é baixado. Ele continua valendo como reserva quando o corpo esculpido está desligado (`FF.Escultura.off = true`) e para o Cigarrão, que não é esculpido.

Um modelo feito no Mixamo, seguindo os passos abaixo, substitui o assado e o corpo esculpido. Para isso, a entrada dele em `src/render3d/anim/` (o `ModeloDef`) precisa de `prefere: true`: sem isso, o corpo esculpido vence e o modelo nem é baixado. Os papéis (`parado`, `socoForte`...) continuam valendo, e os nomes `estado:*`/`golpe:*` são opcionais.

## 1. O modelo

- Um personagem em **pose T** (braços abertos), de frente, sem chão, sem câmera e sem luz.
- Pode vir da Lupa (gerador 3D), do Blender ou de outro gerador. O Mixamo aceita `.fbx` ou `.obj`
  (com a textura num `.zip`). Se o modelo vier em `.glb`/`.gltf`, converta para FBX no Blender
  antes do upload.
- **Uma malha só** (ou poucas): cada malha separada é mais um desenho e mais uma sombra por quadro.
  Num teste com 7 malhas, a luta perdeu de 11 a 15% de FPS; com uma, cerca de 3%.
- Até uns **30 mil triângulos** e **uma textura de até 2048×2048**. Mais que isso pesa em
  computador com vídeo integrado.
- Visual: o Andinho é dev, de moletom verde-água com `</>` no peito, óculos e cabelo
  castanho (as cores atuais estão em `src/03-characters.js`, `andinho.colors`).

## 2. Mixamo (auto-rig)

1. Entre em <https://www.mixamo.com> (conta Adobe gratuita) → **Upload Character**.
2. Marque queixo, pulsos, cotovelos, joelhos e virilha. Em **Skeleton LOD**, deixe
   **Standard Skeleton (65)**.
3. Baixe cada animação abaixo com:
   - **Format:** FBX Binary;
   - **Skin:** *With Skin* só na primeira (parado); nas outras, *Without Skin*;
   - **Frames per Second:** 30;
   - **In Place:** **marcado** sempre que a opção existir (andar, golpes, pular). O jogo é que
     move o lutador; se a animação andar sozinha, o código ainda trava o quadril no lugar, mas o
     pé escorrega.

| Nome no jogo (ação no Blender) | Sugestão no Mixamo | Obrigatória? |
|---|---|---|
| `parado` | *Fighting Idle* / *Bouncing Fight Idle* | **sim** (é a reserva de tudo) |
| `andarFrente` | *Walking* (In Place) | sim |
| `andarTras` | *Walking Backwards* (In Place) | não (usa `andarFrente`) |
| `pular` | *Jump* (In Place) | não |
| `agachar` | *Crouch Idle* / *Crouching* | sim |
| `defender` | *Center Block* / *Standing Block Idle* | sim |
| `defenderBaixo` | *Crouch Block* | não |
| `socoFraco` | *Jab* / *Lead Jab* | sim |
| `socoMedio` | *Cross Punch* / *Punching* | sim |
| `socoForte` | *Hook Punch* | sim |
| `chuteFraco` | *Front Kick* (curto) | sim |
| `chuteMedio` | *Mma Kick* / *Roundhouse Kick* | sim |
| `chuteForte` | *Spin Kick* / *High Kick* | sim |
| `socoBaixo`, `upper`, `chuteBaixo`, `rasteira` | *Crouch Punch*, *Uppercut*, *Leg Sweep* | não |
| `socoAereo`, `chuteAereo` | *Jump Attack*, *Flying Kick* | não |
| `agarrar` | *Grab* / *Throw* | não |
| `apanharAlto` | *Head Hit* / *Hit Reaction* | sim |
| `apanharBaixo` | *Stomach Hit* | não |
| `cair` | *Knocked Down* / *Fall Flat* | sim |
| `levantar` | *Getting Up* / *Stand Up* | sim |
| `tonto` | *Dizzy* / *Drunk Idle* | não |
| `vitoria` | *Victory* / *Cheering* | sim |
| `derrota` | *Defeated* / *Sad Idle* | não |
| `intro` | *Taunt* / *Warming Up* | não |
| `especialCladiio` | *Casting Spell* / *Standing 1H Magic Attack* | não |
| `superCladiio` | *Standing 2H Magic Area Attack* | não |

Animação que faltar usa outra parecida (a tabela de reservas está em
`src/render3d/anim/tabela.ts`), e por último `parado`.

## 3. Blender: juntar tudo num `.glb`

1. **File → Import → FBX** do arquivo *With Skin* (parado). Em *Armature*, marque
   **Automatic Bone Orientation**, e use **a mesma opção em todos os FBX** importados (senão o
   esqueleto de cada animação fica diferente).
2. Antes de exportar, selecione a armature e a malha e aplique as transformações
   (**Ctrl+A → All Transforms**), para o quadril ficar com "cima" no eixo Y.
3. Importe os outros FBX. Cada um cria uma armature nova com uma ação: na **Dope Sheet → Action
   Editor**, renomeie a ação para o nome da tabela (`socoFraco`, `cair`…), clique no escudo
   (**Fake User**) e apague a armature e a malha extras que vieram junto.
4. Na armature do personagem, mantenha **uma ação ativa** (por exemplo `parado`). As outras ficam
   guardadas pelo Fake User.
5. **File → Export → glTF 2.0 (.glb)** (testado como referência no Blender 4.x; os nomes podem
   mudar um pouco em outras versões) com:
   - **Include:** *Selected Objects* (armature + malha);
   - **Transform:** *+Y Up*;
   - **Mesh:** *Apply Modifiers*;
   - **Animation:** *Animation* ligado, **Mode: Actions** (todas as ações viram clips), *Sampling*
     ligado, *Always Sample Animations*, *Group by NLA Track* desligado;
   - **Skinning** ligado; **Shape Keys** só se houver expressões.
6. Salve como `modelos/andinho.glb` no projeto.

Opcional: comprimir com `npx @gltf-transform/cli optimize modelos/andinho.glb modelos/andinho.glb
--compress meshopt --texture-compress webp` (o tamanho cai bastante; o jogo já decodifica meshopt).
Não use Draco: o carregador ainda não liga o decodificador Draco.

## 4. Escala, direção e "acerto" dos golpes

- **Escala:** não importa. O jogo mede o modelo na pose de repouso e ajusta para a altura do
  personagem (`height: 330` do Andinho), com os pés no chão.
- **Direção:** o Mixamo olha para +Z. O jogo gira 90° para ele olhar para a direita (`giro` em
  `src/render3d/anim/andinho.ts`). Se o seu modelo vier olhando para outro lado, ajuste ali.
- **Impacto:** cada golpe tem uma fração do clip em que o punho/pé encosta (`impacto`, padrão 0,4).
  O jogo faz esse instante coincidir com o primeiro quadro ativo da hitbox. Para conferir, entre
  no Treino, ligue as hitboxes (F1) e dê os golpes: o braço tem que estar esticado quando a caixa
  do golpe aparece na frente dele. Se não estiver, mude o número em `impacto` (0 = começo do clip, 1 = fim).
- **Root motion:** o quadril é travado no lugar em x/z (só a altura fica), então pular e agachar
  continuam funcionando.

## 5. Conferir

1. `npm run dev` → Treino com o Andinho → F1 (hitboxes).
2. Teste andar, agachar, defender, todos os golpes, apanhar, cair e levantar, vitória.
3. No console: `FF.R3.models.desligado = true` volta para o boneco de primitivas (para comparar).
4. Se o arquivo estiver quebrado, aparece um aviso no console e a luta segue com as primitivas.

Fase 3: o mesmo processo para os outros personagens (`modelos/<id>.glb` + uma entrada em
`MODELOS`, no `src/render3d/anim/andinho.ts`).
