# Modo online (v2)

Dois PCs, cada um no seu navegador, lutando pela internet. Não há servidor próprio: o jogo continua sendo arquivos estáticos no GitHub Pages.

## Como jogar

1. **Quem cria a sala (jogador 1):** Jogar → **Online (2 PCs)** → **Criar sala**. Aparece um código como `FAB-4821`; o botão "Copiar código" (ou Enter) copia.
2. **Quem entra (jogador 2):** Jogar → **Online (2 PCs)** → **Entrar com código**, digita os 4 números (ou Ctrl+V) e Enter.
3. O anfitrião vê **"Alguém quer entrar"** e escolhe **Aceitar** ou **Recusar**. Recusou: a sala continua aberta esperando outro.
4. Na seleção, cada um mexe **só no seu cursor** e confirma o seu lutador. O traje é o escolhido no **Visual** de cada PC. Lutador igual: o jogador 2 usa a cor alternativa.
5. O anfitrião escolhe a **arena** e os **rounds** (1 round, melhor de 3 ou melhor de 5) e aperta **COMEÇAR LUTA**.
6. Cada um joga com os controles de **jogador 1** do seu PC (teclado ou controle).
7. No online **não existe pausa**: o Esc abre "Sair da partida?", e a luta continua enquanto ele está aberto. Sair avisa o outro jogador.
8. Se a internet **piscar** no meio da luta, aparece "A conexão piscou: reconectando…" e, quando voltar (até 20 s), a luta segue do mesmo quadro. Esc desiste.
9. No fim da partida aparece o **placar da série** (ex.: 3 x 2, contado desde que a sala abriu) e o menu: **Revanche** (quando os dois pedem, começa outra luta com os mesmos lutadores e arena, sem passar pela seleção), **Trocar de lutador** (basta um pedir: os dois voltam para a seleção) ou **Sair**.

No canto de baixo aparecem o código da sala, o **ping** e o **atraso de entrada**. O atraso (padrão 3 quadros = 50 ms) fica no menu Online. Com o rollback, a luta não espera o outro PC: o atraso só diminui quantas vezes ela precisa voltar no tempo. 1 ou 2 com ping baixo; 3 ou 4 se os personagens "teleportarem" muito.

### Testar com um colega

1. Os dois abrem o jogo publicado **na mesma versão** (recarreguem a página antes; versões diferentes são recusadas).
2. Um cria a sala e manda o código pelo chat; o outro entra.
3. Se ficar "Conectando…" e cair em 15 s com aviso de firewall: a rede de um dos dois bloqueia a ligação direta. Tente outra rede (por exemplo, o 4G do celular) ou configure um TURN (abaixo).

## Como funciona

- **Rollback** (`src/13e-rede.js`, `FF.Net.Rollback`, desde a v2): a tecla apertada no quadro N vale no quadro N+atraso **nos dois PCs**. Se a tecla do outro para um quadro ainda não chegou, a luta **não espera**: usa um palpite (a última tecla que chegou dele) e guarda a foto do estado (`FF.Snap`). Quando a tecla de verdade chega e é diferente do palpite, volta à foto daquele quadro e refaz até o atual no mesmo quadro de tela, **em silêncio** (`FF.Net.silencio`: sem som, voz nem efeito; o `B.fx` vira um objeto mudo). Só espera se passar de **8 quadros** de palpite (aí aparece "Aguardando conexão"). Os dois PCs trocam quanto estão à frente do outro (pela tecla mais nova recebida, não pela última contínua: pacote perdido não conta). Só quem está **de fato** adiantado (média longa acima de 1,5 quadro) segura um quadro, no máximo 1 a cada 20. Uma regra mais nervosa faz os dois segurarem por engano com a variação normal da rede, e a luta fica em câmera lenta (o `tests/rede.js` confere que a luta anda a ≥ 98% da velocidade real).
- **Pacotes**: a cada quadro sai o bitmask dos botões (`FF.Sync.mask`) desde a última entrada que o outro confirmou ter recebido (no mínimo as últimas 8). Pacote perdido, ou a conexão inteira fora por alguns segundos, se recupera sozinho.
- O fim da partida só vale quando o quadro do fim já usou a tecla de verdade dos dois (um KO "de palpite" pode ser desfeito).
- **Foto da luta** (`FF.Snap.salvar(B)` / `FF.Snap.restaurar(foto)`, `src/13d-sincronia.js`): percorre tudo que sai da `Battle` e guarda uma cópia rasa de cada objeto; restaurar devolve os valores **nos mesmos objetos** (quem guarda referência continua valendo). Fica de fora o que é fixo (dados dos personagens e da arena), os efeitos (`fx`) e os campos `_` (caches do desenho). Cerca de 500 objetos, ~0,3 ms para salvar. O lockstep da v1 (`FF.Net.Lockstep`) continua no código e nos testes.
- **Determinismo** (`src/13d-sincronia.js`, `FF.RNG`): a lógica sorteia com uma semente própria (mulberry32), combinada antes do FIGHT. O que é só visual ou som continua com `Math.random`. A lógica não lê relógio, FPS, motor gráfico (2D, 3D, Three.js, "3D leve"), `.glb` carregado nem a voz sintetizada.
- **Conferência**: a cada 60 quadros os dois trocam um resumo (hash FNV-1a) com vida, posição, estado e quadro de cada lutador, barras, projéteis, invocações, round, timer e o estado do sorteio. Se divergir, aparece **DESSINCRONIZOU** e a partida acaba (dá para recomeçar pelo menu).
- **Antes do FIGHT** o anfitrião (sempre o P1) manda: lutadores, trajes, arena, rounds, semente, atraso e a versão. A **versão** (`FF.Net.versao()`) é um resumo do código e dos dados da lógica (golpes, quadros, dano): PCs com versões diferentes são recusados logo na conexão.
- **Conexão** (`FF.Net.Sala`): WebRTC DataChannel direto entre os dois PCs, com o **PeerJS** (`vendor/peerjs.min.js`, MIT). O servidor público e gratuito do PeerJS (`0.peerjs.com`) só serve para os dois se acharem; a partida não passa por ele. O id no servidor é `fabricar-fighter-<4 números>`. O PeerJS vai **como texto** no build (Vite: `?raw` no `src/main.ts`; versão antiga: `build.js`) e só roda quando alguém abre o Online.
- **STUN público** (Google e Cloudflare) descobre o endereço externo de cada PC.

