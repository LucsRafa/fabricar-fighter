// Determinismo da lógica (base do modo online): duas lutas com a MESMA semente e as MESMAS
// entradas precisam ter o mesmo hash em todo quadro, mesmo com o Math.random (só visual)
// em outra sequência e o desenho rodando em outro ritmo.
// Uso: node build.js && node tests/determinismo.js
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
// entradas "de gente": segura direção e aperta botões por alguns quadros
function gerador(seed) {
  const r = mulberry(seed);
  let m = 0, left = 0;
  return () => {
    if (--left <= 0) {
      left = 2 + Math.floor(r() * 14);
      m = 0;
      const dir = Math.floor(r() * 9);
      if (dir % 3 === 0) m |= 1 << A.indexOf('left');
      if (dir % 3 === 2) m |= 1 << A.indexOf('right');
      if (dir < 3) m |= 1 << A.indexOf('up');
      if (dir >= 6) m |= 1 << A.indexOf('down');
      if (r() < 0.55) m |= 1 << (4 + Math.floor(r() * (A.length - 4)));
    }
    return m;
  };
}
const QUADROS = 3 * 60 * 60; // 3 minutos
// o "outro PC": desenho em 2D, 3D leve, movimento reduzido, e a troca de motor no meio da luta
// (o monitor de FPS e a perda do contexto WebGL mudam isso num PC só)
const GL0 = FF.GL.ok;
function ambiente(k, outroPC) {
  FF.GL.ok = outroPC ? k % 2 === 0 : GL0;
  FF.lite = outroPC && k % 3 === 1;
  FF.reduced = outroPC && k % 4 === 2;
  FF.force2D = outroPC && k > 6000;
}
// encadeia partidas (semente+n) até fechar os 3 minutos
function luta(cfg, mathSeed, desenhaACada, outroPC) {
  Math.random = mulberry(mathSeed); // o visual pode sortear à vontade: a lógica não pode depender disso
  const gens = [gerador(cfg.seed * 7 + 1), gerador(cfg.seed * 7 + 2)];
  const hashes = [];
  let q = 0, partidas = 0, rounds = 0, B = null;
  while (q < QUADROS) {
    B = new FF.Battle(Object.assign({ mode: cfg.cpu ? 'cpu' : 'vs', difficulty: 'hard', arena: cfg.arena, seed: cfg.seed + partidas, rules: { p1HpMul: 2.5, p2HpMul: 2.5 }, onFinish: () => {} }, cfg.cpu ? { cpuBoth: true, cpuLevel0: 'hard' } : {}, { p1: cfg.p1, p2: cfg.p2 }));
    partidas++;
    if (!cfg.cpu) for (const inp of B.inputs) inp.virtual = { out: {} };
    for (; q < QUADROS && !B.done; q++) {
      ambiente(q, outroPC);
      if (!cfg.cpu) B.inputs.forEach((inp, i) => (inp.virtual.out = FF.Sync.unmask(gens[i]())));
      B.update();
      if (desenhaACada && q % desenhaACada === 0 && !(outroPC && FF.GL.ok)) B.render(ctx); // sem WebGL no Node: com o 3D "ligado" só a lógica roda
      if (q % 60 === 59) hashes.push(FF.Sync.hash(B));
    }
    rounds += B.rounds.round;
  }
  ambiente(0, false);
  return { hashes, B, q, partidas, rounds };
}
const LUTAS = [
  { p1: 'andinho', p2: 'marcelao', arena: 'fabrica', seed: 11 },
  { p1: 'jailson', p2: 'cigarrao', arena: 'fabrica', seed: 22 },
  { p1: 'marcus', p2: 'tom', arena: 'fabrica', seed: 33 },
  { p1: 'ed', p2: 'lucas', arena: 'fabrica', seed: 44 },
  { p1: 'rodolfo', p2: 'andinho', arena: 'fabrica', seed: 55, cpu: true },
];
const t0 = Date.now();
for (const cfg of LUTAS) {
  const a = luta(cfg, 1001, 1, false);
  const b = luta(cfg, 2002, 3, true);
  let div = -1;
  for (let i = 0; i < Math.max(a.hashes.length, b.hashes.length); i++)
    if (a.hashes[i] !== b.hashes[i]) {
      div = i;
      break;
    }
  const nome = `${cfg.p1} x ${cfg.p2}${cfg.cpu ? ' (CPU x CPU)' : ''}`;
  check(div < 0, `${nome}: ${a.q} quadros (${(a.q / 3600).toFixed(1)} min, ${a.partidas} partida(s), ${a.rounds} rounds), ${a.hashes.length} hashes iguais, último ${(a.hashes[a.hashes.length - 1] || 0).toString(16)}${div >= 0 ? ` · divergiu no segundo ${div + 1}` : ''}`);
  // semente diferente tem que dar outra luta (senão o teste não prova nada)
  const c = luta(Object.assign({}, cfg, { seed: cfg.seed + 100 }), 1001, 0, false);
  check(c.hashes.join() !== a.hashes.join(), `${nome}: outra semente muda a luta`);
}
console.log(`\n${LUTAS.length} lutas de 3 min em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log(fail ? `\n${fail} verificação(ões) falharam` : '\ndeterminismo ok');
process.exitCode = fail ? 1 : 0;
