// ============================================================
// INTELIGÊNCIA ARTIFICIAL (CPU) — usa o mesmo pipeline de comandos
// do jogador: "aperta" direções e botões virtuais com tempo de reação
// ============================================================
FF.AI = (function () {
  const U = FF.U;
  const RNG = FF.RNG; // decisões da IA são lógica: sorteio com semente (determinismo/online)
  const LEVELS = {
    easy: { reaction: 24, think: 18, aggr: 0.35, block: 0.22, combo: 0.15, antiAir: 0.15, superUse: 0.25, drop: 0.45 },
    normal: { reaction: 13, think: 9, aggr: 0.58, block: 0.55, combo: 0.6, antiAir: 0.5, superUse: 0.55, drop: 0.15 },
    hard: { reaction: 6, think: 3, aggr: 0.78, block: 0.85, combo: 0.95, antiAir: 0.85, superUse: 0.85, drop: 0.02 },
  };

  class Controller {
    constructor(fighter, level, mode) {
      this.f = fighter;
      this.mode = mode || 'cpu'; // cpu | stand | block | crouch
      this.setLevel(level || 'normal');
      this.out = {};
      this.queue = [];
      this.snaps = [];
      this.cool = 30;
      this.holdBlock = 0;
      this.blockLow = false;
    }
    setLevel(l) {
      this.level = l;
      this.L = LEVELS[l] || LEVELS.normal;
    }
    // converte numpad relativo → teclas absolutas
    dirFlags(n) {
      const fc = this.f.facing;
      const o = {};
      const x = [1, 4, 7].includes(n) ? -1 : [3, 6, 9].includes(n) ? 1 : 0;
      const ax = x * fc;
      if (ax < 0) o.left = true;
      if (ax > 0) o.right = true;
      if (n <= 3) o.down = true;
      if (n >= 7) o.up = true;
      return o;
    }
    snapshot() {
      const o = this.f.opp;
      const m = o.move;
      this.snaps.push({
        x: o.x, y: o.y, vy: o.vy, state: o.state, airborne: o.airborne,
        attacking: o.state === 'attack' && m && m.hits.length && o.moveFrame <= m.hits[m.hits.length - 1].f1,
        low: o.state === 'attack' && m && m.hits.length && m.hits[0].height === 'low',
        overhead: o.state === 'attack' && m && m.hits.length && m.hits[0].height === 'overhead',
        grab: o.state === 'attack' && m && (m.kind === 'throw' || m.kind === 'cmdgrab'),
        crouch: o.isCrouching(), knock: o.state === 'knockdown' || o.state === 'wakeup',
        dizzy: o.state === 'dizzy',
      });
      if (this.snaps.length > 40) this.snaps.shift();
    }
    perceived() {
      const i = Math.max(0, this.snaps.length - 1 - this.L.reaction);
      return this.snaps[i];
    }
    push(steps) {
      for (const s of steps) this.queue.push(Object.assign({ d: 5, n: 2, b: null }, s));
    }
    // macros de comandos
    motion(name, btn) {
      const M = {
        qcf: [2, 3, 6], qcb: [2, 1, 4], dp: [6, 2, 3], hcf: [4, 1, 2, 3, 6],
      }[name];
      const steps = M.map((d) => ({ d, n: 2 }));
      steps[steps.length - 1].b = [btn];
      steps.push({ d: 5, n: 2 });
      return steps;
    }
    think() {
      const f = this.f;
      const B = f.battle;
      this.snapshot();
      this.out = {};
      // fechamento: quem perdeu não age; quem venceu encadeia e fecha com o definitivo
      const fin = B.finisher;
      if (fin) {
        if (fin.l === f || fin.phase !== 'play') {
          this.queue.length = 0;
          return;
        }
        const want = { easy: 2, normal: 4, hard: 7 }[this.level] || 4;
        if ((fin.chain >= want || fin.left < 40) && fin.t > 30) {
          this.queue.length = 0;
          if (fin.t % 2 === 0) this.out = { sup: true };
          return;
        }
      }
      // quebra-combo no meio de um combo longo
      if ((f.state === 'hitstun' || f.state === 'juggle') && f.comboHits >= 3 && f.meter >= 34 && f.breakers > 0 && B.rounds.fighting && !fin && RNG.chance(0.03 * this.L.combo)) {
        this.out = { grab: true };
        return;
      }
      // lançou o rival: pula atrás para o combate aéreo
      if (f.chaseT > 0 && !f.chaseAsked && f.opp.state === 'juggle' && !f.airborne && !fin) {
        f.chaseAsked = RNG.chance(this.L.combo * 0.6) ? 'go' : 'no'; // decide uma vez só por lançamento
        if (f.chaseAsked === 'go') {
        this.queue.length = 0;
        this.push([{ d: 8, n: 18 }, { d: 5, n: 6 }, { d: 5, n: 2, b: ['mp'] }, { d: 5, n: 7 }, { d: 5, n: 2, b: ['mk'] }, { d: 5, n: 7 }, { d: 5, n: 2, b: ['hp'] }, { d: 5, n: 6 }]);
        }
      }
      if (!B.rounds.fighting || f.state === 'super') {
        this.queue.length = 0;
        return;
      }
      if (this.mode === 'stand') return;
      if (this.mode === 'crouch') {
        this.out = this.dirFlags(2);
        return;
      }
      if (this.mode === 'block') {
        const p = this.snaps[this.snaps.length - 1];
        const proj = B.projectiles.find((q) => q.owner !== f);
        const low = (p && p.low) || (proj && proj.hit.height === 'low');
        this.out = this.dirFlags(low ? 1 : 4);
        return;
      }
      // executa fila
      if (this.queue.length) {
        const s = this.queue[0];
        if (s.confirm && !f.hitConfirmed && !f.blockConfirmed) {
          this.queue.length = 0;
        } else {
          const o = this.dirFlags(s.d);
          if (s.b && !s.started) for (const b of s.b) o[b] = true;
          s.started = true;
          this.out = o;
          if (--s.n <= 0) this.queue.shift();
          return;
        }
      }
      if (this.holdBlock > 0) {
        this.holdBlock--;
        const p = this.snaps[this.snaps.length - 1];
        this.out = this.dirFlags(p && p.low ? 1 : p && p.overhead ? 4 : this.blockLow ? 1 : 4);
        return;
      }
      if (--this.cool > 0 && !f.airborne) {
        // segurando defesa leve enquanto pensa
        return;
      }
      this.cool = this.L.think + RNG.randi(0, 6);
      this.decide();
    }
    decide() {
      const f = this.f, o = f.opp, B = f.battle, L = this.L;
      const p = this.perceived();
      if (!p) return;
      const dist = Math.abs(o.x - f.x);
      const isA = !f.def.heavy;
      if (f.airborne) {
        if (f.state === 'air' && f.vy > -6 && dist < 260 && RNG.chance(0.7)) this.push([{ d: 5, n: 2, b: [RNG.choice(['hk', 'hp', 'mk'])] }]);
        return;
      }
      if (!f.isNeutral()) return;
      // ameaça: projétil
      const proj = B.projectiles.find((q) => q.owner !== f && Math.sign(q.vx) === Math.sign(f.x - q.x) && Math.abs(q.x - f.x) < 520);
      if (proj) {
        // arena 3D: passo lateral desvia do projétil
        if (RNG.chance(0.4 * L.block)) {
          this.push([{ d: 5, n: 2, b: [RNG.choice(['stIn', 'stOut'])] }, { d: 5, n: 16 }]);
          return;
        }
        if (RNG.chance(L.block)) {
          if (RNG.chance(0.35 * L.combo)) this.push([{ d: 9, n: 4 }]);
          else {
            this.holdBlock = 18;
            this.blockLow = proj.hit.height === 'low';
          }
          return;
        }
      }
      // ameaça: Cladiio em campo
      const st = B.standOf(o);
      if (st) {
        if (RNG.chance(0.5)) this.push([{ d: 4, n: 10 }]);
        return;
      }
      // Marcelão chamando o Uber: Andinho tenta fugir (o carro varre a tela, mas quem pula alto escapa)
      if (p.state === 'super' && p.uber && !p.uber.caught && isA) {
        const r = RNG.next();
        if (r < 0.35) this.push([{ d: 7, n: 4 }]);
        else if (r < 0.6 && !B.projectiles.some((q) => q.owner === f)) this.push(this.motion('qcf', 'lp'));
        else this.push([{ d: 4, n: 16 }]);
        return;
      }
      // Ed chamando o GLPI: foge do robô (quem pula alto ou está longe escapa)
      if (p.state === 'super' && p.glpi && !p.glpi.caught && p.glpi.bot) {
        if (RNG.chance(0.4)) this.push([{ d: 7, n: 4 }]);
        else this.push([{ d: 4, n: 14 }]);
        return;
      }
      // defesa contra ataques
      if (p.attacking && dist > 180 && dist < 420 && !p.grab && RNG.chance(0.18 * L.block)) {
        this.push([{ d: 5, n: 2, b: [RNG.choice(['stIn', 'stOut'])] }, { d: 5, n: 12 }]);
        return;
      }
      if (p.attacking && dist < 400 && RNG.chance(L.block)) {
        if (p.grab && dist < 220) {
          if (RNG.chance(L.combo)) this.push([{ d: 5, n: 2, b: ['lp', 'lk'] }]);
          else this.push([{ d: 7, n: 4 }]);
          return;
        }
        this.holdBlock = 14;
        this.blockLow = p.low;
        return;
      }
      // anti-aéreo
      if (p.airborne && p.state === 'air' && dist < 340 && RNG.chance(L.antiAir)) {
        if (RNG.chance(0.6)) this.push(this.motion('dp', 'hp'));
        else this.push([{ d: 2, n: 2 }, { d: 2, n: 2, b: ['hp'] }]);
        return;
      }
      // especial definitivo
      if (f.meter >= 100 && RNG.chance(L.superUse * 0.35)) {
        const ai = f.def.ai || {};
        let ok = dist <= (ai.superMaxDist || 9999) && dist >= (ai.superMinDist || 0) && f.hp >= (ai.superMinHp || 0) && f.hp <= (ai.superMaxHp || 999);
        if (ai.lowHpAny && f.hp < ai.lowHpAny) ok = true;
        if (ok) {
          this.push([{ d: 5, n: 3, b: ['hp', 'hk'] }]);
          return;
        }
      }
      // rival caído: aproxima
      if (p.knock) {
        this.push([{ d: dist > 260 ? 6 : 5, n: 10 }]);
        return;
      }
      if (p.dizzy && dist < 300) {
        this.combo(true);
        return;
      }
      const aggr = L.aggr;
      const r = RNG.next();
      if (dist > 640) {
        if (r < 0.3 && !B.projectiles.some((q) => q.owner === f)) this.push(this.motion('qcf', RNG.choice(['lp', 'mp', 'hp'])));
        else if (r < 0.65 * (0.5 + aggr)) this.push([{ d: 6, n: RNG.randi(14, 30) }]);
        else if (r < 0.8) this.push([{ d: 6, n: 2 }, { d: 5, n: 2 }, { d: 6, n: 2 }, { d: 5, n: 1 }]);
        else if (r < 0.9) this.push([{ d: 9, n: 4 }]);
        else this.push([{ d: 5, n: 12 }]);
      } else if (dist > 250) {
        if (r < aggr * 0.45) {
          const poke = RNG.choice(['mk', 'mk', 'mp']);
          const low = RNG.chance(0.4);
          const steps = [{ d: low ? 2 : 5, n: 2, b: [poke] }, { d: low ? 2 : 5, n: 6 }];
          if (RNG.chance(L.combo * 0.6)) {
            steps.push(...this.motion('qcf', 'lp').map((s, i) => (i === 0 ? Object.assign(s, { confirm: true }) : s)));
          }
          this.push(steps);
        } else if (r < aggr * 0.75) this.push([{ d: 6, n: RNG.randi(10, 20) }]);
        else if (r < aggr * 0.75 + 0.1) {
          this.push([{ d: 9, n: 4 }]);
        } else if (r < aggr * 0.75 + 0.18 && (f.def.heavy || f.id === 'cigarrao')) {
          this.push(this.motion('qcb', RNG.choice(['lk', 'mk'])));
        } else if (r < 0.92) {
          this.holdBlock = 12;
        } else this.push([{ d: 6, n: 2 }, { d: 5, n: 2 }, { d: 6, n: 2 }, { d: 5, n: 1 }]);
      } else {
        if (r < aggr) this.combo(false);
        else if (r < aggr + 0.12) {
          if ((f.def.heavy || f.id === 'cigarrao') && RNG.chance(0.5)) this.push(this.motion('hcf', 'hp'));
          else this.push([{ d: 6, n: 2, b: ['lp', 'lk'] }]);
        } else if (r < aggr + 0.2 && isA) {
          this.push([{ d: 5, n: 2, b: ['mp', 'mk'] }]);
        } else if (r < aggr + 0.3) {
          this.push([{ d: 4, n: 2 }, { d: 5, n: 2 }, { d: 4, n: 2 }, { d: 5, n: 1 }]);
        } else this.holdBlock = 14;
      }
    }
    combo(sure) {
      const f = this.f;
      const L = this.L;
      const isA = !f.def.heavy;
      const skilled = sure || RNG.next() < L.combo;
      const drop = RNG.next() < L.drop;
      const p = (b, d, n, confirm) => ({ d: d || 5, n: n || 2, b: [b], confirm });
      let seq;
      if (!skilled) {
        seq = [p(RNG.choice(['lp', 'mp', 'lk', 'mk', 'hp']), RNG.chance(0.3) ? 2 : 5, 2), { d: 5, n: 10 }];
      } else if (isA) {
        const opts = [
          [p('lk', 2, 2), { d: 2, n: 5 }, p('lk', 2, 2, true), { d: 2, n: 5 }, p('mk', 2, 2, true), { d: 2, n: 3 }, ...this.motion('qcf', 'lp')],
          [p('lp', 5, 2), { d: 5, n: 5 }, p('mp', 5, 2, true), { d: 5, n: 4 }, ...this.motion('hcf', 'hp')],
          [p('mp', 5, 2), { d: 5, n: 5 }, p('hp', 5, 2, true), { d: 5, n: 5 }, ...this.motion('dp', 'hp')],
          [p('hp', 2, 2), { d: 2, n: 8 }, ...this.motion('dp', 'mp')],
        ];
        seq = RNG.choice(opts);
      } else {
        const opts = [
          [p('lp', 5, 2), { d: 5, n: 7 }, p('mp', 5, 2, true), { d: 5, n: 5 }, ...this.motion('qcf', 'hp')],
          [p('mk', 2, 2), { d: 2, n: 6 }, ...this.motion('qcb', 'hk')],
          [p('mp', 5, 2), { d: 5, n: 7 }, p('hp', 5, 2, true), { d: 5, n: 6 }, ...this.motion('dp', 'hp')],
          [p('lk', 2, 2), { d: 2, n: 6 }, p('lk', 2, 2, true), { d: 2, n: 6 }, p('hk', 2, 2, true)],
        ];
        seq = RNG.choice(opts);
      }
      if (drop && seq.length > 3) seq = seq.slice(0, 3);
      if (f.def.stats.int < 80 && seq.length > 4 && RNG.next() < 0.15) seq = seq.slice(0, 4);
      this.push(seq);
    }
  }

  return { Controller, LEVELS };
})();