### Interface "fonte de entradas"

A luta online só fala com a fonte de entradas:

| método | o que faz |
| --- | --- |
| `poll(mascaraLocal)` | grava a entrada local deste quadro e manda o pacote |
| `ready()` | a entrada dos dois lados para o próximo quadro já está aqui? |
| `take()` | devolve `[mascaraP1, mascaraP2]` do próximo quadro e avança |
| `receive(pacote)` | entrada que veio do outro PC |

`FF.Net.passo(B, fonte, mascara)` faz um quadro: `poll` → `ready` → `take` → `B.update()` → resumo. O `Rollback` herda do `Lockstep` e tem o próprio `passo(B, mascara)` (corrige os palpites, simula e guarda a foto), chamado pelo mesmo `FF.Net.passo`.

### Sala (v2)

- **Aceite**: quando alguém entra, os dois trocam a versão ("oi"); o convidado fica em "Esperando o anfitrião aceitar" e o anfitrião decide. Ao aceitar, o anfitrião manda uma **senha da partida** aleatória (só existe na memória dos dois PCs).
- **Reconexão**: durante a luta, uma queda sem "tchau" vira `reconectando`. O convidado liga de novo para o mesmo código a cada 2,5 s, mandando a senha (o anfitrião nunca a envia de volta). No anfitrião, uma conexão nova não substitui nada e tudo que ela manda é ignorado até chegar a senha certa; sem senha em 6 s, é fechada. Voltou: os dois reenviam as entradas desde a última confirmada e a luta continua. Sem voltar em 20 s, a partida acaba. Sair pelo menu manda "tchau" e não tenta reconectar.
- **Série e revanche**: `sala.placar` conta as vitórias de cada lado nesta sala. Revanche: o anfitrião manda um novo "start" igual ao anterior com outra semente.

## Limites

- **Firewall e NAT:** quase sempre o STUN basta, mas algumas redes (empresa, faculdade, NAT simétrico de operadora) bloqueiam a ligação direta. Para elas é preciso um **servidor TURN**, que repassa o tráfego. Em Online → **Servidor TURN**, informe a URL (`turn:servidor:3478`), o usuário e a senha. Fica salvo neste navegador e só precisa estar em um dos dois PCs (de preferência nos dois). Opções gratuitas ou baratas: Open Relay (metered.ca), Twilio/Xirsys (plano gratuito) ou um `coturn` próprio.
- **Servidor de salas:** o servidor público do PeerJS pode ficar fora do ar ou lento; aí "Criar sala" avisa. A partida já conectada não depende dele.
- **Ping alto:** acima de ~130 ms (8 quadros de palpite) a luta passa a esperar o outro PC de vez em quando. Abaixo disso, o que se vê é o personagem do outro às vezes "corrigir" a posição quando o palpite errou.
- **Aba em segundo plano:** o navegador para a aba escondida; o outro jogador fica esperando até ela voltar.
- **Navegadores diferentes:** o teste automático foi feito Chromium × Chromium. A lógica usa `Math.sin`/`cos`/`pow`, que podem dar o último dígito diferente entre motores (Chrome × Firefox × Safari). Se aparecer DESSINCRONIZOU só nessa combinação, é isso: joguem no mesmo navegador.
- **Sem espectador e sem lista de salas.** A reconexão vale só durante a luta; na seleção e no menu do fim, caiu volta ao menu.
- **Sala por código de 4 números:** qualquer um com o código pode pedir para entrar, mas só joga quem o anfitrião aceitar.
- **Custo do rollback:** a foto da luta sai a cada quadro (~0,3 ms) e uma correção refaz até 9 quadros de uma vez. Em PC fraco, ping alto pode dar um engasgo curto na hora da correção.
- **Senha do TURN fica salva em texto no navegador** (junto das outras configurações). Use uma credencial só para isso, nunca uma senha pessoal.
- Tudo que chega do outro PC é validado (lutador, arena, rounds, atraso de 1 a 8, cores); uma partida inválida é recusada com aviso.
- Se a conexão responde mas a luta do outro não anda por 10 s, a partida é encerrada. No fim de cada partida os dois conferem o resumo final antes de contar a vitória.

