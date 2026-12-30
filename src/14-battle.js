// ============================================================
// PARTIDA — orquestra lutadores, IA, combate, especiais, rounds,
// câmera e renderização da luta
// ============================================================
FF.Battle = (function () {
  const U = FF.U;
  const W = FF.W, GY = FF.GROUND_Y;

  const SPR = {};
  function sprites() {
    if (SPR.vig) return SPR;
    const mk = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    };
    SPR.vig = mk(W, FF.H);
    let g = SPR.vig.getContext('2d');
    const vg = g.createRadialGradient(W / 2, FF.H / 2, FF.H * 0.45, W / 2, FF.H / 2, FF.H * 1.05);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(6,4,22,0.55)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, FF.H);
    const glow = (col) => {
      const c = mk(840, 840);
      const gg = c.getContext('2d');
      const r = gg.createRadialGradient(420, 420, 10, 420, 420, 420);
      r.addColorStop(0, col);
      r.addColorStop(1, 'rgba(0,0,0,0)');
      gg.fillStyle = r;
      gg.fillRect(0, 0, 840, 840);
      return c;
    };
    FF.Chars.list.concat(FF.Chars.secret || []).forEach((id) => (SPR[id] = glow(FF.Chars[id].look.glow)));
    SPR.heal = glow('rgba(124,255,138,0.22)');
    SPR.smoke = glow('rgba(220,224,236,0.20)');
    return SPR;
  }

  // Peso no desenho (só visual: a lógica nunca lê isto e o rollback não precisa dele).
  // Amassa no agachamento do pulo, estica no ar pela velocidade vertical e amassa com uma mola
  // curta ao pousar. Conta pelo quadro da luta (B.time), então respeita hitstop, câmera lenta
  // e pausa. Fica num WeakMap fora da Battle de propósito: não é estado da luta.
  const JEITO = new WeakMap();
  const POUSO = 11; // quadros da mola do pouso
  function peso(f, agora) {
    if (!f || f.def == null) return 1;
    let j = JEITO.get(f);
    if (!j || agora < j.t) JEITO.set(f, (j = { ar: !!f.airborne, pouso: -1e9, t: agora }));
    const ar = !!f.airborne;
    if (j.ar && !ar) j.pouso = agora; // acabou de pousar
    j.ar = ar;
    j.t = agora;
    let k = 1;
    // antecipação: o agachamento do pulo afunda até 8%
    if (f.state === 'jumpSquat') k -= 0.08 * Math.min(1, (f.stateFrame + 1) / Math.max(1, f.def.jumpSquat || 1));
    // no ar: estica subindo e caindo rápido; no topo do arco fica normal
    if (ar) k += Math.min(0.06, Math.abs(f.vy || 0) * 0.004);
    // pouso: entra amassado e volta com uma mola amortecida
    const dp = agora - j.pouso;
    if (!ar && dp >= 0 && dp < POUSO) {
      const t = dp / POUSO;
      k -= 0.1 * Math.exp(-3.5 * t) * Math.cos(t * Math.PI * 1.6);
    }
    return k;
  }

  // Cabeça com atraso (só visual, mesmo WeakMap fora da Battle): o ângulo da cabeça no mundo segue o
  // do tronco por uma mola amortecida, então ela fica para trás num golpe ou numa pancada e assenta
  // com um leve passar do ponto. Mexe só na cópia da pose que vai para o desenho: FF.Anim.pose,
  // FF.Anim.joints e as poses dos golpes ficam iguais. O Cigarrão (modelo assado) fica de fora.
  const CABECA = new WeakMap();
  function cabecaViva(f, pose, agora) {
    if (!pose || f.def == null || f.def.build === 'cigarro' || pose.rot) return pose;
    const alvo = (pose.lean || 0) + (pose.head || 0) * 0.5; // ângulo da cabeça no mundo (graus)
    let c = CABECA.get(f);
    if (!c || agora < c.t || agora - c.t > 8) CABECA.set(f, (c = { t: agora, a: alvo, v: 0 }));
    for (let i = c.t; i < agora; i++) {
      c.v += (alvo - c.a) * 0.3 - c.v * 0.42;
      c.a += c.v;
    }
    c.t = agora;
    const atraso = Math.max(-22, Math.min(22, (c.a - alvo) * 2 * 0.7));
    const corpo = corpoVivo(f, pose, agora);
    if (Math.abs(atraso) < 0.05 && !corpo) return pose;
    const out = Object.assign({}, pose, { head: (pose.head || 0) + atraso });
    if (corpo) {
      out.lean = (pose.lean || 0) + corpo.lean;
      out.fa1 = (pose.fa1 || 0) + corpo.braco;
      out.ba1 = (pose.ba1 || 0) + corpo.braco * 1.3;
      out.fa2 = (pose.fa2 || 0) + corpo.cotovelo;
      out.ba2 = (pose.ba2 || 0) + corpo.cotovelo * 1.3;
    }
    return out;
  }

  // Inércia do tronco (só visual, mesmo esquema): a aceleração do corpo no chão empurra uma mola, então
  // ao parar de andar ou no fim do dash o tronco passa um pouco do ponto e volta, ao ser empurrado por
  // um golpe ele fica para trás, e os braços balançam atrasados. Nunca nos golpes, agarrões, quedas e
  // giros: ali a pose da lógica vai inteira para o desenho (o membro que bate fica onde a hitbox está).
  const INERCIA = new WeakMap();
  const SOLTO = { idle: 1, walkF: 1, walkB: 1, dashF: 1, dashB: 1, crouch: 1, land: 1, hitstun: 1, blockstun: 1, dizzy: 1, step: 1 };
  function corpoVivo(f, pose, agora) {
    let c = INERCIA.get(f);
    if (!c || agora < c.t || agora - c.t > 8 || Math.abs(f.x - c.x) > 60) {
      INERCIA.set(f, (c = { t: agora, x: f.x, vx: 0, d: 0, v: 0 }));
      return null;
    }
    const solto = SOLTO[f.state] && !f.airborne;
    for (let i = c.t; i < agora; i++) {
      const n = agora - c.t;
      const nv = ((f.x - c.x) / n) * (f.facing || 1); // velocidade para a frente (px por quadro)
      const acc = solto ? Math.max(-4, Math.min(4, nv - c.vx)) : 0;
      c.vx = nv;
      c.v += -acc * 1.3 - c.d * 0.14 - c.v * 0.26;
      c.d += c.v;
    }
    c.x = f.x;
    c.t = agora;
    let fac = 1;
    if (!solto) {
      // entrou num golpe: a mola some até o primeiro quadro ativo (sem estalo), e dali em diante a pose
      // da lógica vai inteira (o membro que bate fica onde a hitbox está)
      const m = f.state === 'attack' && !f.airborne && f.move;
      const fr = Math.max(0, f.curFrame || 0);
      if (!m || !(m.startup > 1) || fr >= m.startup - 1) {
        c.d = c.v = 0;
        return null;
      }
      fac = 1 - fr / (m.startup - 1);
    }
    const d = Math.max(-10, Math.min(10, c.d)) * fac;
    if (Math.abs(d) < 0.1) return null;
    return { lean: d, braco: d * 1.4, cotovelo: -d * 0.8 };
  }

  class Battle {
    constructor(opts) {
      // semente do sorteio da lógica: no online os dois PCs usam a mesma (fora dele, qualquer uma)
      this.seed = opts.seed != null ? opts.seed >>> 0 : (Math.random() * 4294967296) >>> 0;
      FF.RNG.seed(this.seed);
      // online: a lógica não pode esperar nada de fora (voz, relógio); os dois PCs avançam juntos
      this.lockstep = !!opts.lockstep;
      this.mode = opts.mode; // cpu | vs | training
      this.training = opts.mode === 'training';
      this.difficulty = opts.difficulty || 'normal';
      const mirror = opts.p1 === opts.p2 && !opts.boss;
      this.opts = opts;
      this.arena = new FF.Arena.State(opts.arena || 'fabrica');
      this.timeLimit = opts.timeLimit || 0;
      this.noFinisher = !!opts.noFinisher;
      this.rules = opts.rules || {};
      this.finisher = null;
      this.finishResult = null;
      this.hazardKOs = [0, 0];
      this.f = [
        new FF.Fighter(opts.p1, 0, this, false, { colors: opts.colors1 || null, hpMul: this.rules.p1HpMul }),
        new FF.Fighter(opts.p2, 1, this, mirror, { colors: opts.colors2 || null, boss: opts.boss || null, hpMul: this.rules.p2HpMul }),
      ];
      // o robô do especial do Ed só é baixado quando o Ed está na luta
      if (FF.Skins && (opts.p1 === 'ed' || opts.p2 === 'ed')) FF.Skins.preload(['glpi-robo']);
      this.inputs = [new FF.Input.PlayerInput(0), new FF.Input.PlayerInput(1)];
      this.f[0].input = this.inputs[0];
      this.f[1].input = this.inputs[1];
      this.ai = [null, null];
      if (this.mode === 'cpu' || this.training) {
        this.inputs[0].padMode = 'any';
        this.inputs[1].useKeyboard = false;
        this.inputs[1].padMode = 'none';
        const ai = new FF.AI.Controller(this.f[1], this.difficulty, this.training ? 'stand' : 'cpu');
        this.ai[1] = ai;
        this.inputs[1].virtual = ai;
      }
      if (opts.cpuBoth) {
        const ai0 = new FF.AI.Controller(this.f[0], opts.cpuLevel0 || this.difficulty, 'cpu');
        this.ai[0] = ai0;
        this.inputs[0].virtual = ai0;
      }
      this.trainingOpts = { dummy: 'stand', infiniteLife: true, infiniteMeter: true, hitboxes: false };
      this.trainingStats = { last: 0, maxHits: 0, maxDmg: 0, total: 0 };
      this.trainingKO = 0;
      this.fx = new FF.FX.Effects();
      this.cam = new FF.FX.Camera();
      this.projectiles = [];
      this.stands = [];
      this.freeze = null;
      this.darkT = 0;
      this.smokeT = 0;
      this.combos = [null, null];
      this.msgs = [];
      this.hype = 0.25;
      this.time = 0;
      this.paused = false;
      this.done = false;
      this.onFinish = opts.onFinish || null;
      this.stats = {
        hits: 0, blocks: 0, throws: 0, specials: 0, supers: {}, cladiioStrikes: 0, cladiioDamage: 0,
        superCombos: 0, frames: 0,
        rollHits: 0, rollDamage: 0, whipHits: 0, whipDamage: 0, ballHits: 0, ballDamage: 0,
        testerActivations: 0, testerHealed: 0, sleepFrames: 0, fumadaActivations: 0, fumadaLoss: 0,
      };
      this.rounds = new FF.Rounds(this);
      this.rounds.startRound();
    }

    resetPositions() {
      const mid = FF.STAGE_W / 2;
      const rn = this.rounds ? this.rounds.round : 1;
      this.arena.reset(((rn - 1) * 1.15) % (Math.PI * 2));
      this.cam.lo = this.arena.lo;
      this.cam.hi = this.arena.hi;
      this.f[0].resetRound(mid - 330, 1);
      this.f[1].resetRound(mid + 330, -1);
      // regras de modo (história / torre)
      if (this.rules.p1Meter) this.f[0].meter = this.rules.p1Meter;
      if (this.rules.p2Meter) this.f[1].meter = this.rules.p2Meter;
      this.projectiles.length = 0;
      this.stands.length = 0;
      this.freeze = null;
      this.cine = null;
      this.darkT = 0;
      this.smokeT = 0;
      this.combos = [null, null];
      this.cam.x = mid;
      this.cam.zoomTo(1, null);
      this.fx.clear();
      if (this.ai[0]) this.ai[0].queue.length = 0;
      if (this.ai[1]) this.ai[1].queue.length = 0;
    }

    standOf(f) {
      return this.stands.find((s) => s.owner === f && !s.done) || null;
    }
    startFreeze(owner, frames) {
      this.freeze = { owner, t: frames };
    }
    message(text, slot, style, life) {
      style = style || 'side';
      if (style === 'side') {
        const row = this.msgs.filter((m) => m.style === 'side' && m.slot === slot).length;
        this.msgs.push({ text, slot, style, t: life || 50, max: life || 50, row });
      } else {
        if (style === 'big' || style === 'fight' || style === 'ko' || style === 'result')
          this.msgs = this.msgs.filter((m) => !(m.style === 'big' || m.style === 'fight' || m.style === 'ko'));
        this.msgs.push({ text, slot, style, t: life || 60, max: life || 60, row: 0 });
      }
      if (text === 'SUPER COMBO') {
        this.stats.superCombos++;
        FF.Audio.sfx('ready');
      }
    }
    onSpecialReady(f) {
      this.message('SPECIAL READY', f.slot, 'ready', 70);
      FF.Audio.sfx('ready');
      if (!f.speech && this.rounds.fighting) f.say(f.def.lines.ready);
    }
    // perigo de arena: dano grande e, se zerar a vida, nocaute de arena
    onHazard(f, hz) {
      const o = f.opp;
      this.stats.hazards = (this.stats.hazards || 0) + 1;
      FF.Combat.damage(f, hz.dmg);
      this.message(hz.text, -1, 'big', 80);
      this.cam.shake(30);
      this.fx.flash = 8;
      this.hype = 1;
      const hx = f.x, hy = f.y - f.def.height * 0.5;
      for (let i = 0; i < 4; i++) {
        if (hz.fx === 'shock') this.fx.spark(hx, hy + FF.U.rand(-80, 80), -o.facing, hz.color, 14, 1.4);
        else if (hz.fx === 'steam') this.fx.steam(hx, hy, 3);
        else if (hz.fx === 'splash') this.fx.ring(hx, f.y, hz.color, 200 + i * 60);
        else this.fx.dust(hx, f.y, 10);
      }
      this.fx.ring(hx, hy, hz.color, 300);
      FF.Audio.sfx(hz.fx === 'shock' ? 'counter' : 'punchH');
      f.setState('juggle', true);
      f.airborne = true;
      f.vy = -15;
      f.vx = -Math.sign(f.vx || -o.facing) * 7;
      f.juggleKD = true;
      f.juggleInvuln = true;
      f.juggleCount = FF.JUGGLE_LIMIT;
      if (f.hp <= 0) {
        this.hazardKOs[o.slot]++;
        this.message('NOCAUTE DE ARENA', o.slot, 'callout', 90);
        this.rounds.onKO(f, o);
      }
    }
    onHit(att, def, dmg) {
      if (this.finisher) this.finisher.onHit(att);
      const c = this.combos[att.slot] || (this.combos[att.slot] = { hits: 0, dmg: 0, t: 0, pop: 0, superShown: false });
      if (def.comboHits <= 1) {
        c.hits = 0;
        c.dmg = 0;
        c.superShown = false;
      }
      c.hits = def.comboHits;
      c.dmg = def.comboDmg;
      this.stats.maxCombo = this.stats.maxCombo || [0, 0];
      this.stats.maxCombo[att.slot] = Math.max(this.stats.maxCombo[att.slot], c.hits);
      c.t = 110;
      c.pop = 8;
      if (c.hits >= 7 && !c.superShown && !this.standOf(att)) {
        c.superShown = true;
        this.message('SUPER COMBO', att.slot);
      }
      if (this.training) {
        this.trainingStats.total += dmg;
      }
    }
    onComboEnd(def) {
      if (this.training && def.slot === 1) {
        this.trainingStats.last = def.comboDmg;
        if (def.comboHits > this.trainingStats.maxHits) this.trainingStats.maxHits = def.comboHits;
        if (def.comboDmg > this.trainingStats.maxDmg) this.trainingStats.maxDmg = def.comboDmg;
      }
    }
    // posição na tela de quem está em outra profundidade (z)
    depthOf(f) {
      if (!this.use3D()) return { k: 1, oy: 0 };
      return FF.Arena.depth(f.z || 0);
    }
    // arena 3D (no "3D leve" a arena é a 2D e só os bonecos são 3D)
    use3D() {
      return FF.GL.ok && !FF.force2D && !FF.lite;
    }
    // renderizador Three.js (src/render3d) ligado nesta luta? Senão, o FF.GL clássico desenha.
    r3() {
      return FF.R3 && this.use3D() && FF.R3.on() ? FF.R3 : null;
    }
    // com o Three.js, o que o 2D desenhava entre a arena e os lutadores vai para a camada do meio
    // (por baixo dos bonecos); no clássico é o próprio contexto
    under(ctx) {
      return this._r3 ? this._r3.midLayer(ctx) : ctx;
    }
    worldToScreen(x, y) {
      const z = this.cam.zoom;
      const sx = (x - this.cam.x) * z + W / 2;
      const sy = GY + y * z;
      return { x: sx, y: sy };
    }

    // ---------- treinamento ----------
    trainingResetPos() {
      const mid = this.cam.x;
      this.f[0].resetRound(mid - 300, 1);
      this.f[1].resetRound(mid + 300, -1);
      this.f.forEach((f) => f.setState('idle', true));
      this.projectiles.length = 0;
      this.stands.length = 0;
      this.freeze = null;
      this.cine = null;
    }
    // treino: toca a cutscene do fechamento do seu lutador (sem fim de partida nem moedas)
    trainingCutscene() {
      if (this.finisher || !FF.Finisher || !FF.Finisher.SIG[this.f[0].id] || !FF.Cenas.ROT[this.f[0].id]) return;
      this.trainingResetPos();
      this.finisher = new FF.Finisher.Finisher(this, 0);
      this.finisher.treino = true;
      this.finisher.start();
      this.finisher.signature();
    }
    cycleDummy() {
      const order = ['stand', 'block', 'crouch', 'cpu'];
      const o = this.trainingOpts;
      o.dummy = order[(order.indexOf(o.dummy) + 1) % order.length];
      this.ai[1].mode = o.dummy;
      this.ai[1].queue.length = 0;
    }

    // ---------- passo lógico (60 Hz) ----------
    update() {
      if (this.paused || this.done) return;
      this.time++;
      this.stats.frames++;
      // IA pensa e entradas são amostradas todo passo
      for (let i = 0; i < 2; i++) {
        if (this.ai[i]) this.ai[i].think();
        this.inputs[i].sample(this.f[i].facing);
      }
      for (const f of this.f) f.tickAlways();
      if (this.training) this.trainingTick();
      for (let i = this.msgs.length - 1; i >= 0; i--) if (--this.msgs[i].t <= 0) this.msgs.splice(i, 1);
      for (const c of this.combos) if (c && c.t > 0) {
        c.t--;
        if (c.pop > 0) c.pop--;
      }
      for (const f of this.f) f.hpLag += (f.hp - f.hpLag) * (f.hpLag > f.hp ? 0.04 : 1);
      this.hype = Math.max(0.12, this.hype - 0.004);
      if (this.darkT > 0) this.darkT--;
      if (this.smokeT > 0) this.smokeT--;
      if (this.winPop && this.winPop.t > 0) this.winPop.t--;
      for (const f of this.f) if (f.cryT > 0) FF.Specials.cryTick(this, f);
      // fechamento: durante a cena final o resto da luta fica parado
      if (this.finisher && this.finisher.update()) {
        this.fx.update();
        this.cam.update(this.f[0], this.f[1]);
        return;
      }
      // fumaça do Cigarrão (do cigarrinho e da brasa da cabeça) (só efeito; posição pela pose, não pelo desenho)
      if (this.time % 6 === 0)
        for (const f of this.f) {
          if (f.id !== 'cigarrao') continue;
          const J = FF.Anim.joints(f);
          if (!J) continue;
          const r = f.def.dims.head;
          this.fx.smoke(f.x + (J.head.x + r * 1.5) * f.facing, f.y + J.head.y - J.ground + r * 0.35 - 6, 0.6, f.facing * 0.4);
          // a cabeça é a ponta acesa: fumaça subindo do topo
          this.fx.smoke(f.x + J.head.x * f.facing, f.y + J.head.y - J.ground - r * 1.3, 0.9, 0);
        }
      // câmera lenta do K.O.
      if (this.rounds.slow && this.time % 3 !== 0) {
        this.fx.update();
        this.cam.update(this.f[0], this.f[1]);
        this.rounds.update();
        return;
      }
      if (this.freeze) {
        const o = this.freeze.owner;
        o.update();
        for (const s of this.stands) if (s.owner === o) s.update(this);
        // (o especial pode ter encerrado o congelamento sozinho, como o do Lucas)
        if (this.freeze && --this.freeze.t <= 0) {
          this.freeze = null;
          this.cam.zoomTo(1, null);
        }
        this.fx.update();
        this.cam.update(this.f[0], this.f[1]);
        return;
      }
      for (const f of this.f) f.update();
      for (const s of this.stands) s.update(this);
      this.stands = this.stands.filter((s) => !s.done);
      this.arena.realign(this);
      this.cam.lo = this.arena.lo;
      this.cam.hi = this.arena.hi;
      FF.Combat.step(this);
      this.rounds.update();
      this.fx.update();
      this.cam.update(this.f[0], this.f[1]);
    }
    trainingTick() {
      const o = this.trainingOpts;
      if (o.infiniteMeter) for (const f of this.f) if (!f.superActive && f.state !== 'super') f.meter = 100;
      for (const f of this.f) {
        if (o.infiniteLife && f.isNeutral() && f.stateFrame > 50 && f.hp < f.def.hp) f.hp = f.def.hp;
      }
      if (this.trainingKO > 0 && --this.trainingKO === 0) {
        this.f.forEach((f) => (f.hp = f.def.hp));
        this.trainingResetPos();
      }
    }

    finishMatch(w) {
      if (this.done) return;
      this.done = true;
      if (this.onFinish) this.onFinish(w);
    }

    // ---------- renderização ----------
    drawFighter(ctx, f, alpha) {
      if (f.uber && f.uber.hide) return; // dentro do carro
      ctx.save();
      let ox = 0;
      if (f.hitstop > 0 && ['hitstun', 'juggle', 'blockstun', 'dizzy'].includes(f.state)) ox = (f.hitstop % 2 ? 1 : -1) * 5;
      // rastros
      for (const tr of f.trail) {
        if (this._r3) {
          // Three.js: rastro como "fantasma" 3D translúcido na cor do personagem
          ctx.save();
          ctx.translate(tr.x, tr.y);
          ctx.scale(tr.facing, 1);
          this._r3.ghost(ctx, f, tr.pose, f.def.look.trail, (tr.life / 8) * 0.35);
          ctx.restore();
          continue;
        }
        const tc = ctx;
        tc.save();
        tc.globalAlpha = (tr.life / 8) * 0.35;
        tc.translate(tr.x, tr.y);
        tc.scale(tr.facing, 1);
        const col = f.def.look.trail;
        FF.Anim.drawBody(tc, f, tr.pose, col);
        tc.restore();
      }
      const dp = this.depthOf(f);
      const cx = this.cam.x;
      ctx.translate(cx + dp.k * (f.x + ox - cx), dp.oy + dp.k * f.y);
      ctx.scale(f.facing * dp.k, dp.k * (1 - (f.squash || 0)) * peso(f, this.time));
      if (alpha != null) ctx.globalAlpha = alpha;
      if (f.vanish) ctx.globalAlpha *= 1 - f.vanish;
      const pose = cabecaViva(f, FF.Anim.pose(f), this.time);
      const J = FF.Anim.drawBody(ctx, f, pose, f.flash > 0 && f.flash % 2 ? '#FFFFFF' : null);
      ctx.restore();
      // posição da brasa do cigarro (para soltar fumaça no mundo)
      if (f.id === 'cigarrao' && J) {
        const r = f.def.dims.head;
        f.emberPos = { x: f.x + (J.head.x + r * 1.4) * f.facing, y: f.y + J.head.y - J.ground + r * 0.6 };
      }
      if (J) f.headPos = { x: f.x + J.head.x * f.facing, y: f.y + J.head.y - J.ground };
      if (J && J.fh) f.handPos = { x: f.x + J.fh.x * f.facing * 0.93, y: f.y + J.fh.y - J.ground };
    }
    // carro do Uber (3D; no modo 2D, um desenho simples)
    drawCar(ctx, car) {
      const dp = FF.Arena && this.use3D() ? FF.Arena.depth(0) : { k: 1, oy: 0 };
      const cx = this.cam.x;
      const x = cx + dp.k * (car.x - cx), y = dp.oy;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(car.facing * dp.k, dp.k);
      if (!(this._r3 || FF.GL).drawCar(ctx, car)) {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(0, 4, 230, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#17181F';
        ctx.beginPath();
        ctx.roundRect(-220, -100, 440, 76, 30);
        ctx.roundRect(-140, -165, 250, 75, 26);
        ctx.fill();
        ctx.fillStyle = '#5FA8D8';
        ctx.fillRect(-120, -150, 95, 45);
        ctx.fillRect(-15, -150, 100, 45);
        ctx.fillStyle = '#101014';
        for (const wx of [-130, 130]) {
          ctx.beginPath();
          ctx.arc(wx, -34, 36, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#FFF3B0';
        ctx.fillRect(205, -86, 18, 16);
      }
      ctx.restore();
      FF.text(ctx, 'UBER', x - car.facing * 18 * dp.k, y - 196 * dp.k, { size: 30 * dp.k, color: '#17181F', stroke: '#F3F6FF', lw: 6 });
    }
    // gaiola de fumaça (Cigarrão): barras de fumaça ondulando em volta do rival
    drawCage(ctx, f) {
      const dp = this.depthOf(f);
      const cx = this.cam.x;
      const x = cx + dp.k * (f.x - cx), y = dp.oy + dp.k * f.y;
      const h = f.def.height * dp.k * 1.12, w = Math.max(110, f.def.width * 1.15) * dp.k;
      const t = this.time;
      const fade = Math.min(1, f.caged / 30, (FF.Specials.CAGE_FRAMES - f.caged + 1) / 12);
      ctx.save();
      ctx.lineCap = 'round';
      // névoa interna
      const g = ctx.createRadialGradient(x, y - h * 0.5, 10, x, y - h * 0.5, w * 1.4);
      g.addColorStop(0, `rgba(220,224,236,${0.28 * fade})`);
      g.addColorStop(1, 'rgba(220,224,236,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - w * 1.5, y - h * 1.2, w * 3, h * 1.3);
      // barras: atrás mais apagadas, na frente mais fortes
      const n = 9;
      for (const front of [false, true]) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + t * 0.01;
          const isFront = Math.sin(a) > 0;
          if (isFront !== front) continue;
          const bx = x + Math.cos(a) * w;
          ctx.strokeStyle = front ? `rgba(236,239,246,${0.85 * fade})` : `rgba(180,186,204,${0.45 * fade})`;
          ctx.lineWidth = (front ? 16 : 11) * dp.k;
          ctx.beginPath();
          for (let k = 0; k <= 10; k++) {
            const yy = y - (h * k) / 10;
            const xx = bx + Math.sin(t * 0.12 + k * 0.9 + i) * 7 * dp.k;
            if (k === 0) ctx.moveTo(xx, yy);
            else ctx.lineTo(xx, yy);
          }
          ctx.stroke();
        }
        if (!front) continue;
        // aros de cima e de baixo
        ctx.strokeStyle = `rgba(236,239,246,${0.75 * fade})`;
        ctx.lineWidth = 12 * dp.k;
        for (const yy of [y - h, y - 4]) {
          ctx.beginPath();
          ctx.ellipse(x, yy, w, w * 0.22, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
      FF.text(ctx, (f.caged / 60).toFixed(1), x, y - h - 30 * dp.k, { size: 40 * dp.k, color: '#E6E9F2', lw: 7 });
    }
    // chicote do Tom (linha curva da mão até o alvo)
    drawWhip(ctx, f) {
      const h = f.handPos || { x: f.x + f.facing * 40, y: f.y - f.def.height * 0.75 };
      const w = f.whip;
      const o = f.opp;
      let tip;
      if (w.lash > 0) {
        const k = 1 - w.lash / 8;
        const far = w.caught ? { x: o.x - Math.sign(o.x - f.x) * 20, y: o.y - o.def.height * 0.6 } : { x: f.x + f.facing * FF.Specials.WHIP_RANGE, y: f.y - 150 };
        tip = { x: h.x + (far.x - h.x) * Math.min(1, k * 1.6), y: h.y + (far.y - h.y) * Math.min(1, k * 1.6) };
      } else {
        const sw = Math.sin(this.time * 0.25) * 30;
        tip = { x: h.x - f.facing * 60, y: h.y - 140 + sw };
      }
      const cx = (h.x + tip.x) / 2 + f.facing * 20, cy = Math.min(h.y, tip.y) - 70;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#1A1033';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(h.x, h.y);
      ctx.quadraticCurveTo(cx, cy, tip.x, tip.y);
      ctx.stroke();
      ctx.strokeStyle = '#7A5A3A';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = '#B08A5E';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (w.lash > 0 && w.lash < 4) {
        ctx.fillStyle = '#FFE7A3';
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // cartão da HU do Jailson
    drawHU(ctx, f) {
      const t = f.superFrame;
      const x = f.x - 150, y = f.y - f.def.height - 340;
      const a = Math.min(1, t / 8);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = '#F3F6FF';
      ctx.strokeStyle = '#1A1033';
      ctx.lineWidth = 5;
      ctx.fillRect(x, y, 300, 170);
      ctx.strokeRect(x, y, 300, 170);
      ctx.fillStyle = '#6DBE45';
      ctx.fillRect(x, y, 300, 34);
      FF.text(ctx, 'HU-4271', x + 14, y + 18, { size: 20, align: 'left', color: '#1A1033', lw: 0 });
      FF.text(ctx, 'Validar fluxo de login', x + 14, y + 56, { size: 18, font: FF.FONT_UI, weight: '700', align: 'left', color: '#1A1033', lw: 0 });
      const items = ['Abrir tela', 'Preencher campos', 'Clicar em entrar', 'Conferir log'];
      items.forEach((it, i) => {
        const done = t > 14 + i * 6;
        const yy = y + 88 + i * 20;
        ctx.strokeStyle = '#1A1033';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 14, yy - 8, 14, 14);
        if (done) FF.text(ctx, '✓', x + 21, yy, { size: 16, font: FF.FONT_UI, color: '#2F9E5B', lw: 0 });
        FF.text(ctx, it, x + 38, yy, { size: 15, font: FF.FONT_UI, weight: '600', align: 'left', color: done ? '#5F5E5A' : '#1A1033', lw: 0 });
      });
      ctx.restore();
    }
    drawShadow(ctx, f) {
      if (f.uber && f.uber.hide) return; // dentro do carro
      const h = Math.max(0, -f.y);
      const s = Math.max(0.35, 1 - h / 500);
      const dp = this.depthOf(f);
      const cx = this.cam.x;
      if (f.vanish >= 1) return;
      if (this._r3) return void this._r3.blob(f); // sombra de verdade (ou elipse no 3D, se desligada)
      ctx.save();
      ctx.fillStyle = 'rgba(5,4,20,0.45)';
      ctx.beginPath();
      ctx.ellipse(cx + dp.k * (f.x - cx), dp.oy + 4 * dp.k, f.def.width * 0.9 * s * dp.k, 18 * s * dp.k, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawAura(ctx, f) {
      if (f.sleeping > 0) {
        const h = f.def.height;
        ctx.save();
        const g = ctx.createRadialGradient(f.x, f.y - h * 0.45, 20, f.x, f.y - h * 0.45, h * 0.8);
        g.addColorStop(0, f.sleeping > 0 ? 'rgba(124,255,138,0.28)' : 'rgba(225,230,242,0.30)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(f.x - h, f.y - h * 1.3, h * 2, h * 1.5);
        ctx.restore();
        return;
      }
    }
    drawHitboxes(ctx) {
      ctx.save();
      ctx.lineWidth = 3;
      for (const f of this.f) {
        for (const h of FF.Col.hurtboxes(f)) {
          ctx.fillStyle = 'rgba(80,140,255,0.2)';
          ctx.strokeStyle = 'rgba(80,160,255,0.9)';
          ctx.fillRect(h.x, h.y, h.w, h.h);
          ctx.strokeRect(h.x, h.y, h.w, h.h);
        }
        for (const h of FF.Col.hitboxes(f)) {
          ctx.fillStyle = 'rgba(255,60,60,0.3)';
          ctx.strokeStyle = 'rgba(255,60,60,1)';
          ctx.fillRect(h.x, h.y, h.w, h.h);
          ctx.strokeRect(h.x, h.y, h.w, h.h);
        }
        const p = FF.Col.pushbox(f);
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.strokeRect(p.x, p.y, p.w, p.h);
      }
      for (const p of this.projectiles) {
        const b = p.box();
        ctx.strokeStyle = 'rgba(255,60,60,1)';
        ctx.strokeRect(b.x, b.y, b.w, b.h);
      }
      ctx.restore();
    }
    render(ctx) {
      // cena de anime do Lucas cobrindo a tela: não gasta nada desenhando a arena por baixo
      if (FF.Specials.cineCovers(this)) {
        FF.Specials.drawCine(ctx, this);
        return;
      }
      const cam = this.cam;
      // Three.js: a cena 3D vai para o canvas de trás e o 2D fica transparente
      let R3 = (this._r3 = this.r3());
      if (R3) {
        try {
          R3.frame(this, ctx);
        } catch (e) {
          R3.falhou(e);
          R3 = this._r3 = null; // este quadro sai pelo motor clássico
        }
      }
      // arena 3D de verdade (perspectiva) atrás de tudo
      const gl3d = this.use3D() && (R3 || FF.GL).drawArena(ctx, this.arena.items(), this.arena.view(cam), this.arena.proj(cam, cam.sx, cam.sy), this.arena.def.clear, this.time);
      ctx.save();
      ctx.translate(W / 2 + cam.sx, GY + cam.sy);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-W / 2, -GY);
      if (!gl3d) FF.Stage.drawBack(ctx, cam.x, this, this.time);
      // escurecimento durante especiais
      const darkA = this.freeze ? 0.62 : this.darkT > 0 ? Math.min(0.62, this.darkT / 30) : 0;
      if (darkA > 0) {
        if (R3) R3.dark(darkA);
        else {
          ctx.fillStyle = `rgba(8,5,26,${darkA})`;
          ctx.fillRect(-400, -400, W + 800, FF.H + 800);
        }
        if (this.freeze && this.freeze.owner.def.super === 'cladiio') {
          // linhas de código caindo no fundo
          const uc = this.under(ctx);
          uc.save();
          uc.globalAlpha = 0.25;
          uc.fillStyle = '#4DF3E8';
          uc.font = `22px ${FF.FONT_UI}`;
          for (let i = 0; i < 26; i++) {
            const x = (i * 83) % W;
            const y = ((this.time * 9 + i * 137) % 1200) - 100;
            uc.fillText(['01101', '=>', 'await', '{ }', 'npm i', 'git push'][i % 6], x, y);
          }
          uc.restore();
        }
      }
      // névoa de fumaça no cenário (Hora da Fumada)
      if (this.smokeT > 0) {
        const a = Math.min(1, this.smokeT / 60) * 0.32;
        const uc = this.under(ctx);
        uc.save();
        if (R3) R3.tint(a * 0.5);
        else {
          uc.fillStyle = `rgba(205,210,225,${a * 0.5})`;
          uc.fillRect(-400, -400, W + 800, FF.H + 800);
        }
        for (let i = 0; i < 9; i++) {
          const x = ((i * 260 + this.time * (0.6 + (i % 3) * 0.3)) % (W + 400)) - 200;
          const y = 520 + Math.sin(this.time * 0.01 + i) * 60 + (i % 3) * 90;
          uc.globalAlpha = a;
          uc.fillStyle = '#E6E9F2';
          uc.beginPath();
          uc.ellipse(x, y, 260, 70, 0, 0, Math.PI * 2);
          uc.fill();
        }
        uc.restore();
      }
      // mundo
      ctx.save();
      ctx.translate(W / 2 - cam.x, GY);
      // luzes dinâmicas sob os lutadores
      ctx.save();
      const sp = sprites();
      for (const f of this.f) {
        const img = f.sleeping > 0 ? sp.heal : f.caged > 0 ? sp.smoke : sp[f.id];
        if (R3) R3.glow(img, f.x);
        else ctx.drawImage(img, 0, 0, 840, 590, f.x - 420, -570, 840, 590);
      }
      ctx.restore();
      for (const f of this.f) this.drawShadow(ctx, f);
      // Cladiio: com o Three, o corpo é 3D e aqui ficam só a aura e a cauda de código (atrás)
      for (const s of this.stands) {
        const uc = this.under(ctx);
        uc.save();
        uc.translate(s.x, s.y);
        FF.Anim.drawCladiio(uc, s, this.time, R3 ? 'fundo' : null);
        uc.restore();
      }
      // mais fundo primeiro; na mesma profundidade, quem ataca fica na frente
      const order = this.f.slice().sort((a, b) => {
        const dz = (b.z || 0) - (a.z || 0);
        if (Math.abs(dz) > 20) return dz;
        return (a.state === 'attack' || a.state === 'super' ? 1 : 0) - (b.state === 'attack' || b.state === 'super' ? 1 : 0);
      });
      for (const f of order) if (f.sleeping > 0) this.drawAura(this.under(ctx), f);
      const G3 = R3 || FF.GL;
      G3.begin();
      // robô GLPI do Ed (atrás de todo mundo)
      for (const f of order) if (f.glpi && f.glpi.bot) this.drawFighter(ctx, f.glpi.bot);
      for (const f of order) this.drawFighter(ctx, f);
      for (const f of order) if (f.uber && f.uber.vitor && !f.uber.hide) this.drawFighter(ctx, f.uber.vitor);
      if (R3)
        for (const s of this.stands) {
          ctx.save();
          ctx.translate(s.x, s.y);
          R3.cladiio(ctx, s, this.time);
          ctx.restore();
        }
      G3.flush(ctx);
      for (const f of order) if (f.uber && f.uber.car) this.drawCar(ctx, f.uber.car);
      // tudo que é 3D já foi enviado: desenha a cena Three.js (o 2D segue por cima)
      // r3ok: a cena 3D saiu inteira; se falhar, faíscas e visor voltam ao 2D neste quadro
      let r3ok = false;
      if (R3) {
        try {
          R3.fx(this.fx); // faíscas e poeira em 3D
          R3.end(ctx);
          r3ok = true;
          R3.falhas = 0;
        } catch (e) {
          if (!this._r3erro) console.warn('[R3] falha ao desenhar', e);
          this._r3erro = true;
          // falhando em seguida, a luta ficava sem arena nem lutadores (o 2D achava que o 3D desenhava):
          // depois de 3 quadros seguidos, passa para o motor clássico
          R3.falhou(e);
        }
      }
      // expressão no visor do Cladiio 3D (por cima dele)
      if (r3ok)
        for (const s of this.stands) {
          ctx.save();
          ctx.translate(s.x, s.y);
          FF.Anim.drawCladiio(ctx, s, this.time, 'rosto');
          ctx.restore();
        }
      for (const f of order) if (f.caged > 0) this.drawCage(ctx, f);
      for (const f of order) if (f.whip) this.drawWhip(ctx, f);
      for (const f of order) if (f.tb) FF.Specials.drawTamboreu(ctx, f, this.time);
      for (const f of order) {
        if (f.sleeping > 0) {
          FF.text(ctx, `+${f.healed.toFixed(0)} HP`, f.x, f.y - 200, { size: 34, color: '#7CFF8A', lw: 7 });
        }
        if (f.huT > 0 && f.state === 'super') this.drawHU(ctx, f);
      }
      for (const p of this.projectiles) p.draw(ctx, this.time);
      this.fx.draw(ctx, r3ok); // com o Three, faíscas e poeira já foram desenhadas em 3D
      if (this.training && this.trainingOpts.hitboxes) this.drawHitboxes(ctx);
      ctx.restore();
      if (!gl3d) FF.Stage.drawFront(ctx, cam.x, this, this.time);
      ctx.restore();
      if (this.fx.flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${this.fx.flash * 0.05})`;
        ctx.fillRect(0, 0, W, FF.H);
      }
      // vinheta
      ctx.drawImage(sprites().vig, 0, 0);
      // na cutscene do fechamento o HUD sai de cena
      if (!(this.finisher && this.finisher.phase === 'sig')) FF.UI.hud(ctx, this);
      if (this.cine) FF.Specials.drawCine(ctx, this);
      if (this.finisher) this.finisher.render(ctx);
      else if (this.finishResult && this.rounds.phase === 'matchEnd' && this.finishResult.coins) {
        FF.text(ctx, `+${this.finishResult.coins} Commits`, W / 2, 640, { size: 40, color: '#FFC531', lw: 8 });
      }
    }
  }

  return Battle;
})();
