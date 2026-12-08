// Especiais novos: "Chama o Uber" (Marcelão) e "Gaiola de Fumaça" (Thiago).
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
  const { B, a, o } = setup('thiago', 'tom', 700);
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
  const { B, a, o } = setup('thiago', 'tom', 700);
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
  const { B, a, o } = setup('thiago', 'tom', 700);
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
console.log(fail ? `\n${fail} verificação(ões) falharam` : '\nespeciais novos ok');
process.exitCode = fail ? 1 : 0;
