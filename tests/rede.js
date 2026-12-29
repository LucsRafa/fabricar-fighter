// Modo online (lockstep): dois PCs simulados no mesmo processo, ligados por um canal
// com latência, variação e perda de pacotes. Os dois têm que simular os mesmos quadros
// com o mesmo estado (resumo trocado a cada 60 quadros) e nunca travar de vez.
// Uso: node build.js && node tests/rede.js
const { FF } = require('./harness');
let fail = 0;
const check = (ok, msg) => {
  console.log((ok ? 'ok · ' : 'FALHOU · ') + msg);
  if (!ok) fail++;
};
function mulberry(n) {
  let s = n >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const A = FF.Input.ACTIONS;
function jogador(seed) {
  const r = mulberry(seed);
  let m = 0, left = 0;
  return () => {
    if (--left <= 0) {
      left = 2 + Math.floor(r() * 14);
      m = 0;
      const d = Math.floor(r() * 9);
      if (d % 3 === 0) m |= 1 << A.indexOf('left');
      if (d % 3 === 2) m |= 1 << A.indexOf('right');
      if (d < 3) m |= 1 << A.indexOf('up');
      if (d >= 6) m |= 1 << A.indexOf('down');
      if (r() < 0.55) m |= 1 << (4 + Math.floor(r() * (A.length - 4)));
    }
    return m;
  };
}

check(/^v1-/.test(FF.Net.versao()) && FF.Net.versao() === FF.Net.versao(), `versão da lógica: ${FF.Net.versao()}`);
check(FF.Sync.unmask(FF.Sync.mask({ left: true, hp: true, sup: true })).hp === true && FF.Sync.mask({}) === 0, 'bitmask das entradas ida e volta');

// rede de mentira: cada mensagem chega depois de `lat` quadros (± variação), algumas se perdem
function partida(cfg) {
  const rnd = mulberry(cfg.netSeed);
  let t = 0;
  const fila = [];
  const lados = [0, 1].map((slot) => {
    const L = { slot, gen: jogador(cfg.seed * 10 + slot), recebidos: 0, perdidos: 0 };
    L.lock = new (cfg.rollback ? FF.Net.Rollback : FF.Net.Lockstep)({
      slot,
      delay: cfg.delay,
      send: (msg) => {
        const o = JSON.parse(JSON.stringify(msg)); // como na rede: cópia serializada
        if (o.t === 'in' && rnd() < cfg.perda) return void L.perdidos++;
        if (cfg.apagao && t >= cfg.apagao[0] && t < cfg.apagao[1]) return void L.perdidos++; // a internet some (tudo se perde, até os resumos)
        fila.push({ to: 1 - slot, at: t + cfg.lat + Math.floor(rnd() * (cfg.jit + 1)), o });
      },
    });
    FF.RNG.seed(1);
    L.B = new FF.Battle({ mode: 'vs', p1: cfg.p1, p2: cfg.p2, arena: 'fabrica', seed: cfg.seed, lockstep: true, rules: { p1HpMul: 2.5, p2HpMul: 2.5 }, onFinish: () => {} });
    for (const inp of L.B.inputs) inp.virtual = { out: {} };
    L.rng = FF.RNG.state();
    L.esperas = 0;
    L.maiorEspera = 0;
    return L;
  });
  const QUADROS = cfg.quadros;
  // terminou de verdade (no rollback, o fim só vale quando nada mais é palpite)
  const fim = (L) => L.B.done && (!L.lock.confirmado || L.lock.confirmado());
  Object.defineProperty(lados[0], 'fim', { get: () => fim(lados[0]) });
  Object.defineProperty(lados[1], 'fim', { get: () => fim(lados[1]) });
  while (t < QUADROS * 8 && lados.some((L) => L.lock.frame < QUADROS && !L.fim)) {
    for (let i = fila.length - 1; i >= 0; i--) {
      const m = fila[i];
      if (m.at <= t) {
        fila.splice(i, 1);
        lados[m.to].lock.onMessage(m.o);
      }
    }
    for (const L of lados) {
      if (L.fim || L.lock.frame >= QUADROS) continue;
      FF.RNG.seed(L.rng); // o sorteio da lógica é global (um por página): cada "PC" guarda o seu
      const andou = FF.Net.passo(L.B, L.lock, L.gen());
      L.rng = FF.RNG.state();
      if (!andou) {
        L.esperas++;
        L.maiorEspera = Math.max(L.maiorEspera, L.lock.waiting);
      }
    }
    t++;
  }
  const tFim = t;
  // rollback: entrega o que falta e deixa cada lado corrigir os últimos palpites
  for (let k = 0; k < 60 && cfg.rollback; k++) {
    for (const m of fila.splice(0)) lados[m.to].lock.onMessage(m.o);
    for (const L of lados) {
      FF.RNG.seed(L.rng);
      L.lock.flush();
      L.lock.corrigir(L.B);
      L.rng = FF.RNG.state();
    }
  }
  const [a, b] = lados;
  if (cfg.rollback) console.log(`     rollback: ${a.lock.voltas}/${b.lock.voltas} voltas no tempo, ${a.lock.refeitos}/${b.lock.refeitos} quadros refeitos`);
  const nome = `${cfg.rollback ? 'ROLLBACK ' : ''}${cfg.p1} x ${cfg.p2} (atraso ${cfg.delay}, rede ${cfg.lat}+${cfg.jit} quadros, perda ${cfg.perda * 100}%)`;
  check(a.lock.frame === b.lock.frame && (a.lock.frame >= cfg.quadros || (a.fim && b.fim)), `${nome}: os dois simularam ${a.lock.frame}/${b.lock.frame} quadros${a.fim && b.fim ? " (partida terminou igual nos dois)" : ""}`);
  check(a.lock.desync < 0 && b.lock.desync < 0 && FF.Sync.hash(a.B) === FF.Sync.hash(b.B), `${nome}: mesmo estado (resumo ${FF.Sync.hash(a.B).toString(16)})`);
  const vel = Math.min(a.lock.frame, b.lock.frame) / tFim;
  if (cfg.rollback) console.log(`     velocidade da luta: ${(vel * 100).toFixed(1)}% do tempo real`);
  if (cfg.velMin) check(vel >= cfg.velMin, `${nome}: luta na velocidade normal (${(vel * 100).toFixed(1)}%, mínimo ${cfg.velMin * 100}%)`);
  console.log(`     esperas: ${a.esperas}/${b.esperas} quadros (maior ${a.maiorEspera}/${b.maiorEspera}), pacotes perdidos ${a.perdidos}/${b.perdidos}`);
  return lados;
}
partida({ p1: 'andinho', p2: 'cigarrao', seed: 5, netSeed: 1, delay: 3, lat: 2, jit: 1, perda: 0, quadros: 3600 });
partida({ p1: 'marcus', p2: 'ed', seed: 6, netSeed: 2, delay: 3, lat: 4, jit: 5, perda: 0.15, quadros: 3600 });
partida({ p1: 'lucas', p2: 'rodolfo', seed: 7, netSeed: 3, delay: 2, lat: 9, jit: 3, perda: 0.3, quadros: 2400 });
// rollback: com a mesma rede ruim quase não espera (só passa de 8 quadros de palpite), e a luta anda
// na velocidade normal (a sincronia de tempo não pode fazer os dois PCs segurarem quadros à toa)
partida({ rollback: true, p1: 'andinho', p2: 'cigarrao', seed: 5, netSeed: 1, delay: 2, lat: 2, jit: 1, perda: 0, quadros: 3600, velMin: 0.99 });
partida({ rollback: true, p1: 'marcus', p2: 'ed', seed: 6, netSeed: 2, delay: 2, lat: 4, jit: 5, perda: 0.15, quadros: 3600, velMin: 0.98 });
partida({ rollback: true, p1: 'jailson', p2: 'tom', seed: 9, netSeed: 5, delay: 1, lat: 6, jit: 2, perda: 0.05, quadros: 3600, velMin: 0.98 });
partida({ rollback: true, p1: 'lucas', p2: 'rodolfo', seed: 7, netSeed: 3, delay: 2, lat: 9, jit: 3, perda: 0.3, quadros: 2400 });
// a conexão some por 5 s no meio da luta (a sala reconecta): a luta segue igual nos dois depois que volta
partida({ rollback: true, p1: 'marcelao', p2: 'jailson', seed: 11, netSeed: 8, delay: 2, lat: 3, jit: 2, perda: 0.05, quadros: 3600, apagao: [1500, 1800] });

// estado diferente nos dois PCs: o resumo tem que acusar
{
  const L = partida({ p1: 'tom', p2: 'jailson', seed: 8, netSeed: 4, delay: 3, lat: 2, jit: 0, perda: 0, quadros: 30 });
  L[1].B.f[0].hp -= 1;
  FF.Net.passo(L[0].B, L[0].lock, 0);
  for (let k = 0; k < 200; k++) {
    for (const l of L) l.lock.receive({ t: 'in', f: l.lock.frame + 40, m: new Array(60).fill(0) });
    for (const l of L) FF.Net.passo(l.B, l.lock, 0);
    if (L[0].lock.frame % 60 === 1) {
      L[0].lock.onHash({ t: 'h', f: L[0].lock.frame - 1, h: FF.Sync.hash(L[1].B) });
    }
  }
  check(L[0].lock.desync > 0, `estado diferente é detectado (dessincronizou no quadro ${L[0].lock.desync})`);
}
// ---- telas do online com duas salas falsas ligadas em memória (sem PeerJS) ----
{
  const { fakeCtx, fakeCanvas } = require('./harness');
  const ctx = fakeCtx(fakeCanvas());
  const filas = [[], []];
  const salas = [0, 1].map((k) => {
    const s = new FF.Net.Sala();
    s.anfitriao = k === 0;
    s.codigo = 'FAB-1234';
    s.estado = 'conectado';
    s.ping = 42;
    s.send = (o) => filas[1 - k].push(JSON.parse(JSON.stringify(o)));
    return s;
  });
  let telas = [];
  const rngs = [1, 1];
  // a mensagem pode trocar a tela daquele PC (ex.: "start" leva o convidado para a luta)
  const entrega = () => {
    for (const k of [0, 1]) {
      if (!filas[k].length) continue;
      if (telas[k]) FF.Scenes.go(telas[k]);
      FF.RNG.seed(rngs[k]);
      for (const d of filas[k].splice(0)) salas[k].recv(d);
      rngs[k] = FF.RNG.state();
      if (telas[k]) telas[k] = FF.Scenes.current();
    }
  };
  // cada "PC" tem a sua tela atual; o FF.Scenes é um só, então troca a tela antes de cada passo
  telas = [new FF.Scenes.OnlineSelect(salas[0]), new FF.Scenes.OnlineSelect(salas[1])];
  entrega();
  const S = FF.Scenes;
  const passo = (k, ev) => {
    S.go(telas[k]);
    FF.RNG.seed(rngs[k]);
    telas[k].update(ev || []);
    telas[k].render(ctx);
    rngs[k] = FF.RNG.state();
    telas[k] = S.current();
    entrega();
  };
  passo(0, [{ type: 'right' }, { type: 'right' }, { type: 'ok' }]); // anfitrião escolhe o 3º
  passo(1, [{ type: 'down' }, { type: 'ok' }]); // convidado escolhe outro
  check(telas[0].pick[1] && telas[1].pick[0] && telas[0].pick[1].id === telas[1].pick[1].id, `seleção simultânea: cada um vê a escolha do outro (${telas[0].pick[0].id} x ${telas[0].pick[1].id})`);
  passo(0, [{ type: 'right' }]); // arena seguinte
  passo(0, [{ type: 'down' }, { type: 'down' }, { type: 'ok' }]); // começar
  passo(1, []);
  check(telas[0] instanceof S.OnlineFight && telas[1] instanceof S.OnlineFight, 'os dois PCs entram na luta pelo "start" do anfitrião');
  const B0 = telas[0].battle, B1 = telas[1].battle;
  check(B0.seed === B1.seed && B0.arena.id === B1.arena.id && B0.f[1].id === B1.f[1].id, `mesma semente, arena (${B0.arena.id}) e lutadores nos dois`);
  for (let q = 0; q < 1200; q++) {
    passo(0, []);
    passo(1, []);
  }
  check(salas[0].lock.frame > 1000 && salas[0].lock.frame - salas[1].lock.frame <= 4 && salas[0].lock.desync < 0 && salas[1].lock.desync < 0, `luta online andou nos dois (${salas[0].lock.frame}/${salas[1].lock.frame} quadros) sem dessincronizar`);
  passo(0, [{ type: 'key', code: 'Escape' }]);
  check(telas[0].sair && !B0.paused, 'Esc no online abre "sair?" sem pausar a luta');
  passo(0, [{ type: 'down' }, { type: 'ok' }]);
  passo(1, []);
  check(telas[0] instanceof S.Online && salas[1].estado === 'caiu', `sair avisa o outro PC (${salas[1].erro})`);
}
// ---- fim da partida: placar da série, revanche direta e troca de lutador ----
{
  const { fakeCtx, fakeCanvas } = require('./harness');
  const ctx = fakeCtx(fakeCanvas());
  const S = FF.Scenes;
  const filas = [[], []];
  const salas = [0, 1].map((k) => {
    const s = new FF.Net.Sala();
    s.anfitriao = k === 0;
    s.codigo = 'FAB-4321';
    s.estado = 'conectado';
    s.send = (o) => filas[1 - k].push(JSON.parse(JSON.stringify(o)));
    return s;
  });
  const rngs = [3, 3];
  let telas = [];
  const entrega = () => {
    for (const k of [0, 1]) {
      if (!filas[k].length) continue;
      if (telas[k]) S.go(telas[k]);
      FF.RNG.seed(rngs[k]);
      for (const d of filas[k].splice(0)) salas[k].recv(d);
      rngs[k] = FF.RNG.state();
      if (telas[k]) telas[k] = S.current();
    }
  };
  const passo = (k, ev) => {
    S.go(telas[k]);
    FF.RNG.seed(rngs[k]);
    telas[k].update(ev || []);
    telas[k].render(ctx);
    rngs[k] = FF.RNG.state();
    telas[k] = S.current();
    entrega();
  };
  // luta curta e igual nos dois: 1 vitória, 2 s de relógio, P2 com menos vida (P1 ganha no tempo)
  const encurta = () => {
    for (const t of telas) {
      const B = t.battle;
      B.rules.winsNeeded = 1;
      B.timeLimit = 2;
      B.noFinisher = true;
      B.f[1].hp = Math.floor(B.f[1].hp / 2);
    }
  };
  const ateFim = () => {
    for (let q = 0; q < 6000 && !(telas[0].fimT > 0 && telas[1].fimT > 0); q++) {
      passo(0, []);
      passo(1, []);
    }
    for (let q = 0; q < 70; q++) {
      passo(0, []);
      passo(1, []);
    }
  };
  telas = [new S.OnlineSelect(salas[0]), new S.OnlineSelect(salas[1])];
  entrega();
  passo(0, [{ type: 'ok' }]);
  passo(1, [{ type: 'ok' }]);
  passo(0, [{ type: 'down' }, { type: 'down' }, { type: 'ok' }]);
  passo(1, []);
  check(telas[0] instanceof S.OnlineFight && telas[1] instanceof S.OnlineFight, 'série: primeira luta começou');
  encurta();
  const seed1 = telas[0].battle.seed;
  ateFim();
  check(telas[0].fimT > 0 && telas[1].fimT > 0 && telas[0].vencedor === telas[1].vencedor && telas[0].sala.lock.desync < 0, `série: a luta acabou igual nos dois (vencedor P${telas[0].vencedor + 1})`);
  check(salas[0].placar.join('x') === salas[1].placar.join('x') && salas[0].placar[0] + salas[0].placar[1] === 1, `série: placar ${salas[0].placar.join(' x ')} nos dois`);
  passo(0, [{ type: 'ok' }]); // anfitrião pede revanche
  check(telas[0] instanceof S.OnlineFight && telas[0].fimT > 0, 'revanche: um só pedindo ainda não começa');
  passo(1, [{ type: 'ok' }]); // convidado topa
  passo(0, []);
  check(telas[0] instanceof S.OnlineFight && telas[1] instanceof S.OnlineFight && !telas[0].fimT && !telas[1].fimT && telas[0].battle.seed === telas[1].battle.seed && telas[0].battle.seed !== seed1, 'revanche direta: luta nova nos dois sem passar pela seleção (semente nova, igual nos dois)');
  check(telas[0].battle.f[0].id === telas[1].battle.f[0].id && telas[0].battle.arena.id === telas[1].battle.arena.id, 'revanche: mesmos lutadores e arena');
  encurta();
  ateFim();
  check(salas[0].placar.join('x') === salas[1].placar.join('x') && salas[0].placar[0] + salas[0].placar[1] === 2, `série: placar ${salas[0].placar.join(' x ')} depois da revanche`);
  passo(1, [{ type: 'down' }, { type: 'ok' }]); // convidado quer trocar de lutador
  passo(0, []);
  check(telas[0] instanceof S.OnlineSelect && telas[1] instanceof S.OnlineSelect, 'trocar de lutador: os dois voltam para a seleção');
  passo(0, [{ type: 'right' }]);
  passo(1, []);
  check(telas[1].outroId === telas[0].lista[telas[0].cur[0]], 'seleção depois da troca: o cursor do outro chega (mensagens não se perdem na troca de tela)');
}
// ---- sala: o anfitrião aceita ou recusa quem entrou ----
{
  const par = () => {
    const filas = [[], []];
    const salas = [0, 1].map((k) => {
      const s = new FF.Net.Sala();
      s.anfitriao = k === 0;
      s.codigo = 'FAB-5555';
      s.estado = k === 0 ? 'esperando' : 'conectando';
      s.conn = { open: true, close() {} };
      s.send = (o) => filas[1 - k].push(JSON.parse(JSON.stringify(o)));
      return s;
    });
    const entrega = () => {
      for (let i = 0; i < 4; i++) for (const k of [0, 1]) for (const d of filas[k].splice(0)) salas[k].recv(d);
    };
    salas[0].send({ t: 'oi', v: FF.Net.versao() });
    salas[1].send({ t: 'oi', v: FF.Net.versao() });
    entrega();
    return { salas, entrega };
  };
  {
    const { salas, entrega } = par();
    check(salas[0].estado === 'pedido' && salas[1].estado === 'aguardando', `entrou na sala: o anfitrião decide (${salas[0].estado}/${salas[1].estado})`);
    salas[0].aceitar();
    entrega();
    check(salas[0].estado === 'conectado' && salas[1].estado === 'conectado' && salas[0].sessao && salas[0].sessao === salas[1].sessao, 'aceitou: os dois conectados com a mesma senha da partida');
  }
  {
    const { salas, entrega } = par();
    salas[0].recusar();
    entrega();
    check(salas[0].estado === 'esperando' && salas[1].estado === 'erro', `recusou: a sala continua aberta e o outro recebe o aviso (${salas[1].erro})`);
  }
  // ---- reconexão: a conexão cai no meio da partida e volta com a senha ----
  {
    const { salas, entrega } = par();
    salas[0].aceitar();
    entrega();
    for (const s of salas) s.emPartida = true;
    salas[0].cair('A conexão com o outro jogador caiu.');
    salas[1].cair('A conexão com o outro jogador caiu.');
    check(salas[0].estado === 'reconectando' && salas[1].estado === 'reconectando', 'no meio da partida, cair vira "reconectando"');
    // conexão de mentira (como a do PeerJS): o que o anfitrião manda por ela fica em "recebeu"
    const conexao = () => ({ open: true, h: {}, recebeu: [], on(e, f) { this.h[e] = f; }, close() { this.open = false; }, send(o) { this.recebeu.push(JSON.parse(JSON.stringify(o))); } });
    const host = salas[0];
    const enviaHost = host.send;
    delete host.send; // usa o send de verdade, pela conexão atual
    salas[1].conn = { open: true, close() {} };
    // um estranho conecta no mesmo código durante a reconexão
    const estranho = conexao();
    host.candidata(estranho);
    estranho.h.data({ t: 'in', f: 5, m: [255, 255] });
    estranho.h.data({ t: 'oi', v: FF.Net.versao() });
    check(host.estado === 'reconectando' && host.conn !== estranho && !estranho.recebeu.some((m) => m.s) && !estranho.open, 'estranho na reconexão: não entra, não recebe a senha e é desligado');
    const errada = conexao();
    host.candidata(errada);
    errada.h.data({ t: 'oi', v: FF.Net.versao(), s: 'senha-errada' });
    check(host.estado === 'reconectando' && host.conn !== errada, 'senha errada não entra na partida');
    // o convidado de verdade volta com a senha
    const volta = conexao();
    host.candidata(volta);
    volta.h.data({ t: 'oi', v: FF.Net.versao(), s: salas[1].sessao });
    check(host.estado === 'conectado' && host.conn === volta && volta.recebeu.some((m) => m.t === 'aceito' && m.volta), 'voltou com a senha certa: o anfitrião aceita e segue a mesma partida');
    salas[1].recv(volta.recebeu.find((m) => m.t === 'aceito'));
    check(salas[1].estado === 'conectado', 'o convidado recebe o aceite e volta também');
    host.send = enviaHost;
    salas[1].recv({ t: 'tchau' });
    check(salas[1].estado === 'caiu', 'tchau depois de voltar encerra sem tentar reconectar');
    for (const s of salas) s.limpar();
  }
  {
    const { salas, entrega } = par();
    salas[0].aceitar();
    entrega();
    for (const s of salas) s.emPartida = true;
    salas[0].recv({ t: 'tchau' });
    check(salas[0].estado === 'caiu', 'saiu de propósito (tchau): não tenta reconectar');
  }
}
// ---- mensagens malformadas do outro PC não quebram nada ----
{
  const { fakeCtx, fakeCanvas } = require('./harness');
  const ctx = fakeCtx(fakeCanvas());
  const s = new FF.Net.Sala();
  s.anfitriao = false;
  s.codigo = 'FAB-0001';
  s.estado = 'conectado';
  s.send = () => {};
  const sel = new FF.Scenes.OnlineSelect(s);
  FF.Scenes.go(sel);
  for (const d of [{ t: 'cur', id: 'constructor' }, { t: 'pick', id: '__proto__', colors: { outfit: 'constructor' } }, { t: 'cfg', arena: 99, rodadas: -1 }]) s.recv(d);
  let erro = null;
  try {
    sel.render(ctx);
  } catch (e) {
    erro = e.message;
  }
  check(!erro && !sel.pick[0] && sel.arena === 0, `cursor, escolha e arena inválidos são ignorados${erro ? ' (' + erro + ')' : ''}`);
  s.recv({ t: 'start', p1: 'ninguem', p2: 'tom', arena: 'fabrica', seed: 1, delay: 5e7 });
  check(s.estado === 'erro' && FF.Scenes.current() === sel, `start inválido encerra com aviso (${s.erro})`);
  const L = new FF.Net.Lockstep({ slot: 0, delay: 5e7, send: () => {} });
  check(L.delay === 8, 'atraso absurdo é limitado a 8 quadros');
}
console.log(fail ? `\n${fail} verificação(ões) falharam` : '\nrede ok');
process.exitCode = fail ? 1 : 0;
