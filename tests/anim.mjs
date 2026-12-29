// Fase 2: a tabela de clips (src/render3d/anim/tabela.ts) faz o golpe "encostar" no 1º quadro ativo
// da hitbox, o tempo nunca volta durante um golpe e todo papel tem reserva até 'parado'.
// Roda direto no Node (os tipos do .ts são removidos pelo próprio Node 22.18+).
import { createRequire } from 'node:module';
import { escolher, tempo, RESERVA, GOLPE, duracaoGolpe } from '../src/render3d/anim/tabela.ts';
import { estadosAssados, estadoAssado } from '../src/render3d/anim/estados.ts';

const require = createRequire(import.meta.url);
const H = require('./harness.js');
const ok = (c, msg) => {
  if (!c) {
    console.log('FALHOU', msg);
    process.exitCode = 1;
  }
};

const { FF } = H;
const chars = FF.Chars;
let n = 0;
// golpes de cada personagem: normais + agarrão + especiais (l/m/h) + secundário
function golpes(id) {
  const def = chars[id];
  const out = Object.entries(def.moves).filter(([, m]) => m && m.hits);
  for (const sp of def.specialList || [])
    for (const forca of ['l', 'm', 'h']) {
      const m = chars.special(id, sp.id, forca);
      if (m && m.hits) out.push([sp.id + ':' + forca, m]);
    }
  const sec = chars.special(id, 'secondary', 'm');
  if (sec && sec.hits) out.push(['secondary', sec]);
  return out;
}
let nUntil = 0;
for (const id of chars.list.concat(chars.secret)) {
  for (const [k, m] of golpes(id)) {
    const f = { state: 'attack', move: m, moveFrame: 0, frameCount: 0 };
    const e = escolher(f);
    ok(e.modo === 'golpe', `${id}.${k}: modo golpe`);
    const dur = 0.8, imp = 0.4;
    const hit0 = m.hits.length ? m.hits[0].f0 : m.startup;
    f.moveFrame = hit0;
    ok(Math.abs(tempo(e, f, dur, imp) - imp * dur) < 1e-9, `${id}.${k}: impacto no quadro ${hit0}`);
    f.moveFrame = 0;
    ok(tempo(e, f, dur, imp) === 0, `${id}.${k}: começa no início do clip`);
    let prev = -1;
    const total = m.total || 40;
    for (let fr = 0; fr <= total; fr++) {
      f.moveFrame = fr;
      const t = tempo(e, f, dur, imp);
      ok(t >= prev - 1e-9 && t <= dur + 1e-9, `${id}.${k}: tempo anda para frente (quadro ${fr})`);
      prev = t;
    }
    const hit1 = m.hits.length ? m.hits[m.hits.length - 1].f1 : m.startup + 5;
    if (m.untilLand) {
      // segura a extensão no ar até pousar
      f.moveFrame = hit1 + 1;
      const a1 = tempo(e, f, dur, imp);
      f.moveFrame = hit1 + 40;
      ok(Math.abs(tempo(e, f, dur, imp) - a1) < 1e-9, `${id}.${k}: untilLand segura a pose no ar`);
      nUntil++;
    } else if (total > hit1 + 1) {
      f.moveFrame = total;
      ok(Math.abs(tempo(e, f, dur, imp) - dur) < 1e-6, `${id}.${k}: termina no fim do clip`);
    }
    // modelo assado (anim/assar.ts): clip gravado em quadros de 1/60 s com as marcas exatas do golpe;
    // o tempo tem que cair exatamente no quadro gravado (fora o untilLand, que segura no ar)
    {
      const totalA = duracaoGolpe(m); // o mesmo número de quadros que o gerador grava
      const durA = totalA / 60;
      const ultimo = m.untilLand ? hit1 : totalA;
      let pior = 0;
      for (let fr = 0; fr <= ultimo; fr++) {
        f.moveFrame = fr;
        pior = Math.max(pior, Math.abs(tempo(e, f, durA, hit0 / totalA, hit1 / totalA) - fr / 60));
      }
      ok(pior < 1e-9, `${id}.${k}: com as marcas do clip, cada quadro da lógica cai no quadro gravado`);
      ok(e.extra[0] === 'golpe:' + m.anim, `${id}.${k}: procura primeiro o clip do próprio golpe`);
    }
    n++;
  }
}
// modelo assado: o quadro gravado (por) e o quadro lido em jogo (quadro) são o mesmo, em todos os estados
for (const id of chars.list.concat(chars.secret)) {
  const lista = estadosAssados(chars[id]);
  for (const ea of lista) {
    let pior = 0;
    for (let q = 0; q < ea.quadros; q += ea.passo || 1) {
      const f = { id, def: chars[id], facing: 1, jumpDir: 0, hitHigh: true };
      ea.por(f, q);
      if (ea.quando && !ea.quando(f)) continue; // ex.: guardar o notebook com superStow 0 ainda é digitar
      ok(estadoAssado(lista, f) === ea, `${id} ${ea.nome}: o quadro ${q} gravado é achado pelo próprio estado`);
      pior = Math.max(pior, Math.abs(ea.quadro(f) - q));
    }
    ok(pior < 1e-9, `${id} ${ea.nome}: cada quadro gravado é lido de volta igual (erro ${pior})`);
  }
}
import('../src/render3d/anim/andinho.ts').then(({ MODELOS }) => {
  const validas = new Set(['parado', ...Object.values(GOLPE), ...Object.keys(RESERVA), 'andarFrente', 'agachar', 'defender', 'apanharAlto', 'cair', 'levantar', 'vitoria', 'derrota', 'pular']);
  for (const md of MODELOS) for (const k of Object.keys(md.impacto || {})) ok(validas.has(k), `${md.id}: impacto de '${k}' é um papel conhecido`);
});
for (const a of Object.keys(GOLPE)) ok(typeof GOLPE[a] === 'string', 'GOLPE ' + a);
for (const [k, lista] of Object.entries(RESERVA)) ok(Array.isArray(lista) && lista.length > 0, 'reserva de ' + k);
for (const st of ['idle', 'walkF', 'walkB', 'crouch', 'air', 'blockstun', 'hitstun', 'knockdown', 'wakeup', 'dizzy', 'win', 'lose', 'intro', 'super', 'throw', 'thrown', 'juggle', 'caged', 'step', 'dashF', 'dashB', 'land', 'jumpSquat', 'crouchDown'])
  {
    const e = escolher({ state: st, frameCount: 10, stateFrame: 5, walkPhase: 1, move: null });
    const t = tempo(e, { state: st, frameCount: 10, stateFrame: 5, walkPhase: 1 }, 1.2, 0.4);
    ok(t >= 0 && t <= 1.2, 'estado ' + st + ' com tempo dentro do clip');
    ok(tempo(e, { frameCount: 10, stateFrame: 5 }, 0, 0.4) === 0, 'clip de duração zero: ' + st);
  }
if (!process.exitCode) console.log(`ok · animação: ${n} golpes (normais e especiais) com impacto no quadro ativo, ${nUntil} seguram no ar`);
