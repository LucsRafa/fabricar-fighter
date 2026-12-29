// Rollback (online v2): salvar e restaurar a luta inteira tem que ser exato.
// Uma luta roda direto; a outra volta no tempo o tempo todo (salva, simula uns quadros com
// teclas erradas, restaura e refaz com as certas). As duas têm que ter o mesmo estado sempre.
// Uso: node build.js && node tests/rollback.js
const { FF, fakeCtx, fakeCanvas } = require('./harness');
const ctx = fakeCtx(fakeCanvas());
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
function entradas(seed, n) {
  const r = mulberry(seed);
  const out = [];
  let m = 0, left = 0;
  for (let i = 0; i < n; i++) {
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
    out.push(m);
  }
  return out;
}
// estado inteiro achatado (menos o que é só desenho), para comparar campo a campo
const VIS = /\.(headPos|handPos|emberPos|_[a-zA-Z0-9]+|lines|sx|sy)(\.|$)/; // sx/sy: tremida da câmera (Math.random, só visual)
const SKIP = new Set(['fx', 'battle', 'opp', 'def', 'owner', 'f', 'o', 'B', 'sigDef']);
function flat(o, pre, out, d, seen) {
  if (o === null || typeof o !== 'object') {
    if (!VIS.test(pre)) out[pre] = typeof o === 'number' ? +o.toFixed(5) : typeof o === 'function' ? 'fn' : o;
    return;
  }
  if (seen.has(o) || d > 6) return;
  seen.add(o);
  if (o instanceof Set || o instanceof Map) o = [...o];
  for (const k of Object.keys(o)) if (!SKIP.has(k)) flat(o[k], pre + '.' + k, out, d + 1, seen);
}
const estado = (B) => {
  const o = {};
  flat({ arena: B.arena, f: B.f, inputs: B.inputs, ai: B.ai, proj: B.projectiles, stands: B.stands, cine: B.cine, freeze: B.freeze, fin: B.finisher, cam: B.cam, rounds: B.rounds, time: B.time, done: B.done, msgs: B.msgs, rng: FF.RNG.state() }, 'B', o, 0, new Set());
  return o;
};
const difere = (a, b) => {
  const d = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) d.push(`${k}: ${JSON.stringify(a[k])} -> ${JSON.stringify(b[k])}`);
  return d;
};

function luta(p1, p2, seed, cpu) {
  FF.RNG.seed(1);
  const B = new FF.Battle(Object.assign({ mode: cpu ? 'cpu' : 'vs', p1, p2, arena: 'fabrica', seed, lockstep: true, difficulty: 'hard', rules: { p1HpMul: 2, p2HpMul: 2 }, onFinish: () => {} }, cpu ? { cpuBoth: true, cpuLevel0: 'hard' } : {}));
  if (!cpu) for (const inp of B.inputs) inp.virtual = { out: {} };
  return B;
}
const passo = (B, a, b) => {
  if (B.mode !== 'cpu') {
    B.inputs[0].virtual.out = FF.Sync.unmask(a);
    B.inputs[1].virtual.out = FF.Sync.unmask(b);
  }
  B.update();
};

const N = 3600;
for (const [p1, p2, seed, cpu] of [['andinho', 'marcelao', 3], ['jailson', 'cigarrao', 4], ['marcus', 'tom', 5], ['ed', 'lucas', 6], ['rodolfo', 'lucas', 7], ['cigarrao', 'andinho', 8, true]]) {
  const e0 = entradas(seed * 3, N), e1 = entradas(seed * 3 + 1, N), lixo = entradas(seed * 99, N);
  // direto
  const ref = [];
  let B = luta(p1, p2, seed, cpu);
  for (let q = 0; q < N && !B.done; q++) {
    passo(B, e0[q], e1[q]);
    if (q % 2 === 0) B.render(ctx);
    ref.push(estado(B));
  }
  // voltando no tempo: a cada 7 quadros salva, simula 1 a 8 quadros com tecla errada do P2, restaura e refaz
  const rnd = mulberry(seed);
  B = luta(p1, p2, seed, cpu);
  let bad = null, voltas = 0, maiorSnap = 0;
  for (let q = 0; q < N && !B.done && !bad; q++) {
    if (q % 7 === 3) {
      const s = FF.Snap.salvar(B);
      maiorSnap = Math.max(maiorSnap, s.objs.length);
      const k = 1 + Math.floor(rnd() * 8);
      for (let j = 0; j < k && q + j < N; j++) {
        passo(B, e0[q + j], lixo[q + j]);
        B.render(ctx);
      }
      FF.Snap.restaurar(s);
      voltas++;
    }
    passo(B, e0[q], e1[q]);
    if (q % 3 === 0) B.render(ctx);
    const d = difere(ref[q], estado(B));
    if (d.length) bad = `quadro ${q}:\n    ` + d.slice(0, 8).join('\n    ');
  }
  check(!bad, `${p1} x ${p2}${cpu ? ' (CPU)' : ''}: ${voltas} voltas no tempo, estado igual ao da luta direta (${maiorSnap} objetos salvos)${bad ? ' · ' + bad : ''}`);
}

// custo: salvar e restaurar tem que caber num quadro com folga (o rollback faz até ~9 por quadro)
{
  const B = luta('cigarrao', 'ed', 9);
  for (let q = 0; q < 600; q++) passo(B, 0, 0);
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 300; i++) FF.Snap.restaurar(FF.Snap.salvar(B));
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 300;
  check(ms < 1.5, `salvar + restaurar: ${ms.toFixed(3)} ms`);
}
console.log(fail ? `\n${fail} verificação(ões) falharam` : '\nrollback ok');
process.exitCode = fail ? 1 : 0;
