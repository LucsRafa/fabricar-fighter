// Percorre todas as telas (menu, seleção, arena, torre, história, cofre, visual,
// luta, resultados) com eventos simulados e falha se alguma lançar erro.
// Uso: node build.js && node tests/scenes.js
const { FF, fakeCtx, fakeCanvas } = require('./harness');
const S = FF.Scenes;
const ctx = fakeCtx(fakeCanvas());
FF.Input.consumeClick = () => false;
FF.notify = () => {};
const run = (scene, frames, evs) => {
  S.go(scene);
  for (let i = 0; i < frames; i++) {
    const ev = (evs && evs[i]) || [];
    S.update(ev);
    S.render(ctx);
  }
};
const ok = [{ type: 'ok' }];
const cur = () => { const c = S.current(); return c && Object.keys(S).find((k) => S[k] === c.constructor); };
let n = 0;
const step = (name, fn) => { fn(); n++; console.log('ok ·', name, '→ cena atual:', cur() || '?'); };

step('título', () => { const t = new S.Title(); t.started = true; run(t, 30); });
step('menu Jogar → Torre', () => { const t = new S.Title(); t.started = true; run(t, 40, { 5: ok, 15: ok }); });
step('seleção da torre', () => run(new S.Select('tower'), 200, { 30: ok }));
step('torre', () => run(new S.Tower({ p1: 'marcus', ladder: FF.Modes.towerLadder('marcus'), idx: 6, earned: 0, continues: 0 }), 40));
step('torre → luta do chefe', () => run(new S.Tower({ p1: 'marcus', ladder: FF.Modes.towerLadder('marcus'), idx: 6, earned: 0, continues: 0 }), 200, { 30: ok }));
step('final da torre', () => run(new S.Ending({ p1: 'tom', earned: 300, continues: 1 }), 120));
step('história', () => run(new S.Story(), 40, { 5: [{ type: 'down' }] }));
step('história cap. 1 (diálogo)', () => run(new S.Story(), 200, { 10: ok, 40: ok, 80: ok, 120: ok, 160: ok }));
FF.Save.data.coins = 2000;
step('cofre (compra tudo)', () => {
  const v = new S.Vault();
  const evs = {};
  for (let i = 0; i < v.items.length; i++) { evs[i * 6 + 2] = ok; evs[i * 6 + 4] = [{ type: 'ok' }]; evs[i * 6 + 5] = [{ type: 'right' }]; }
  run(v, v.items.length * 6 + 10, evs);
  console.log('   comprados:', Object.keys(FF.Save.data.unlocked).length, 'de', v.items.length, '· Commits restantes', FF.Save.data.coins);
});
step('visual', () => run(new S.Wardrobe(), 60, { 5: [{ type: 'down' }], 10: [{ type: 'down' }], 15: [{ type: 'right' }], 20: [{ type: 'down' }] }));
step('seleção luta rápida → arena', () => run(new S.Select('cpu'), 260, { 20: ok }));
step('arena → versus → luta', () => run(new S.ArenaSelect({ mode: 'cpu', p1: 'tom', p2: 'rodolfo', difficulty: 'normal' }), 400, { 5: [{ type: 'right' }], 10: [{ type: 'right' }], 15: ok }));
step('treino: troca lutador e alvo pela pausa', () => {
  const f = new S.Fight({ mode: 'training', p1: 'ed', p2: 'tom', arena: 'fabrica', difficulty: 'normal' });
  f.battle.trainingOpts.hitboxes = true;
  run(f, 30, { 10: [{ type: 'pause' }], 12: [{ type: 'down' }], 13: [{ type: 'down' }], 14: [{ type: 'right' }], 16: [{ type: 'down' }], 18: [{ type: 'left' }] });
  const c = S.current();
  if (!(c instanceof S.Fight) || c.opts.p1 !== 'andinho' || c.opts.p2 !== 'marcus') throw new Error(`troca falhou: ${c.opts && c.opts.p1} x ${c.opts && c.opts.p2}`);
  if (!c.battle.paused || !c.battle.trainingOpts.hitboxes) throw new Error('treino perdeu a pausa ou as opções');
  run(c, 10, { 2: ok }); // confirmar no item do alvo: próximo
  if (S.current().opts.p2 !== 'tom') throw new Error('confirmar não trocou o alvo');
});
step('controles', () => run(new S.Controls(), 20));
step('configurações', () => run(new S.Settings(), 20));
console.log(`\n${n} telas sem erro · Commits ${FF.Save.data.coins} · cores Andinho`, JSON.stringify(FF.Modes.colorsFor('andinho')));
