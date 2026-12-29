// Especiais novos: "Chama o Uber" (Marcelão), "Gaiola de Fumaça" (Cigarrão) e "Chamado no GLPI" (Ed).
// Uso: node build.js && node tests/supers.js
const { FF, fakeCtx, fakeCanvas } = require('./harness');
const ctx = fakeCtx(fakeCanvas());
let fail = 0;
const check = (ok, msg) => {
  console.log((ok ? 'ok · ' : 'FALHOU · ') + msg);
  if (!ok) fail++;
};
// luta sem CPU: só o especial age (o rival fica parado no chão)
function setup(p1, p2, gap) {
  const B = new FF.Battle({ mode: 'vs', p1, p2, difficulty: 'normal', arena: 'fabrica', onFinish: () => {} });
  while (B.rounds.phase !== 'fight') B.update();
  const [a, o] = B.f;
  a.x = FF.STAGE_W / 2 - gap / 2;
  o.x = FF.STAGE_W / 2 + gap / 2;
  a.meter = 100;
  FF.Specials.startSuper(a);
  return { B, a, o };
}
const run = (B, n, each) => {
  for (let t = 0; t < n; t++) {
    B.update();
    if (each) each(t);
    if (t % 5 === 0) B.render(ctx);
  }
};

// ---- Uber: 4 passadas de 7 = 28 de dano, Vitor e carro aparecem, rival termina no chão ----
{
  const { B, a, o } = setup('marcelao', 'andinho', 600);
  const hp0 = o.hp;
  let sawVitor = false, sawCar = false, hidden = false, maxPasses = 0;
  run(B, 400, () => {
    if (a.uber) {
      sawVitor = sawVitor || !!a.uber.vitor;
      sawCar = sawCar || !!a.uber.car;
      hidden = hidden || a.uber.hide;
      maxPasses = Math.max(maxPasses, a.uber.passes);
    }
  });
  check(sawVitor && sawCar && hidden, 'Uber: Vitor chega, o carro encosta e os dois embarcam');
  check(maxPasses === 4, `Uber: passa por cima 4 vezes (passou ${maxPasses})`);
  check(Math.abs(hp0 - o.hp - 28) < 0.01, `Uber: 28 de dano no total (tirou ${(hp0 - o.hp).toFixed(2)})`);
  check(a.uber === null && a.state !== 'super', 'Uber: Marcelão volta ao normal no fim');
  check(o.squash === 0, 'Uber: rival desamassa no fim');
}
// ---- Uber erra em quem está no alto do pulo ----
{
  const { B, a, o } = setup('marcelao', 'andinho', 600);
  const hp0 = o.hp;
  run(B, 400, () => {
    if (a.uber && !a.uber.caught && !a.uber.missed) {
      o.airborne = true;
      o.y = -260;
      o.vy = 0;
    }
  });
  check(o.hp === hp0, 'Uber: quem está no alto do pulo escapa (sem dano)');
}
// ---- Uber interrompido com o rival pego: nada fica preso ----
{
  const { B, a, o } = setup('marcelao', 'andinho', 600);
  let hit = false;
  run(B, 400, () => {
    if (!hit && a.uber && a.uber.caught) {
      hit = true;
      a.setState('hitstun', true);
    }
  });
  check(hit, 'Uber interrompido: o rival chegou a ser pego');
  check(a.uber === null && !a.superActive, 'Uber interrompido: Marcelão sai do carro e pode usar o especial de novo');
  check(o.state !== 'thrown' && o.squash === 0, `Uber interrompido: rival não fica preso (estado ${o.state})`);
}
// ---- Fumaça: 30 de vida em 4 s presos + 2 por segundo por 6 s ----
{
  const { B, a, o } = setup('cigarrao', 'tom', 700);
  const hp0 = o.hp;
  let cagedAt = -1, freedAt = -1, dotEnd = -1, hpAtFree = 0, triedToAct = false;
  run(B, 900, (t) => {
    if (o.caged > 0 && cagedAt < 0) cagedAt = t;
    if (cagedAt >= 0 && freedAt < 0 && o.caged === 0) {
      freedAt = t;
      hpAtFree = o.hp;
    }
    if (freedAt >= 0 && dotEnd < 0 && o.smokeDot === 0) dotEnd = t;
    if (o.caged > 0 && o.state !== 'caged') triedToAct = true;
  });
  check(cagedAt >= 0, 'Fumaça: a nuvem prende o rival na gaiola');
  check(Math.abs(freedAt - cagedAt - 240) <= 1, `Fumaça: fica 4 s preso (${freedAt - cagedAt} quadros)`);
  check(Math.abs(hp0 - hpAtFree - 30) < 0.05, `Fumaça: perde 30 dentro da gaiola (perdeu ${(hp0 - hpAtFree).toFixed(2)})`);
  check(Math.abs(dotEnd - freedAt - 360) <= 1, `Fumaça: intoxicado por 6 s (${dotEnd - freedAt} quadros)`);
  check(Math.abs(hpAtFree - o.hp - 12) < 0.05, `Fumaça: perde 2 por segundo depois (perdeu ${(hpAtFree - o.hp).toFixed(2)})`);
  check(!triedToAct, 'Fumaça: não consegue agir preso');
  check(o.isInvulnerable() === false && o.state !== 'caged', 'Fumaça: volta ao normal no fim');
}
// ---- Fumaça pode nocautear ----
{
  const { B, a, o } = setup('cigarrao', 'tom', 700);
  o.hp = 10;
  let ko = false;
  run(B, 400, () => (ko = ko || (o.hp <= 0 && B.rounds.phase === 'ko')));
  check(ko, 'Fumaça: nocauteia quem tem pouca vida');
}
// ---- Fechamento começa com o Uber em curso: tudo volta ao normal ----
{
  const { B, a, o } = setup('marcelao', 'andinho', 600);
  let started = false;
  run(B, 300, () => {
    if (!started && a.uber && a.uber.caught) {
      started = true;
      B.finisher = new FF.Finisher.Finisher(B, 0);
      B.finisher.start();
    }
  });
  check(started, 'Fechamento: começou com o rival pego pelo Uber');
  check(!a.uber || !a.uber.hide, 'Fechamento: Marcelão não fica escondido no carro');
  check(o.state !== 'thrown' && o.squash === 0, `Fechamento: rival não fica preso (estado ${o.state})`);
}
// ---- tempo acaba com o rival na gaiola e pouca vida: sem K.O. silencioso ----
{
  const { B, a, o } = setup('cigarrao', 'tom', 700);
  let set = false, hpAtEnd = -1, minHp = 999, sawTimeover = false, cagedAfter = false;
  run(B, 200, () => {
    if (!set && o.caged > 0) {
      set = true;
      o.hp = 6;
      a.hp = 3; // o rival vence no tempo
      B.rounds.timer = 2;
    }
    if (set && B.rounds.phase === 'timeover') {
      if (!sawTimeover) hpAtEnd = o.hp;
      sawTimeover = true;
      minHp = Math.min(minHp, o.hp);
      if (B.rounds.t > 1 && (o.caged > 0 || o.state === 'caged')) cagedAfter = true;
    }
  });
  check(set && sawTimeover, 'Tempo esgotado: o tempo acabou com o rival na gaiola');
  check(minHp >= hpAtEnd - 0.01 && minHp > 0, `Tempo esgotado: a fumaça para de tirar vida (${hpAtEnd.toFixed(2)} → ${minHp.toFixed(2)})`);
  check(!cagedAfter, 'Tempo esgotado: o rival sai da gaiola');
}
// ---- GLPI: come a bolacha, robô pega o Ed e bate 4 vezes de 7 = 28 ----
{
  const { B, a, o } = setup('ed', 'andinho', 500);
  const hp0 = o.hp;
  let sawOreo = false, sawBot = false, held = false, maxHits = 0, maxSpin = 0, edHigh = 0;
  run(B, 500, () => {
    if (a.glpi) {
      sawOreo = sawOreo || a.prop === 'oreo';
      sawBot = sawBot || !!a.glpi.bot;
      held = held || a.glpi.held;
      maxHits = Math.max(maxHits, a.glpi.hits);
      maxSpin = Math.max(maxSpin, Math.abs(a.spinZ || 0));
      edHigh = Math.min(edHigh, a.y);
    }
  });
  check(sawOreo && sawBot && held, 'GLPI: Ed come a bolacha, o robô chega e pega o Ed');
  check(maxSpin > 2.5 && edHigh < -200, `GLPI: Ed vira espada de cabeça para baixo (giro ${maxSpin.toFixed(2)}, altura ${edHigh.toFixed(0)})`);
  check(maxHits === 4, `GLPI: 4 golpes (deu ${maxHits})`);
  check(Math.abs(hp0 - o.hp - 28) < 0.01, `GLPI: 28 de dano no total (tirou ${(hp0 - o.hp).toFixed(2)})`);
  check(a.glpi === null && a.state !== 'super' && a.y === 0 && !a.spinZ && a.prop === null, 'GLPI: Ed volta ao chão, de pé, sem a bolacha');
  check(o.state !== 'thrown' && o.squash === 0, `GLPI: rival não fica preso (estado ${o.state})`);
}
// ---- GLPI erra em quem está no alto do pulo ----
{
  const { B, a, o } = setup('ed', 'andinho', 500);
  const hp0 = o.hp;
  run(B, 500, () => {
    if (a.glpi && !a.glpi.caught && !a.glpi.missed && a.glpi.swing >= 0) {
      o.airborne = true;
      o.y = -260;
      o.vy = 0;
    }
  });
  check(o.hp === hp0, 'GLPI: quem está no alto do pulo escapa (sem dano)');
  check(a.glpi === null && a.state !== 'super' && a.y === 0, 'GLPI: depois de errar, o Ed volta ao normal');
}
// ---- GLPI interrompido (Fechamento no meio): nada fica preso ----
{
  const { B, a, o } = setup('ed', 'andinho', 500);
  let started = false;
  run(B, 400, () => {
    if (!started && a.glpi && a.glpi.caught) {
      started = true;
      B.finisher = new FF.Finisher.Finisher(B, 0);
      B.finisher.start();
    }
  });
  check(started, 'GLPI + Fechamento: começou com o rival pego');
  check(!a.glpi && !a.spinZ && a.y === 0 && a.state !== 'super', `GLPI + Fechamento: Ed não fica pendurado nem preso no especial (y ${a.y}, estado ${a.state})`);
  check(o.state !== 'thrown' && o.squash === 0, `GLPI + Fechamento: rival não fica preso (estado ${o.state})`);
}
// ---- GLPI derruba quem tem pouca vida ----
{
  const { B, a, o } = setup('ed', 'andinho', 500);
  let ko = false;
  run(B, 400, () => {
    if (a.glpi && a.glpi.caught && o.hp > 5) o.hp = 5;
    if (B.rounds.phase === 'ko') ko = true;
  });
  check(ko, 'GLPI: nocauteia quem tem pouca vida');
  check(!a.glpi && a.y === 0 && !a.spinZ, 'GLPI: depois do K.O. o Ed fica de pé no chão');
}
// ---- GLPI: tempo esgota no meio dos golpes: ninguém apanha depois do fim ----
{
  const { B, a, o } = setup('ed', 'andinho', 500);
  let set = false, hpAtEnd = -1, minHp = 999, sawTimeover = false;
  run(B, 400, () => {
    if (!set && a.glpi && a.glpi.caught) {
      set = true;
      o.hp = 20;
      a.hp = 15; // o rival vence no tempo
      B.rounds.timer = 0.01;
    }
    if (set && B.rounds.phase === 'timeover') {
      if (!sawTimeover) hpAtEnd = o.hp;
      sawTimeover = true;
      minHp = Math.min(minHp, o.hp);
    }
  });
  check(set && sawTimeover, 'GLPI + tempo esgotado: o tempo acabou com o rival pego');
  check(minHp >= hpAtEnd - 0.01 && minHp > 0, `GLPI + tempo esgotado: o robô para de bater (${hpAtEnd.toFixed(2)} → ${minHp.toFixed(2)})`);
}
// ---- GLPI: o Ed cai por dano contínuo no meio do especial ----
{
  const { B, a, o } = setup('ed', 'cigarrao', 500);
  let set = false, hungAfterKO = false, oppHit = false, hpO = 0;
  run(B, 300, () => {
    if (!set && a.glpi && a.glpi.held) {
      set = true;
      a.hp = 0.5;
      a.smokeDot = 120;
      hpO = o.hp;
    }
    if (set && B.rounds.phase === 'ko') {
      if (B.rounds.t > 2 && (a.state === 'super' || a.y < 0 || a.glpi)) hungAfterKO = true;
      if (o.hp < hpO - 0.01) oppHit = true;
    }
  });
  check(set, 'GLPI + K.O. do Ed: o Ed foi pego pela fumaça pendurado');
  check(!hungAfterKO, 'GLPI + K.O. do Ed: o Ed não fica pendurado nem no especial depois do K.O.');
  check(!oppHit, 'GLPI + K.O. do Ed: o rival não apanha depois do K.O.');
}
// ---- Lucas (ADM): cena de anime, rival deitado chorando e luta decidida na hora ----
{
  let winner = null;
  const B = new FF.Battle({ mode: 'vs', p1: 'lucas', p2: 'marcelao', difficulty: 'normal', arena: 'fabrica', onFinish: (w) => (winner = w) });
  while (B.rounds.phase !== 'fight') B.update();
  const [a, o] = B.f;
  a.x = FF.STAGE_W / 2 - 900;
  o.x = FF.STAGE_W / 2 + 300;
  o.airborne = true;
  o.y = -300; // nem no alto do pulo escapa
  a.meter = 100;
  FF.Specials.startSuper(a);
  let sawCine = false, covered = false, cried = false, finisher = false;
  for (let t = 0; t < 1200 && winner === null; t++) {
    B.update();
    if (B.cine) sawCine = true;
    if (FF.Specials.cineCovers(B)) covered = true;
    if (o.cryT > 0 && o.state === 'knockdown') cried = true;
    if (B.finisher) finisher = true;
    if (t % 5 === 0) B.render(ctx);
  }
  check(sawCine && covered, 'ADM: a cena de anime abre e cobre a tela');
  check(cried, 'ADM: o rival deita no chão chorando');
  check(o.hp <= 0, 'ADM: rival zerado (hit kill)');
  check(winner === 0 && B.rounds.wins[0] >= 2, `ADM: a luta inteira acaba com o Lucas vencendo no primeiro round (vencedor ${winner})`);
  check(!finisher, 'ADM: sem Fechamento depois');
  check(!a.adm && !B.cine && a.state !== 'super', 'ADM: Lucas sai do especial limpo');
}
// ---- Lucas (ADM) começa com o especial pronto e a cena dura o bastante para ler ----
{
  const B = new FF.Battle({ mode: 'vs', p1: 'andinho', p2: 'lucas', difficulty: 'normal', arena: 'fabrica', onFinish: () => {} });
  check(B.f[1].meter === 100 && B.f[0].meter === 0, 'ADM: Lucas entra na luta com a barra cheia (o rival não)');
  while (B.rounds.phase !== 'fight') B.update();
  FF.Specials.startSuper(B.f[1]);
  let firstCry = -1, line = '';
  for (let t = 0; t < 1500 && firstCry < 0; t++) {
    B.update();
    if (B.cine) line = B.cine.line;
    if (B.cine && B.cine.cryAt) firstCry = B.cine.cryAt;
    if (t % 6 === 0) B.render(ctx);
  }
  const need = 24 + line.length / FF.Specials.ADM_TYPE + FF.Specials.ADM_HOLD;
  check(firstCry >= need, `ADM: a frase fica na tela até dar para ler (${firstCry} quadros, mínimo ${Math.round(need)})`);
}
// ---- trajes temáticos e frase do Lucas conforme a roupa do rival ----
{
  const saved = Object.assign({}, FF.Save.data.costume);
  const want = { marcus: ['outfit:marcus-noel', 'Papai Noel'], cigarrao: ['outfit:cigarrao-verdao', 'Mundial'], jailson: ['outfit:jailson-pijama', 'pijama'], andinho: ['skin:andinho-marujo', 'mexilhão'], marcelao: ['skin:marcelao-heroi', 'sereia'] };
  for (const id in want) {
    FF.Save.data.costume[id] = want[id][0];
    const colors = FF.Modes.colorsFor(id);
    const B = new FF.Battle({ mode: 'vs', p1: 'lucas', p2: id, colors2: colors, difficulty: 'normal', arena: 'fabrica', onFinish: () => {} });
    for (let t = 0; t < 20; t++) B.update();
    B.render(ctx);
    const line = FF.Specials.admLine(B.f[1]);
    check(!!colors && line.indexOf(want[id][1]) >= 0, `ADM: frase com o traje de ${id}: "${line}"`);
  }
  FF.Save.data.costume = { marcus: 'default' };
  const plain = FF.Specials.admLine(new FF.Battle({ mode: 'vs', p1: 'lucas', p2: 'marcus', difficulty: 'normal', arena: 'fabrica', onFinish: () => {} }).f[1]);
  check(plain.indexOf('compila') >= 0, 'ADM: sem traje, frase normal do Marcus');
  check(['marcus', 'cigarrao', 'jailson'].every((id) => new FF.Scenes.Wardrobe().options(id).some((o) => o.id.indexOf('outfit:') === 0)), 'Visual: trajes aparecem para Marcus, Cigarrão e Jailson');
  FF.Save.data.costume = saved;
}
// ---- Lucas (ADM) no treino: não trava a sessão ----
{
  const B = new FF.Battle({ mode: 'training', p1: 'lucas', p2: 'ed', difficulty: 'normal', arena: 'fabrica', onFinish: () => {} });
  while (B.rounds.phase !== 'fight') B.update();
  const [a, o] = B.f;
  a.meter = 100;
  FF.Specials.startSuper(a);
  for (let t = 0; t < 600; t++) {
    B.update();
    if (t % 7 === 0) B.render(ctx);
  }
  check(!B.cine && !B.freeze && a.state !== 'super' && o.hp === o.def.hp, 'ADM no treino: cena termina e o alvo volta com vida cheia');
}
// ---- Lucas (ADM): seleção só mostra depois do código ----
{
  FF.secretLucas = false;
  const sel = new FF.Scenes.Select('cpu');
  const n0 = sel.secretFilter([]).length;
  void n0;
  const key = (code, type) => ({ type: type || 'key', code, src: 'kb', player: 0 });
  const hidden = !FF.Scenes.current || true;
  sel.update([key('KeyL')]);
  const out = sel.secretFilter([key('KeyU', 'ok'), key('KeyU')]);
  const okSwallowed = !out.some((e) => e.type === 'ok');
  sel.update([key('KeyC')]);
  check(hidden && FF.secretLucas === true, 'Seleção: L U C revela o Lucas (ADM)');
  check(okSwallowed, 'Seleção: o U do código não confirma o lutador');
  check(FF.Chars.list.indexOf('lucas') < 0, 'Seleção: o Lucas não entra na lista normal (CPU e torre não sorteiam)');
  FF.secretLucas = false;
  const sel2 = new FF.Scenes.Select('vs');
  sel2.update([{ type: 'back', src: 'pad', player: 0 }, { type: 'secret', src: 'pad', player: 0 }]);
  check(FF.secretLucas === true, 'Seleção: ◯ + △ no controle revela o Lucas sem voltar ao título');
  FF.secretLucas = false;
  const sel3 = new FF.Scenes.Select('vs');
  let backs = 0;
  for (let t = 0; t < 12; t++) {
    const inp = t < 2 ? [{ type: 'back', src: 'pad', player: 0 }] : [];
    backs += sel3.secretFilter(inp).filter((e) => e.type === 'back').length;
  }
  check(backs === 1, `Seleção: dois ◯ seguidos no controle viram um "voltar" só (saíram ${backs})`);
}
// ---- apanhar no meio do super não deixa o objeto na mão (notebook do Andinho, raquete do Rodolfo) ----
for (const [id, prop, quando] of [['andinho', 'laptop', 90], ['rodolfo', 'racket', 20]]) {
  const { B, a } = setup(id, 'ed', 600);
  let tinha = false;
  run(B, quando, () => (tinha = tinha || a.prop === prop));
  a.setState('hitstun', true); // apanhou: sai do super
  a.hitstun = 10;
  run(B, 30);
  check(tinha && a.prop === null, `Super de ${id}: apanhar no meio larga o objeto (tinha ${tinha}, ficou ${a.prop})`);
}
// ---- cutscene do fechamento de cada personagem: roda e desenha até o fim, sem erro ----
for (const id of Object.keys(FF.Finisher.SIG)) {
  const rival = id === 'andinho' ? 'marcus' : 'andinho';
  const B = new FF.Battle({ mode: 'vs', p1: id, p2: rival, difficulty: 'normal', arena: 'fabrica', onFinish: () => {} });
  while (B.rounds.phase !== 'fight') B.update();
  let erro = null, fim = null;
  try {
    B.finisher = new FF.Finisher.Finisher(B, 0);
    B.finisher.start();
    for (let t = 0; t < 30; t++) B.update();
    B.finisher.signature();
    for (let t = 0; t < 420 && !fim; t++) {
      B.update();
      B.render(ctx);
      if (B.finishResult) fim = B.finishResult;
    }
  } catch (e) {
    erro = e;
  }
  const [w, l] = B.f;
  check(!erro, `Cena de ${id}: roda sem erro${erro ? ' (' + erro.message + ')' : ''}`);
  check(fim && fim.sig && fim.name === FF.Finisher.SIG[id].name, `Cena de ${id}: chega ao resultado com o fechamento`);
  check(!w.rolling && !w.tb && !w.prop && w.state !== 'super' && l.state !== 'thrown' && !l.squash, `Cena de ${id}: nada fica preso (vencedor ${w.state}, rival ${l.state})`);
}
// ---- treino: "Ver cutscene do fechamento" roda a cena e volta ao treino ----
{
  const B = new FF.Battle({ mode: 'training', p1: 'marcelao', p2: 'jailson', difficulty: 'normal', arena: 'fabrica', onFinish: () => {} });
  while (B.rounds.phase !== 'fight') B.update();
  B.trainingCutscene();
  let viuCena = false;
  for (let t = 0; t < 400; t++) {
    B.update();
    if (t % 5 === 0) B.render(ctx);
    if (B.finisher && B.finisher.phase === 'sig' && B.finisher.st > 150) viuCena = true;
  }
  const [w, l] = B.f;
  check(viuCena && !B.finisher, 'Treino: a cutscene do fechamento roda e termina');
  check(!B.finishResult && B.rounds.phase === 'fight', `Treino: continua no treino depois da cena (fase ${B.rounds.phase})`);
  check(l.hp === l.def.hp && !l.vanish && l.state === 'idle' && w.state === 'idle', `Treino: lutadores voltam inteiros (rival ${l.state}, vida ${l.hp})`);
}
console.log(fail ? `\n${fail} verificação(ões) falharam` : '\nespeciais novos ok');
process.exitCode = fail ? 1 : 0;