## Testes

- `node tests/determinismo.js` (no `npm test`): para cada dupla (os 9 personagens, uma delas CPU contra CPU), duas lutas de **3 minutos** com a mesma semente e as mesmas entradas, uma delas "em outro PC" (`Math.random` em outra sequência, desenho em outro ritmo, quadros sem desenho, 2D / 3D / 3D leve / movimento reduzido trocando no meio). O hash tem que bater a cada segundo, e outra semente tem que dar outra luta.
- `node tests/rede.js` (no `npm test`): dois PCs simulados com rede de mentira (latência de 2 a 9 quadros, variação e até 30% de pacotes perdidos), detecção de dessincronização e as telas (seleção simultânea, start, luta, Esc sem pausa, saída avisando o outro) com duas salas falsas em memória. Na v2 também: o rollback com a mesma rede ruim e com a conexão fora por 5 s no meio da luta, o aceite/recusa do anfitrião, a reconexão com senha certa e errada, e a série (fim igual nos dois, placar, revanche direta, troca de lutador).
- `node tests/rollback.js` (no `npm test`): uma luta roda direto e outra volta no tempo a cada 7 quadros (foto, de 1 a 8 quadros com tecla errada, restaura e refaz com a certa); o estado inteiro tem que ficar igual ao da luta direta a cada quadro, em 6 duplas (uma CPU x CPU). Também mede salvar + restaurar.
- `node tests/e2e/online.js <url> <segundos>`: **dois Chromium de verdade** conectando pelo servidor público do PeerJS, criando a sala, entrando, **aceitando**, escolhendo lutadores, lutando com teclas aleatórias nos dois, **derrubando a conexão do convidado no meio** (tem que reconectar e continuar) e saindo. Use a URL raiz do `npm run build` servido (ex.: `npx vite preview` → `http://localhost:4173/`). Compara todos os resumos trocados. Precisa do Playwright e de internet (não roda no `npm test`). Opções por variável de ambiente: `SEM_QUEDA=1` (não derruba a conexão), `CPU=4` (PC 4x mais lento), `MEDIR=1`, `ARENA=3` (índice em `FF.Arena.LIST`) e `REALISMO=0` (sem os efeitos do Three.js, para comparar desempenho).

### O que sorteia na lógica (levantamento da v1)

Todos os `Math.random` e `U.rand`/`randi`/`choice`/`chance` foram classificados:

| onde | é | o que foi feito |
| --- | --- | --- |
| `10-ai.js` (35 sorteios: reação, golpe escolhido, combos, erro de propósito) | lógica | `FF.RNG` (com semente) |
| `09-specials.ts` frase genérica do Lucas (`admLine`) | lógica (o tamanho da frase define a duração da cena) | `FF.RNG` |
| `13c-cenas.js` tremido do rival na cena do Andinho | lógica (mexe na posição) | trocado por um padrão fixo |
| `09-specials.ts` chamas, fumaça, faíscas, "COF COF" | visual | continua `Math.random` |
| `08-combat.ts:367` frase de reação ao combo | visual (balão) | continua |
| `13b-finisher.js:164` nome do golpe na cadeia do Fechamento | visual (texto) | continua |
| `13c-cenas.js` fumaça, código e texto voando nas cenas | visual | continua |
| `14-battle.js:167` faísca do choque do rack | visual | continua |
| `06-fx`, `11-stage`, `14b-theme`, `01-audio` | visual / som | continuam |
| `15-scenes.js:454` e `15b-modes.js` (lutador ou arena aleatória, embaralhar a torre) | menus, fora da luta | continuam (no online a escolha vai pela rede) |

Além dos sorteios, duas dependências fora da lógica foram corrigidas:

- a **boca do Cigarrão** (de onde sai a fumaça do super) vinha da posição calculada no desenho e mudava com o motor gráfico e com quadros não desenhados. Agora vem da pose (`FF.Anim.joints`);
- a **cena do Lucas** esperava a voz sintetizada terminar (o tempo varia de PC para PC). No online ela não espera (`B.lockstep`); fora do online continua igual.

## Próximos passos (v3)

- Espectador e lista de salas abertas.
- Reconexão também na seleção e no menu do fim.
- Mostrar no canto quantos quadros a luta voltou no tempo (para ajustar o atraso).
- Teste com Firefox × Chrome (diferença de `Math.sin`/`cos` entre motores).
