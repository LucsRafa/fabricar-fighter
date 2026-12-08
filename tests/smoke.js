// Teste de fumaça: lutas CPU x CPU em todas as arenas até o fim.
// Uso: node build.js && node tests/smoke.js
const { FF, fakeCtx, fakeCanvas } = require('./harness');
const ctx = fakeCtx(fakeCanvas());
const ids = FF.Chars.list;
let hz = 0, fights = 0, finishers = 0, sigs = 0, hazards = 0, steps = 0, breakers = 0, chases = 0;
const arenas = FF.Arena.LIST;
for (let i = 0; i < ids.length; i++) {
  const p1 = ids[i], p2 = ids[(i + 3) % ids.length];
  const arena = arenas[i % arenas.length];
  let winner = null;
  const B = new FF.Battle({ mode: 'cpu', p1, p2, difficulty: 'hard', arena, cpuBoth: true, cpuLevel0: 'hard', onFinish: (w) => (winner = w) });
  for (let t = 0; t < 60 * 60 * 6 && winner === null; t++) {
    B.update();
    for (const f of B.f) {
      if (false) chases++;
    }
    if (t % 7 === 0) B.render(ctx);
    if (B.finisher && B.finisher.phase === 'sig' && B.finisher.st === 1) sigs++;
  }
  fights++;
  steps += B.stats.steps || 0;
  if (B.finishResult) finishers++;
  hazards += B.hazardKOs[0] + B.hazardKOs[1];
  chases += B.stats.chases || 0;
  hz += B.stats.hazards || 0;
  breakers += 4 - B.f[0].breakers - B.f[1].breakers;
  console.log(`${p1} x ${p2} (${arena}): vencedor ${winner === null ? 'NENHUM (travou)' : B.f[winner].id}, rounds ${B.rounds.wins.join('x')}, fechamento ${B.finishResult ? B.finishResult.rank + ' cadeia ' + B.finishResult.chain : '—'}, ângulo final ${(B.arena.theta * 57.3).toFixed(0)}°`);
  if (winner === null) process.exitCode = 1;
}
console.log(`\n${fights} lutas · ${finishers} fechamentos (${sigs} com assinatura) · passos laterais ${steps} · perseguições aéreas ${chases} · quebra-combos ${breakers} · batidas em perigo ${hz} · nocautes de arena ${hazards}`);

// chefe da torre e capítulo com regra de tempo
for (const extra of [
  { p1: 'jailson', p2: 'jailson', arena: 'servidor', boss: { name: 'BUG DE PRODUÇÃO', hp: 150 }, colors2: FF.Modes.BOSS_COLORS },
  { p1: 'jailson', p2: 'tom', arena: 'servidor', timeLimit: 45, rules: { p2HpMul: 1.3, p1Meter: 100 } },
]) {
  let winner = null;
  const B = new FF.Battle(Object.assign({ mode: 'cpu', difficulty: 'hard', cpuBoth: true, cpuLevel0: 'hard', onFinish: (w) => (winner = w) }, extra));
  const hp0 = B.f[1].def.hp;
  let maxT = 0;
  for (let t = 0; t < 60 * 60 * 6 && winner === null; t++) { B.update(); if (t === 5) maxT = B.rounds.timer; if (t % 9 === 0) B.render(ctx); }
  console.log(`${extra.boss ? 'CHEFE ' + B.f[1].def.name : 'regra de tempo'}: vida P2 ${hp0}, timer inicial ${(maxT / 60).toFixed(0)}s, vencedor ${winner === null ? 'NENHUM' : B.f[winner].def.name}`);
  if (winner === null) process.exitCode = 1;
}
