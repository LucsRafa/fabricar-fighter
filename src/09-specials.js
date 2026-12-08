// ============================================================
// HABILIDADES ESPECIAIS — Cladiio AI, Chama o Uber, Gaiola de Fumaça, agarrões
// e projéteis. O Cladiio é uma entidade interna do jogo.
// ============================================================
FF.Specials = (function () {
  const U = FF.U;
  const S = {};
  S.CLADIIO_DMG = 6;
  S.CLADIIO_HITS = 5;
  S.TADALAS_FRAMES = 300; // 5 s × 60 passos

  // ---------------- início do especial definitivo ----------------
  S.startSuper = function (f) {
    const B = f.battle;
    f.meter = 0;              // barra volta a 0% após o uso
    f.superActive = true;     // trava ganho de barra durante o especial
    f.setState('super', true);
    f.superFrame = 0;
    f.superStow = 0;
    f.superInvuln = true;
    f.vx = 0;
    f.buf.length = 0;
    B.stats.supers[f.id] = (B.stats.supers[f.id] || 0) + 1;
    FF.Audio.sfx('superStart');
    const sup = f.def.super;
    const freeze = { cladiio: 80, uber: 100, tester: 60, fumada: 74, rolamento: 40, chicote: 34, tamboreu: 34, glpi: 64 }[sup] || 70;
    B.startFreeze(f, freeze);
    B.cam.zoomTo(sup === 'cladiio' ? 1.22 : 1.25, f.x);
  };

  S.superUpdate = function (f) {
    const sup = f.def.super;
    if (sup === 'cladiio') S.cladiioUpdate(f);
    else if (sup === 'uber') S.uberUpdate(f);
    else if (sup === 'tester') S.testerUpdate(f);
    else if (sup === 'rolamento') S.rolamentoUpdate(f);
    else if (sup === 'chicote') S.chicoteUpdate(f);
    else if (sup === 'tamboreu') S.tamboreuUpdate(f);
    else if (sup === 'glpi') S.glpiUpdate(f);
    else S.fumadaUpdate(f);
  };

  // ---------------- TOM: Chicote do Prazo ----------------
  S.WHIP_HITS = 6;
  S.WHIP_DMG = 4;
  S.WHIP_RANGE = 560;
  const WHIP_TXT = ['TRABALHA!', 'MAIS UMA HU!', 'PRAZO É HOJE!', 'HORA EXTRA!', 'SEM CAFÉ!', 'ENTREGA!'];
  S.chicoteUpdate = function (f) {
    const B = f.battle;
    const t = f.superFrame++;
    const o = f.opp;
    f.vx = 0;
    if (!f.whip) f.whip = { lash: 0, hits: 0, caught: null, t: 0 };
    const w = f.whip;
    if (w.lash > 0) w.lash--;
    if (t === 4) {
      f.face = 'shout';
      f.say(f.def.lines.super); // "TRABALHA MAIS!"
      B.message('TRABALHA MAIS!', f.slot, 'callout');
      FF.Audio.sfx('whooshH');
    }
    if (t === 8) B.darkT = 34;
    if (t === 34) {
      // primeira chicotada decide se pegou o rival (alcance longo)
      const dist = Math.abs(o.x - f.x);
      w.caught = dist <= S.WHIP_RANGE && !o.isInvulnerable() && o.state !== 'thrown';
      w.lash = 8;
      FF.Audio.sfx('whooshH');
      if (w.caught) S.whipHit(f, o);
      else B.fx.text(f.x + f.facing * 300, f.y - 260, 'FORA DO ESCOPO', '#C9CEF5', 30, 40);
    }
    if (w.caught && t > 34 && (t - 34) % 14 === 0 && w.hits < S.WHIP_HITS) {
      w.lash = 8;
      FF.Audio.sfx('whooshH');
      S.whipHit(f, o);
    }
    const end = w.caught ? 34 + 14 * (S.WHIP_HITS - 1) + 22 : 62;
    if (t >= end) {
      f.whip = null;
      f.face = 'normal';
      f.superActive = false;
      f.superInvuln = false;
      f.setState('idle', true);
    }
  };
  S.whipHit = function (f, o) {
    const B = f.battle;
    const w = f.whip;
    w.hits++;
    B.stats.whipHits++;
    const last = w.hits >= S.WHIP_HITS;
    const dir = Math.sign(o.x - f.x) || f.facing;
    const px = o.x - dir * 20, py = o.y - o.def.height * 0.6;
    FF.Audio.sfx('punchH');
    FF.Audio.sfx('block');
    B.cam.shake(last ? 18 : 8);
    B.fx.text(px + ((w.hits % 3) - 1) * 70, py - 70 - (w.hits % 3) * 42, WHIP_TXT[w.hits - 1] || 'TRABALHA!', '#FFC531', 36, 26);
    if (o.hp <= 0) return;
    if (o.sleeping > 0 && o.hp - S.WHIP_DMG > 0) {
      FF.Combat.damage(o, S.WHIP_DMG);
      B.stats.whipDamage += S.WHIP_DMG;
      o.flash = 5;
      B.onHit(f, o, S.WHIP_DMG);
      return;
    }
    if (o.sleeping > 0) o.sleeping = 0;
    // cada chicotada causa exatamente 4 de dano (sem escala, não dá para defender)
    FF.Combat.damage(o, S.WHIP_DMG);
    B.stats.whipDamage += S.WHIP_DMG;
    o.comboHits++;
    o.comboDmg += S.WHIP_DMG;
    o.face = 'hurt';
    o.flash = 5;
    o.gainMeter(3);
    o.hitstop = last ? 12 : 6;
    B.fx.spark(px, py, -dir, '#FFE7A3', last ? 18 : 10, last ? 1.4 : 1);
    B.onHit(f, o, S.WHIP_DMG);
    if (last || o.hp <= 0) {
      o.setState('juggle', true);
      o.airborne = true;
      o.y = Math.min(o.y, -4);
      o.vy = -15;
      o.vx = dir * 14;
      o.juggleKD = true;
      o.juggleInvuln = true;
      o.juggleCount = FF.JUGGLE_LIMIT;
      B.message('SUPER COMBO', f.slot);
      if (o.hp <= 0) B.rounds.onKO(o, f);
    } else {
      o.setState('hitstun', true);
      o.hitstun = 20;
      o.hitHigh = true;
      o.vx = -dir * 1.5; // puxado de leve pelo chicote
      if (o.airborne) o.vy = -4;
    }
  };

  // ---------------- RODOLFO: Saque de Tamboréu ----------------
  S.TB_BALLS = 8;
  S.TB_DMG = 3;
  S.TB_START = 30; // quadro do primeiro saque
  S.TB_EVERY = 9;  // intervalo entre saques
  const TB_TXT = ['SAQUE!', 'PING!', 'ACE!', 'NA LINHA!', 'BOLA DENTRO!', 'REQUEST!', 'TIMEOUT!', 'PONTO!'];
  S.tamboreuUpdate = function (f) {
    const B = f.battle;
    const t = f.superFrame++;
    const o = f.opp;
    f.vx = 0;
    if (!f.tb) f.tb = { balls: [], served: 0, hits: 0, swing: 0 };
    const tb = f.tb;
    if (tb.swing > 0) tb.swing--;
    if (t === 2) f.prop = 'racket'; // saca a raquete de tamboréu
    if (t === 4) {
      f.face = 'shout';
      f.say(f.def.lines.super);
      B.message('SAQUE DE TAMBORÉU!', f.slot, 'callout');
      FF.Audio.sfx('whooshH');
    }
    if (t === 8) B.darkT = 30;
    // saques em sequência, cada bolinha mira onde o rival está agora
    if (t >= S.TB_START && tb.served < S.TB_BALLS && (t - S.TB_START) % S.TB_EVERY === 0) {
      const dir = Math.sign(o.x - f.x) || f.facing;
      f.facing = dir;
      const hx = f.x + dir * f.def.width * 0.9;
      const hy = f.y - f.def.height * 0.72;
      const tx = o.x, ty = o.y - o.def.height * (0.45 + (tb.served % 3) * 0.12);
      const dist = Math.max(1, Math.hypot(tx - hx, ty - hy));
      const sp = 34;
      tb.balls.push({ x: hx, y: hy, vx: ((tx - hx) / dist) * sp, vy: ((ty - hy) / dist) * sp - 3, life: 70, spin: 0, trail: [] });
      tb.served++;
      tb.swing = 7;
      FF.Audio.sfx('pock');
      FF.Audio.sfx('whoosh');
    }
    // bolinhas em voo
    for (const b of tb.balls) {
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 6) b.trail.shift();
      b.x += b.vx;
      b.y += b.vy;
      b.vy += 0.35;
      b.spin += 0.5;
      b.life--;
      if (b.y > -16) {
        // quicou no chão: some com poeira
        b.life = 0;
        B.fx.dust(b.x, 0, 2);
      }
      if (b.life > 0 && !o.isInvulnerable() && o.state !== 'thrown') {
        const box = { x: b.x - 26, y: b.y - 26, w: 52, h: 52 };
        if (FF.Col.hurtboxes(o).some((h) => FF.Col.overlap(box, h))) {
          b.life = 0;
          S.tbHit(f, o, b);
        }
      }
      if (b.x < (f.battle.arena ? f.battle.arena.lo : 0) - 400 || b.x > (f.battle.arena ? f.battle.arena.hi : FF.STAGE_W) + 400) b.life = 0;
    }
    tb.balls = tb.balls.filter((b) => b.life > 0);
    const end = S.TB_START + S.TB_EVERY * (S.TB_BALLS - 1) + 26;
    if (t >= end && tb.balls.length === 0) {
      f.tb = null;
      f.prop = null;
      f.face = 'normal';
      f.superActive = false;
      f.superInvuln = false;
      f.setState('idle', true);
    }
  };
  S.tbHit = function (f, o, b) {
    const B = f.battle;
    const tb = f.tb;
    tb.hits++;
    B.stats.ballHits = (B.stats.ballHits || 0) + 1;
    const last = tb.served >= S.TB_BALLS && tb.balls.filter((x) => x.life > 0).length === 0;
    const dir = Math.sign(b.vx) || f.facing;
    FF.Audio.sfx('punchM');
    B.cam.shake(last ? 16 : 6);
    B.fx.text(b.x + ((tb.hits % 3) - 1) * 60, b.y - 60 - (tb.hits % 3) * 38, TB_TXT[(tb.hits - 1) % TB_TXT.length], '#E3F27A', 34, 24);
    if (o.hp <= 0) return;
    if (o.sleeping > 0 && o.hp - S.TB_DMG > 0) {
      FF.Combat.damage(o, S.TB_DMG);
      B.stats.ballDamage = (B.stats.ballDamage || 0) + S.TB_DMG;
      o.flash = 5;
      B.onHit(f, o, S.TB_DMG);
      return;
    }
    if (o.sleeping > 0) o.sleeping = 0;
    // cada bolinha causa exatamente 3 de dano (sem escala, não dá para defender)
    FF.Combat.damage(o, S.TB_DMG);
    B.stats.ballDamage = (B.stats.ballDamage || 0) + S.TB_DMG;
    o.comboHits++;
    o.comboDmg += S.TB_DMG;
    o.face = 'hurt';
    o.flash = 5;
    o.gainMeter(2);
    o.hitstop = last ? 12 : 5;
    B.fx.spark(b.x, b.y, -dir, '#E3F27A', last ? 18 : 9, last ? 1.4 : 0.9);
    B.onHit(f, o, S.TB_DMG);
    if (last || o.hp <= 0) {
      o.setState('juggle', true);
      o.airborne = true;
      o.y = Math.min(o.y, -4);
      o.vy = -14;
      o.vx = dir * 13;
      o.juggleKD = true;
      o.juggleInvuln = true;
      o.juggleCount = FF.JUGGLE_LIMIT;
      B.message('SUPER COMBO', f.slot);
      if (o.hp <= 0) B.rounds.onKO(o, f);
    } else {
      o.setState('hitstun', true);
      o.hitstun = 16;
      o.hitHigh = b.y < o.y - o.def.height * 0.6;
      o.vx = dir * 2.5;
      if (o.airborne) o.vy = -3;
    }
  };
  // bolinha de tamboréu (verde-limão com a costura branca)
  S.drawTBall = function (ctx, x, y, r, spin) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin || 0);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#F4FF8A');
    g.addColorStop(0.7, '#CDE63A');
    g.addColorStop(1, '#9BB51E');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#1A1033';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(2, r * 0.14);
    ctx.beginPath();
    ctx.arc(-r * 1.05, 0, r * 0.8, -0.95, 0.95);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 1.05, 0, r * 0.8, Math.PI - 0.95, Math.PI + 0.95);
    ctx.stroke();
    ctx.restore();
  };
  S.drawTamboreu = function (ctx, f, time) {
    const tb = f.tb;
    if (!tb) return;
    for (const b of tb.balls) {
      b.trail.forEach((p, i) => {
        ctx.globalAlpha = ((i + 1) / b.trail.length) * 0.35;
        S.drawTBall(ctx, p.x, p.y, 14 + i, b.spin);
      });
      ctx.globalAlpha = 1;
      S.drawTBall(ctx, b.x, b.y, 22, b.spin);
    }
  };

  // ---------------- ED: Chamado no GLPI ----------------
  S.GLPI_HITS = 4;
  S.GLPI_DMG = 6;
  S.GLPI_K = 88;        // escala do robô (≈ 590 px de altura)
  S.GLPI_YAW = 0.3;     // robô um pouco mais virado para a câmera
  S.GLPI_DIST = 300;    // distância do robô ao alvo na hora de bater
  const rad = (d) => (d * Math.PI) / 180;
  const ease = (k) => k * k * (3 - 2 * k);
  S.is3D = () => !!(FF.GL && FF.GL.ok && !FF.force2D);
  // mão do robô (ponto onde ele segura o Ed) e direção do antebraço, no mundo
  S.robotHand = function (r) {
    const RB = FF.GL.RB;
    const A = (v) => FF.GL.robotToActor(v, r.k);
    const sh = A(RB.shL), el = A(RB.elL), gp = A(RB.gripL);
    const rot = (p, c, a) => {
      const dx = p[0] - c[0], dy = p[1] - c[1], cs = Math.cos(a), sn = Math.sin(a);
      return [c[0] + dx * cs - dy * sn, c[1] + dx * sn + dy * cs, p[2]];
    };
    const e1 = rot(el, sh, r.aL1);
    const g1 = rot(rot(gp, el, r.aL2), sh, r.aL1);
    const ux = g1[0] - e1[0], uy = g1[1] - e1[1];
    const l = Math.hypot(ux, uy) || 1;
    const Y = S.is3D() ? FF.GL.yaw + S.GLPI_YAW : 0;
    const cY = Math.cos(Y), sY = Math.sin(Y);
    return { x: r.x + r.facing * (g1[0] * cY - g1[2] * sY), y: r.y - g1[1] - (r.bob || 0), ux: ux / l, uy: uy / l, cY: S.is3D() ? Math.cos(FF.GL.yaw) : 1 };
  };
  S.glpiUpdate = function (f) {
    const B = f.battle;
    const t = f.superFrame++;
    f.vx = 0;
    if (f.held) return; // o robô controla o Ed
    if (t === 2) {
      f.prop = 'oreo'; // tira a Oreo do bolso
      FF.Audio.sfx('whoosh');
    }
    if (t === 8) B.darkT = 100;
    if (t >= 10 && t < 40 && t % 7 === 3) {
      FF.Audio.sfx('crunch');
      const hp = f.headPos || { x: f.x + f.facing * 30, y: f.y - f.def.height * 0.9 };
      B.fx.spark(hp.x + f.facing * 26, hp.y + 22, f.facing, '#2A1A14', 5, 0.5);
    }
    if (t === 14) B.fx.text(f.x + f.facing * 70, f.y - f.def.height - 60, 'CROC!', '#F3EFE6', 40, 30);
    if (t === 30) {
      f.face = 'shout';
      f.say(f.def.lines.super);
      B.message('GLPI, ABRE CHAMADO!', f.slot, 'callout');
    }
    if (t === 40) {
      f.prop = null;
      f.face = 'normal';
    }
    if (t === 44) {
      const bot = new GlpiBot(f);
      B.stands.push(bot);
      FF.Audio.sfx('glpi');
      B.fx.ring(bot.x, -300, '#3EA8FF', 320, 12);
      B.fx.ring(bot.x, -300, '#8FD0FF', 200, 6);
    }
    // o robô devolve o Ed ao chão no fim; se sumir antes por algum motivo, encerra aqui
    if (t > 60 && !B.standOf(f)) {
      f.prop = null;
      f.superActive = false;
      f.superInvuln = false;
      f.setState('idle', true);
    }
  };
  class GlpiBot {
    constructor(owner) {
      this.kind = 'glpi';
      this.owner = owner;
      this.target = owner.opp;
      this.facing = owner.facing;
      this.k = S.GLPI_K;
      this.x = U.clamp(owner.x - owner.facing * 150, 120, FF.STAGE_W - 120);
      this.y = 0;
      this.alpha = 0;
      this.phase = 'emerge';
      this.t = 0;
      this.strikes = 0;
      this.landed = 0;
      this.wait = 0;
      this.aL1 = rad(6);
      this.aL2 = 0;
      this.aR1 = rad(-4);
      this.aR2 = 0;
      this.head = 0;
      this.bob = 0;
      this.done = false;
      this.from = null;
      this.kw = ['CHAMADO ABERTO!', 'PRIORIDADE ALTA!', 'SLA ESTOURADO!', 'CHAMADO FECHADO!'];
    }
    canHit() {
      const s = this.target.state;
      return !['knockdown', 'wakeup', 'thrown', 'intro', 'win', 'lose'].includes(s);
    }
    // prende o Ed na mão do robô, pelos pés, apontando na direção do antebraço
    hold(k) {
      const o = this.owner;
      const dm = o.def.dims;
      const Lh = dm.thigh + dm.shin;
      const G0 = FF.Anim.standHeight(o.id);
      if (!this.from) this.from = { x: o.x, y: o.y + G0 - Lh, f: o.facing };
      o.facing = this.facing;
      const h = S.robotHand(this);
      const r = Math.atan2(h.ux, h.uy);
      const tx = h.x + o.facing * Lh * Math.sin(r) * h.cY;
      const ty = h.y + G0 - Lh * Math.cos(r);
      o.held = this;
      if (o.z) o.z = 0;
      o.x = this.from.x + (tx - this.from.x) * k;
      o.y = this.from.y + (ty - this.from.y) * k;
      o.heldRot = (r * 180) / Math.PI * k;
      o.airborne = false;
      o.vx = o.vy = 0;
    }
    release(B) {
      const o = this.owner;
      if (o.held !== this) return;
      o.held = null;
      o.heldRot = 0;
      o.y = 0;
      o.x = U.clamp(o.x, 70, FF.STAGE_W - 70);
      o.face = 'normal';
      B.fx.dust(o.x, 0, 6);
      FF.Audio.sfx('land');
      if (o.state === 'super') {
        o.prop = null;
        o.superActive = false;
        o.superInvuln = false;
        o.setState('idle', true);
      }
    }
    update(B) {
      this.t++;
      const t = this.t;
      const tg = this.target;
      const side = Math.sign(tg.x - this.x) || this.facing;
      this.bob = Math.sin(B.time * 0.12) * 4;
      this.aR1 = rad(-4 + Math.sin(B.time * 0.08) * 4);
      switch (this.phase) {
        case 'emerge':
          this.alpha = Math.min(1, this.alpha + 0.06);
          if (t % 3 === 0) B.fx.code(this.x, this.y - 300, 1);
          if (!B.freeze && this.alpha >= 1) {
            this.phase = 'grab';
            this.t = 0;
          }
          break;
        case 'grab': {
          // estica o braço e pega o Ed pelos pés
          const k = U.clamp(t / 14, 0, 1);
          this.aL1 = rad(6 + 99 * ease(k));
          this.aL2 = rad(-10 * k);
          this.hold(U.clamp((t - 6) / 8, 0, 1));
          if (t === 10) {
            this.owner.face = 'shock';
            B.fx.text(this.owner.x, this.owner.y - 120, 'EI, ME SOLTA!', '#8FD0FF', 34, 34);
            FF.Audio.sfx('whoosh');
          }
          if (t >= 16) {
            this.phase = 'raise';
            this.t = 0;
          }
          break;
        }
        case 'raise': {
          const k = ease(U.clamp(t / 12, 0, 1));
          this.aL1 = rad(105 + 85 * k);
          this.aL2 = rad(-10 - 15 * k);
          this.hold(1);
          if (t >= 14) {
            this.phase = 'dash';
            this.t = 0;
            FF.Audio.sfx('dash');
          }
          break;
        }
        case 'dash': {
          this.facing = side;
          const tx = tg.x - side * S.GLPI_DIST;
          this.x += U.clamp(tx - this.x, -40, 40);
          if (t % 2 === 0) B.fx.dust(this.x, 0, 1);
          this.hold(1);
          if (Math.abs(tx - this.x) < 8 || t > 40) {
            this.phase = 'strike';
            this.t = 0;
          }
          break;
        }
        case 'strike': {
          this.facing = side;
          const tx = tg.x - side * S.GLPI_DIST;
          this.x += (tx - this.x) * 0.3;
          if (!this.canHit() && this.wait < 70 && this.strikes < S.GLPI_HITS) {
            this.wait++;
            this.t = 0;
            this.aL1 += (rad(150) - this.aL1) * 0.3;
            this.hold(1);
            break;
          }
          // 4 espadadas: prepara (sobe) e corta (desce) com o Ed
          const sched = [12, 30, 48, 70];
          let a;
          let slash = false;
          if (this.strikes < S.GLPI_HITS) {
            const d = t - sched[this.strikes];
            const end = this.strikes % 2 ? 80 : 64;
            if (d < -12) a = 150;
            else if (d < -4) a = 150 + 58 * ease((d + 12) / 8);
            else {
              a = 208 + (end - 208) * ((d + 4) / 4);
              slash = true;
            }
            if (d === -3) FF.Audio.sfx('whooshH');
            if (d === 0) this.strike(B, this.strikes);
          } else a = 120;
          if (slash) this.aL1 = rad(a);
          else this.aL1 += (rad(a) - this.aL1) * 0.35;
          this.aL2 = rad(-25);
          this.hold(1);
          if (this.strikes >= S.GLPI_HITS && t > sched[S.GLPI_HITS - 1] + 26) {
            this.phase = 'putdown';
            this.t = 0;
          }
          break;
        }
        case 'putdown': {
          // devolve o Ed ao chão
          this.aL1 += (rad(96) - this.aL1) * 0.3;
          this.aL2 += (rad(-10) - this.aL2) * 0.3;
          this.hold(1);
          if (t >= 12) {
            this.release(B);
            this.phase = 'vanish';
            this.t = 0;
          }
          break;
        }
        case 'vanish':
          this.aL1 += (rad(6) - this.aL1) * 0.2;
          this.alpha -= 1 / 18;
          if (t % 2 === 0) B.fx.code(this.x, this.y - 300, 2);
          if (this.alpha <= 0) {
            this.alpha = 0;
            this.done = true;
          }
          break;
      }
    }
    strike(B, i) {
      const tg = this.target;
      const last = i === S.GLPI_HITS - 1;
      this.strikes++;
      B.stats.glpiHits = (B.stats.glpiHits || 0) + 1;
      const px = tg.x - this.facing * 30;
      const py = tg.y - tg.def.height * 0.6;
      FF.Audio.sfx('punchH');
      B.fx.text(tg.x - this.facing * 20, tg.y - tg.def.height - 60 - (i % 2) * 44, this.kw[i], '#8FD0FF', 40, 40);
      B.cam.shake(last ? 22 : 10);
      if (tg.tadalas > 0) {
        B.fx.text(px, py - 40, 'IMUNE', '#FFC531', 44, 40);
        B.fx.spark(px, py, this.facing, '#FFC531', 8, 1);
        FF.Audio.sfx('imune');
        B.stats.immuneHits++;
        return;
      }
      if (!this.canHit() || tg.hp <= 0) return;
      if (tg.sleeping > 0 && tg.hp - S.GLPI_DMG > 0) {
        FF.Combat.damage(tg, S.GLPI_DMG);
        this.landed++;
        B.stats.glpiDamage = (B.stats.glpiDamage || 0) + S.GLPI_DMG;
        tg.flash = 5;
        B.fx.spark(px, py, this.facing, '#8FD0FF', 10, 1);
        B.onHit(this.owner, tg, S.GLPI_DMG);
        return;
      }
      if (tg.sleeping > 0) tg.sleeping = 0;
      // cada espadada causa exatamente 6 de dano (inbloqueável, sem escala)
      FF.Combat.damage(tg, S.GLPI_DMG);
      this.landed++;
      B.stats.glpiDamage = (B.stats.glpiDamage || 0) + S.GLPI_DMG;
      tg.comboHits++;
      tg.comboDmg += S.GLPI_DMG;
      tg.face = 'hurt';
      tg.flash = 5;
      tg.gainMeter(3);
      tg.hitstop = last ? 14 : 7;
      B.fx.spark(px, py, this.facing, last ? '#FFC531' : '#8FD0FF', last ? 22 : 12, last ? 1.6 : 1.1);
      B.fx.flash = last ? 6 : 2;
      B.onHit(this.owner, tg, S.GLPI_DMG);
      if (last || tg.hp <= 0) {
        tg.setState('juggle', true);
        tg.airborne = true;
        tg.y = Math.min(tg.y, -4);
        tg.vy = -17;
        tg.vx = this.facing * 22;
        tg.juggleKD = true;
        tg.juggleInvuln = true;
        tg.juggleCount = FF.JUGGLE_LIMIT;
        B.message('SUPER COMBO', this.owner.slot);
        if (tg.hp <= 0) B.rounds.onKO(tg, this.owner);
      } else {
        tg.setState('hitstun', true);
        tg.hitstun = 22;
        tg.hitHigh = true;
        tg.vx = this.facing * 3;
        if (tg.airborne) {
          tg.vy = -3;
          tg.floatT = 14;
        }
      }
    }
  }
  S.GlpiBot = GlpiBot;
  // desenho do robô: 3D com o modelo GLB; no modo 2D, versão desenhada
  S.drawGlpiBot = function (ctx, s, time) {
    // sombra
    ctx.save();
    ctx.globalAlpha = 0.35 * s.alpha;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(s.x, 0, 120, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = s.alpha;
    const ok = S.is3D() && FF.GL.drawRobot(ctx, { x: s.x, y: s.y, facing: s.facing, k: s.k, aL1: s.aL1, aL2: s.aL2, aR1: s.aR1, aR2: s.aR2, head: s.head, bob: s.bob, yawX: S.GLPI_YAW });
    if (!ok) S.drawGlpi2D(ctx, s);
    ctx.restore();
  };
  S.drawGlpi2D = function (ctx, s) {
    const k = s.k;
    ctx.save();
    ctx.translate(s.x, s.y - (s.bob || 0));
    ctx.scale(s.facing, 1);
    const OUT = '#0A1A33';
    const P = (x, z) => ({ x: x * k, y: -z * k });
    const cap = (a, b, w, col) => {
      ctx.lineCap = 'round';
      ctx.strokeStyle = OUT;
      ctx.lineWidth = w + 6;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.stroke();
    };
    const blob = (c, rx, ry, col) => {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 3;
      ctx.stroke();
    };
    const arm = (a1, a2, col) => {
      const sh = P(0, 4.05);
      const rot = (v, a) => ({ x: v.x * Math.cos(a) + v.y * Math.sin(a), y: -v.x * Math.sin(a) + v.y * Math.cos(a) });
      const up = rot({ x: 0.04 * k, y: 0.62 * k }, -a1);
      const el = { x: sh.x + up.x, y: sh.y + up.y };
      const lo = rot({ x: 0.27 * k, y: 0.68 * k }, -(a1 + a2));
      const gp = { x: el.x + lo.x, y: el.y + lo.y };
      cap(sh, el, 0.36 * k, col);
      blob(el, 0.2 * k, 0.2 * k, '#243347');
      cap(el, gp, 0.36 * k, col);
      blob(gp, 0.22 * k, 0.2 * k, col);
    };
    arm(s.aR1 || 0, s.aR2 || 0, '#B8CCE0'); // braço de trás
    // pernas e botas
    for (const [dx, col] of [[-0.12, '#B8CCE0'], [0.12, '#D4E8F7']]) {
      cap(P(dx, 2.6), P(dx, 0.5), 0.42 * k, col);
      blob(P(dx, 1.6), 0.24 * k, 0.2 * k, '#243347');
      blob(P(dx + 0.12, 0.24), 0.42 * k, 0.22 * k, col);
    }
    // tronco
    ctx.beginPath();
    ctx.ellipse(0, -3.6 * k, 0.5 * k, 0.85 * k, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#F5FBFF';
    ctx.fill();
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 3;
    ctx.stroke();
    blob(P(0.05, 2.95), 0.36 * k, 0.22 * k, '#0D4FA3');
    FF.text(ctx, 'GLPI', 0.18 * k, -3.75 * k, { size: 0.3 * k, color: '#0D4FA3', stroke: '#F5FBFF', lw: 2 });
    blob(P(-0.05, 4.2), 0.42 * k, 0.32 * k, '#0D4FA3'); // ombreira
    // cabeça
    blob(P(0, 5.35), 0.92 * k, 0.9 * k, '#F5FBFF');
    ctx.beginPath();
    ctx.ellipse(0.42 * k, -5.38 * k, 0.5 * k, 0.6 * k, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#02060D';
    ctx.fill();
    ctx.strokeStyle = '#243347';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#14D9FF';
    ctx.shadowColor = '#14D9FF';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.ellipse(0.5 * k, -5.5 * k, 0.07 * k, 0.15 * k, 0, 0, Math.PI * 2);
    ctx.ellipse(0.72 * k, -5.5 * k, 0.06 * k, 0.14 * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#14D9FF';
    ctx.lineWidth = 0.06 * k;
    ctx.beginPath();
    ctx.arc(0.6 * k, -5.3 * k, 0.14 * k, 0.3, Math.PI - 0.3);
    ctx.stroke();
    ctx.shadowBlur = 0;
    blob(P(-0.15, 5.37), 0.22 * k, 0.38 * k, '#0D4FA3'); // fone
    cap(P(-0.05, 6.1), P(-0.05, 6.55), 0.06 * k, '#D4E8F7'); // antena
    blob(P(-0.05, 6.6), 0.08 * k, 0.08 * k, '#0FB8FA');
    // braço da frente (segura o Ed)
    arm(s.aL1 || 0, s.aL2 || 0, '#D4E8F7');
    ctx.restore();
  };

  // ---------------- MARCUS: Rolamento ----------------
  S.ROLL_HITS = 3;
  S.ROLL_DMG = 8;
  S.rolamentoUpdate = function (f) {
    const B = f.battle;
    const t = f.superFrame++;
    const o = f.opp;
    if (t === 4) {
      f.face = 'shout';
      f.say(f.def.lines.super);
      B.message('ROLAMENTO!', f.slot, 'callout');
    }
    if (t === 8) B.darkT = 40;
    if (t >= 10 && t < 40 && t % 3 === 0) B.fx.dust(f.x, 0, 3);
    // a barra "compila" antes de sair rolando
    if (t === 12) B.fx.text(f.x, f.y - f.def.height - 40, 'COMPILANDO...', '#9EC1FF', 34, 26);
    if (t === 36) B.fx.text(f.x, f.y - f.def.height - 40, 'BUILD OK ✓', '#7CFF8A', 40, 40);
    if (t === 18) {
      // encolhe e vira bola, girando no lugar para "carregar"
      f.rolling = true;
      FF.Audio.sfx('dash');
    }
    if (t < 40) {
      f.vx = 0;
      return;
    }
    if (t === 40) {
      f.rollPhase = 'roll';
      f.rollHits = 0;
      f.rollT = 0;
      f.rollCd = 0;
      f.rollDir = Math.sign(o.x - f.x) || f.facing;
      f.face = 'normal';
      FF.Audio.sfx('wave');
      B.cam.shake(10);
    }
    if (f.rollPhase === 'roll') {
      f.rollT++;
      if (f.rollCd > 0) {
        // quica para trás depois da pancada
        f.rollCd--;
        f.vx = -f.rollDir * 14;
        if (FF.Combat.atWall(f)) {
          f.rollCd = 0;
          B.cam.shake(8);
          FF.Audio.sfx('land');
        }
      } else {
        // sai rolando pra cima do adversário
        f.rollDir = Math.sign(o.x - f.x) || f.rollDir;
        f.vx = f.rollDir * 30;
      }
      if (B.time % 2 === 0) B.fx.dust(f.x - f.vx * 2, 0, 1, -Math.sign(f.vx));
      if (f.rollCd === 0 && !o.isInvulnerable() && o.state !== 'thrown') {
        const R = f.ballR || 100;
        const box = { x: f.x - R, y: -2 * R, w: 2 * R, h: 2 * R };
        if (FF.Col.hurtboxes(o).some((h) => FF.Col.overlap(box, h))) S.rollHit(f, o);
      }
      if (f.rollHits >= S.ROLL_HITS || f.rollT > 260) {
        f.rollPhase = 'uncurl';
        f.rolling = false;
        f.rollT = 0;
      }
      return;
    }
    if (f.rollPhase === 'uncurl') {
      f.rollT++;
      f.vx *= 0.8;
      if (f.rollT >= 14) {
        f.rollPhase = null;
        f.superActive = false;
        f.superInvuln = false;
        f.setState('idle', true);
      }
    }
  };
  S.rollHit = function (f, o) {
    const B = f.battle;
    f.rollHits++;
    B.stats.rollHits++;
    const last = f.rollHits >= S.ROLL_HITS;
    f.rollCd = last ? 30 : 16;
    const px = (f.x + o.x) / 2, py = o.y - o.def.height * 0.45;
    B.cam.shake(last ? 22 : 12);
    FF.Audio.sfx('punchH');
    FF.Audio.sfx('kickH');
    if (o.hp <= 0) return;
    if (o.sleeping > 0 && o.hp - S.ROLL_DMG > 0) {
      FF.Combat.damage(o, S.ROLL_DMG);
      B.stats.rollDamage += S.ROLL_DMG;
      o.flash = 5;
      B.onHit(f, o, S.ROLL_DMG);
      return;
    }
    if (o.sleeping > 0) o.sleeping = 0;
    // cada pancada causa exatamente 8 de dano (inbloqueável, sem escala)
    FF.Combat.damage(o, S.ROLL_DMG);
    B.stats.rollDamage += S.ROLL_DMG;
    o.comboHits++;
    o.comboDmg += S.ROLL_DMG;
    o.face = 'hurt';
    o.flash = 5;
    o.gainMeter(3);
    o.hitstop = last ? 14 : 8;
    B.fx.spark(px, py, f.rollDir, last ? '#FFC531' : '#9EC1FF', last ? 22 : 14, last ? 1.6 : 1.2);
    B.fx.text(px, py - 70, ['COMMIT!', 'PUSH!', 'DEPLOY!'][f.rollHits - 1] || 'PUSH!', '#F3F6FF', 50, 40);
    B.onHit(f, o, S.ROLL_DMG);
    if (last || o.hp <= 0) {
      o.setState('juggle', true);
      o.airborne = true;
      o.y = Math.min(o.y, -4);
      o.vy = -18;
      o.vx = f.rollDir * 20;
      o.juggleKD = true;
      o.juggleInvuln = true;
      o.juggleCount = FF.JUGGLE_LIMIT;
      B.message('SUPER COMBO', f.slot);
      if (o.hp <= 0) B.rounds.onKO(o, f);
    } else {
      o.setState('hitstun', true);
      o.hitstun = 28;
      o.hitHigh = false;
      o.vx = f.rollDir * 10;
      if (o.airborne) o.vy = -6;
    }
  };

  // ---------------- JAILSON: Tester Culposo ----------------
  S.TESTER_HEAL = 25;
  S.TESTER_SLEEP = 240; // 4 s
  S.testerUpdate = function (f) {
    const B = f.battle;
    const t = f.superFrame++;
    f.vx = 0;
    if (t === 2) {
      // 1–3. vai abrir uma HU: pose concentrada e o cartão da HU aparece
      f.huT = 1;
      FF.Audio.sfx('laptop');
      f.face = 'normal';
    }
    if (t === 6) {
      f.say(f.def.lines.super);
      B.message('TESTER CULPOSO!', f.slot, 'callout');
    }
    if (t === 8) B.darkT = 55;
    if (t === 40) {
      // 4. ... e pega no sono
      f.face = 'yawn';
      FF.Audio.sfx('yawn');
    }
    if (t === 58) {
      f.face = 'sleep';
      f.sleeping = S.TESTER_SLEEP;
      f.healed = 0;
      f.superInvuln = false;
      f.huT = 0;
      B.stats.testerActivations++;
    }
    if (f.sleeping > 0) {
      // 5. recupera vida gradualmente enquanto dorme
      const step = S.TESTER_HEAL / S.TESTER_SLEEP;
      const gain = Math.min(step, f.def.hp - f.hp);
      f.hp += Math.max(0, gain);
      f.healed += step;
      B.stats.testerHealed += Math.max(0, gain);
      B.stats.sleepFrames++;
      if (f.sleeping % 18 === 0) B.fx.text(f.x - f.facing * 20 + Math.sin(f.sleeping) * 20, f.y - 120, 'Z', '#C4F59E', 30 + (f.sleeping % 54) / 3, 60, { vy: -2.4 });
      if (f.sleeping % 40 === 0) {
        B.fx.text(f.x + f.facing * 40, f.y - 170, '+' + Math.round(step * 40), '#7CFF8A', 34, 40);
        FF.Audio.sfx('snore', 0.7);
      }
      if (--f.sleeping === 0) {
        f.superWake = 26;
        f.face = 'yawn';
        B.fx.text(f.x, f.y - f.def.height - 40, 'ACORDOU!', '#F3F6FF', 36, 50);
      }
      return;
    }
    if (f.superWake > 0) {
      // 8. acorda e volta ao combate
      if (--f.superWake === 0) {
        f.superActive = false;
        f.face = 'normal';
        f.setState('idle', true);
      }
    }
  };

  // ---------------- THIAGO: Gaiola de Fumaça ----------------
  // acende o cigarro, traga e sopra uma nuvem que prende o rival numa gaiola de fumaça:
  // 4 s lá dentro perdendo 30 de vida; ao sair, intoxicado, perde 2 por segundo por 6 s
  S.CAGE_FRAMES = 240;   // 4 s
  S.CAGE_DMG = 30;
  S.DOT_FRAMES = 360;    // 6 s
  S.DOT_DMG = 12;        // 2 por segundo
  S.SMOKE_RANGE = 1150;
  S.fumadaUpdate = function (f) {
    const B = f.battle;
    const t = f.superFrame++;
    const o = f.opp;
    f.vx = 0;
    const dir = Math.sign(o.x - f.x) || f.facing;
    const mouth = () => f.emberPos || { x: f.x + f.facing * 40, y: f.y - f.def.height + 30 };
    if (t === 4) {
      // tira o cigarro do bolso e põe na boca
      FF.Audio.sfx('laptop', 0.6);
      B.fx.text(f.x - f.facing * 40, f.y - f.def.height - 30, '*tsc*', '#FFE16A', 30, 30);
    }
    if (t === 6) B.darkT = 70;
    if (t >= 8 && t < 18) {
      // isqueiro
      const m = mouth();
      B.fx.add({ t: 'flame', x: m.x + U.rand(-4, 4), y: m.y + 6, vx: 0, vy: -2, life: 8, max: 8, color: U.choice(['#FFC531', '#FF8A3D']), r: U.rand(5, 9), g: 0 });
    }
    if (t === 12) {
      f.face = 'drag';
      FF.Audio.sfx('inhale');
    }
    if (t === 18) {
      f.say(f.def.lines.super); // "Hora da fumada"
      B.message('GAIOLA DE FUMAÇA', f.slot, 'callout');
    }
    if (t === 36) {
      // sopra a nuvem na direção do rival
      f.face = 'normal';
      FF.Audio.sfx('exhale');
      B.cam.shake(6);
      const m = mouth();
      f.smokeShot = { x: m.x, y: m.y, vx: dir * 34, dist: 0, done: false };
      B.smokeT = Math.max(B.smokeT, 90);
    }
    const sh = f.smokeShot;
    if (sh && !sh.done) {
      sh.x += sh.vx;
      sh.dist += Math.abs(sh.vx);
      sh.y += ((o.y - o.def.height * 0.55) - sh.y) * 0.12;
      for (let i = 0; i < 4; i++) B.fx.smoke(sh.x + U.rand(-50, 50), sh.y + U.rand(-50, 50), 1.9, dir * 1.4);
      const reached = Math.sign(o.x - sh.x) !== Math.sign(sh.vx) || Math.abs(o.x - sh.x) < 50;
      if (reached && o.hp > 0) {
        sh.done = true;
        // escapa quem estiver intocável ou no alto do pulo
        if (o.caged > 0) B.fx.text(o.x, o.y - o.def.height - 40, 'JÁ ESTÁ PRESO', '#C9CEF5', 32, 50);
        else if (o.isInvulnerable() || o.y < -190) B.fx.text(o.x, o.y - o.def.height - 40, 'DESVIOU DA FUMAÇA', '#C9CEF5', 32, 50);
        else S.cageStart(f, o);
      } else if (sh.dist > S.SMOKE_RANGE) {
        sh.done = true;
        B.fx.text(sh.x, sh.y - 40, 'SÓ FUMAÇA...', '#C9CEF5', 32, 50);
      }
    }
    if (t >= 40 && (!sh || sh.done)) {
      f.smokeShot = null;
      f.superActive = false;
      f.superInvuln = false;
      f.setState('idle', true);
    }
  };
  S.cageStart = function (f, o) {
    const B = f.battle;
    if (o.sleeping > 0) o.sleeping = 0;
    o.setState('caged', true);
    o.caged = S.CAGE_FRAMES;
    o.smokeDot = 0;
    o.cageLost = 0;
    o.vx = 0;
    o.face = 'hurt';
    o.comboHits = 0;
    B.stats.fumadaActivations++;
    B.cam.shake(10);
    FF.Audio.sfx('block');
    B.message('PRESO NA FUMAÇA!', f.slot);
    for (let i = 0; i < 14; i++) B.fx.smoke(o.x + U.rand(-90, 90), o.y - U.rand(0, o.def.height), 2.2, 0);
  };
  // chamado todo passo lógico (Fighter.tickAlways) para quem está na gaiola ou intoxicado
  S.smokeTick = function (o) {
    const B = o.battle;
    // fora da luta (tempo esgotado, fim de round) a fumaça para de machucar
    if (o.hp <= 0 || o.state === 'win' || o.state === 'lose' || o.state === 'intro' || (B.rounds && !B.rounds.fighting)) {
      o.caged = o.smokeDot = 0;
      if (o.state === 'caged') o.setState('idle', true);
      return;
    }
    const hurt = (d) => {
      const before = o.hp;
      FF.Combat.damage(o, Math.min(d, o.hp));
      B.stats.fumadaLoss += before - o.hp;
      if (o.hp <= 0) {
        o.caged = o.smokeDot = 0;
        if (o.state === 'caged') o.setState('idle', true);
        B.rounds.onKO(o, o.opp);
      }
    };
    if (o.caged > 0) {
      o.caged--;
      if (o.state !== 'caged') o.setState('caged', true);
      o.face = o.frameCount % 40 < 20 ? 'hurt' : 'shock';
      if (o.frameCount % 34 === 0) {
        B.fx.text(o.x + U.rand(-40, 40), o.y - o.def.height - 10, U.choice(['COF COF', 'COF!', 'cof cof cof']), '#E6E9F2', 28, 30);
        FF.Audio.sfx('yawn', 0.4);
      }
      if (o.frameCount % 5 === 0) B.fx.smoke(o.x + U.rand(-80, 80), o.y - U.rand(20, o.def.height), 1.2, 0);
      hurt(S.CAGE_DMG / S.CAGE_FRAMES);
      if (o.hp > 0 && o.caged === 0) {
        o.smokeDot = S.DOT_FRAMES;
        o.face = 'normal';
        o.setState('idle', true);
        B.fx.text(o.x, o.y - o.def.height - 40, 'INTOXICADO', '#C9CEDB', 36, 60);
      }
    } else if (o.smokeDot > 0) {
      o.smokeDot--;
      if (o.frameCount % 12 === 0) B.fx.smoke(o.x + U.rand(-30, 30), o.y - o.def.height * 0.85, 0.7, 0);
      if (o.smokeDot % 60 === 0) B.fx.text(o.x, o.y - o.def.height - 20, '-2', '#C9CEDB', 26, 30);
      hurt(S.DOT_DMG / S.DOT_FRAMES);
    }
  };
  S.endFumada = function (f) {
    f.superActive = false;
  };

  // ---------------- ANDINHO: Cladiio AI ----------------
  S.cladiioUpdate = function (f) {
    const B = f.battle;
    const t = f.superFrame++;
    f.vx = 0;
    if (t === 2) {
      f.prop = 'laptop';             // 1. retira o notebook
      FF.Audio.sfx('laptop');
    }
    if (t === 8) B.darkT = 90;       // 2. tela escurece
    if (t >= 14 && t < 70) {         // 3. digita rapidamente
      if (t % 3 === 0) FF.Audio.sfx('type', 0.8);
      if (t % 2 === 0) B.fx.code(f.x + f.facing * 30, f.y - 230, 1);
    }
    if (t === 22) {                  // 4. "CLADIIO, EXECUTA!"
      f.face = 'shout';
      f.say(f.def.lines.super);
      B.message('CLADIIO, EXECUTA!', f.slot, 'callout');
    }
    if (t === 50) {                  // 5. Cladiio surge atrás dele
      B.stands.push(new Cladiio(f));
      FF.Audio.sfx('cladiio');
      B.fx.code(f.x - f.facing * 90, f.y - 260, 26);
      B.fx.ring(f.x - f.facing * 90, -220, '#9B6BFF', 260, 10);
    }
    if (t === 80) {
      f.superInvuln = false;
      f.face = 'normal';
    }
    const stand = B.standOf(f);
    // 9. Cladiio some e Andinho guarda o notebook
    if (t > 60 && !stand) {
      f.superStow++;
      if (f.superStow >= 14) {
        f.prop = null;
        f.superActive = false;
        f.superInvuln = false;
        f.setState('idle', true);
      }
    }
  };

  class Cladiio {
    constructor(owner) {
      this.owner = owner;
      this.target = owner.opp;
      this.facing = owner.facing;
      this.x = owner.x - owner.facing * 100;
      this.y = owner.y;
      this.alpha = 0;
      this.phase = 'emerge';
      this.t = 0;
      this.strikes = 0;
      this.landed = 0;
      this.wait = 0;
      this.striking = false;
      this.punchExt = 0;
      this.done = false;
      this.kw = ['IF!', 'FOR!', 'AWAIT!', 'PUSH!', 'RETURN;'];
    }
    canHit() {
      const tg = this.target, s = tg.state;
      if (s === 'super' && tg.superInvuln) return false; // não interrompe o especial do rival
      return !['knockdown', 'wakeup', 'thrown', 'caged', 'intro', 'win', 'lose'].includes(s);
    }
    update(B) {
      this.t++;
      const tg = this.target;
      const side = Math.sign(tg.x - this.x) || this.facing;
      switch (this.phase) {
        case 'emerge':
          this.alpha = Math.min(1, this.alpha + 0.05);
          this.y = this.owner.y;
          if (!B.freeze && this.alpha >= 1) {
            this.phase = 'dash';
            this.t = 0;
            FF.Audio.sfx('dash');
          }
          break;
        case 'dash': {
          // 6. avança contra o adversário
          this.facing = side;
          const tx = tg.x - side * 150;
          this.x += U.clamp(tx - this.x, -44, 44);
          this.y += (tg.y - this.y) * 0.3;
          if (this.t % 2 === 0) B.fx.code(this.x, this.y - 200, 1);
          if (Math.abs(tx - this.x) < 8 || this.t > 40) {
            this.phase = 'strike';
            this.t = 0;
          }
          break;
        }
        case 'strike': {
          this.facing = side;
          const tx = tg.x - side * 150;
          this.x += (tx - this.x) * 0.5;
          this.y += (tg.y - this.y) * 0.3;
          if (!this.canHit() && this.wait < 70) {
            this.wait++;
            this.t = 0;
            this.striking = false;
            break;
          }
          // 5 golpes consecutivos (o último com mais preparo)
          const schedule = [4, 14, 24, 34, 50];
          this.striking = true;
          const next = schedule[this.strikes];
          const k = this.t - (next - 6);
          this.punchExt = U.clamp(k / 6, 0, 1);
          if (this.t === next) this.strike(B, this.strikes);
          if (this.strikes >= S.CLADIIO_HITS && this.t > 62) {
            this.phase = 'vanish';
            this.t = 0;
            this.striking = false;
          }
          break;
        }
        case 'vanish':
          this.alpha -= 1 / 18;
          if (this.t % 2 === 0) B.fx.code(this.x, this.y - 200, 2);
          if (this.alpha <= 0) {
            this.alpha = 0;
            this.done = true;
          }
          break;
      }
    }
    strike(B, i) {
      const tg = this.target;
      const last = i === S.CLADIIO_HITS - 1;
      this.strikes++;
      B.stats.cladiioStrikes++;
      const px = tg.x - this.facing * 30;
      const py = tg.y - tg.def.height * 0.6;
      FF.Audio.sfx('cladiioHit');
      B.fx.text(this.x + this.facing * 120, this.y - 380 - i * 8, this.kw[i], '#4DF3E8', 46, 40);
      B.fx.code(px, py, 6);
      B.cam.shake(last ? 22 : 9);
      // Marcelão invulnerável: golpes não causam dano nem interrompem
      if (!this.canHit() || tg.hp <= 0) return;
      if (tg.sleeping > 0 && tg.hp - S.CLADIIO_DMG > 0) {
        FF.Combat.damage(tg, S.CLADIIO_DMG);
        this.landed++;
        B.stats.cladiioDamage += S.CLADIIO_DMG;
        tg.flash = 5;
        B.fx.spark(px, py, this.facing, '#B9A6FF', 10, 1);
        B.onHit(this.owner, tg, S.CLADIIO_DMG);
        return;
      }
      if (tg.sleeping > 0) tg.sleeping = 0;
      // 7. cada golpe causa exatamente 6 de dano (inbloqueável, sem escala)
      FF.Combat.damage(tg, S.CLADIIO_DMG);
      this.landed++;
      B.stats.cladiioDamage += S.CLADIIO_DMG;
      tg.comboHits++;
      tg.comboDmg += S.CLADIIO_DMG;
      tg.face = 'hurt';
      tg.flash = 5;
      tg.gainMeter(3);
      tg.hitstop = last ? 14 : 7;
      B.fx.spark(px, py, this.facing, last ? '#FFC531' : '#B9A6FF', last ? 22 : 10, last ? 1.6 : 1);
      B.fx.flash = last ? 6 : 2;
      B.onHit(this.owner, tg, S.CLADIIO_DMG);
      if (last || tg.hp <= 0) {
        // 8. o último golpe arremessa o adversário para trás
        tg.setState('juggle', true);
        tg.airborne = true;
        tg.y = Math.min(tg.y, -4);
        tg.vy = -17;
        tg.vx = this.facing * 22;
        tg.juggleKD = true;
        tg.juggleInvuln = true;
        tg.juggleCount = FF.JUGGLE_LIMIT;
        B.message('SUPER COMBO', this.owner.slot);
        if (tg.hp <= 0) B.rounds.onKO(tg, this.owner);
      } else {
        tg.setState('hitstun', true);
        tg.hitstun = 22;
        tg.hitHigh = true;
        tg.vx = this.facing * 2;
        if (tg.airborne) {
          tg.vy = -3;
          tg.floatT = 14;
        }
      }
    }
  }
  S.Cladiio = Cladiio;

  // ---------------- MARCELÃO: Chama o Uber ----------------
  // liga pro Vitor; o Vitor chega correndo, o carro encosta, os dois embarcam
  // e passam por cima do rival 4 vezes (ida, ré, ida, ré)
  S.UBER_PASSES = 4;
  S.UBER_DMG = 7;
  S.UBER_SPEED = 38;
  const UBER_TXT = ['PASSOU!', 'DEU RÉ!', 'DE NOVO!', 'CINCO ESTRELAS!'];
  S.uberUpdate = function (f) {
    const B = f.battle;
    const t = f.superFrame++;
    const o = f.opp;
    f.vx = 0;
    if (!f.uber) {
      const dir = Math.sign(o.x - f.x) || f.facing;
      f.uber = { dir, hide: false, vitor: null, car: null, passes: 0, caught: false, missed: false, legs: null, leg: 0, done: false, endT: 0 };
    }
    const u = f.uber;
    const d = u.dir;
    const lo = B.arena ? B.arena.lo : 0, hi = B.arena ? B.arena.hi : FF.STAGE_W;
    if (t === 4) {
      f.face = 'shout';
      f.say(f.def.lines.super); // "VITOR, CHAMA O UBER!"
      B.message('CHAMA O UBER!', f.slot, 'callout');
      FF.Audio.sfx('laptop');
    }
    if (t === 8) B.darkT = 50;
    // Vitor chega correndo por trás
    if (t === 12) {
      u.vitor = { id: 'vitor', def: FF.Chars.vitor, state: 'walkF', stateFrame: 0, frameCount: 0, facing: d, pump: 0, altColor: false, face: 'normal', prop: null, airborne: false, blocking: false, walkPhase: 0, vy: 0, jumpDir: 0, superFrame: 0, superStow: 0, x: f.x - d * 900, y: 0, z: 0, trail: [], flash: 0 };
    }
    const v = u.vitor;
    if (v) {
      v.frameCount++;
      v.stateFrame++;
      if (t <= 36) {
        const nx = f.x - d * (900 - 760 * U.easeOut(U.clamp((t - 12) / 24, 0, 1)));
        v.walkPhase += Math.abs(nx - v.x) * 0.05;
        v.x = nx;
      } else if (v.state === 'walkF') {
        v.state = 'win';
        v.stateFrame = 0;
      }
    }
    if (t === 34) {
      f.prop = 'phone'; // Vitor chegou: Marcelão saca o celular e pede o carro
      B.fx.text(f.x + d * 60, f.y - f.def.height - 30, '*plim*', '#7FE0FF', 28, 30);
    }
    if (t === 38) B.fx.text(f.x - d * 140, f.y - 380, 'BORA!', '#7FE0B0', 40, 40);
    // o carro encosta
    if (t === 42) {
      u.car = { x: f.x - d * 1500, facing: d, roll: 0, speed: 0 };
      FF.Audio.sfx('whooshH');
    }
    const car = u.car;
    if (car && t <= 60) {
      const nx = f.x - d * (1500 - 1440 * U.easeOut(U.clamp((t - 42) / 18, 0, 1)));
      car.roll += (nx - car.x) / 40;
      car.x = nx;
    }
    if (t === 62) {
      // os dois embarcam
      u.hide = true;
      f.prop = null;
      FF.Audio.sfx('land');
      B.fx.dust(f.x - d * 60, f.y, 8, 0);
      // roteiro: atravessa o rival, dá ré, atravessa de novo, ré de novo
      const far = (k) => U.clamp(o.x + k * d * 380, lo - 200, hi + 200);
      u.legs = [far(1), far(-1), far(1), far(-1)];
      u.leg = 0;
    }
    if (u.legs && u.leg < u.legs.length && t >= 66) {
      const target = u.legs[u.leg];
      const step = Math.sign(target - car.x) * Math.min(S.UBER_SPEED, Math.abs(target - car.x));
      const before = car.x - o.x;
      car.x += step;
      car.roll += step / 40;
      const after = car.x - o.x;
      if (Math.sign(before) !== Math.sign(after) && after !== 0) S.uberHit(f, o);
      if (Math.abs(car.x - target) < 0.5) {
        u.leg++;
        FF.Audio.sfx('whoosh');
        if (u.missed) u.leg = u.legs.length; // errou a primeira: vai embora
      }
    }
    // segura o rival achatado no chão enquanto o carro passa
    if (u.caught && o.state === 'thrown') {
      o.vx = 0;
      o.squash = Math.max(0.15, (o.squash || 0) - 0.02);
    }
    if (u.legs && u.leg >= u.legs.length && !u.done) {
      u.done = true;
      u.endT = t;
      // desembarca onde o carro parou (dentro da arena)
      f.x = U.clamp(car.x, lo + 80, hi - 80);
      u.hide = false;
      if (v) {
        v.x = f.x - d * 140;
        v.state = 'walkF';
        v.facing = -d;
      }
      if (u.caught && o.state === 'thrown') S.uberRelease(f, o, true);
      B.fx.dust(f.x, f.y, 10, 0);
    }
    if (u.done) {
      // carro e Vitor vão embora
      if (car) {
        car.x -= d * 30;
        car.roll -= d * 30 / 40;
      }
      if (v) {
        v.x -= d * 14;
        v.walkPhase += 0.7;
      }
      if (t === u.endT + 6) B.fx.text(f.x - d * 160, f.y - 360, 'CINCO ESTRELAS!', '#FFC531', 34, 50);
      if (t >= u.endT + 26) {
        f.uber = null;
        f.face = 'normal';
        f.superActive = false;
        f.superInvuln = false;
        f.setState('idle', true);
      }
    }
  };
  S.uberHit = function (f, o) {
    const B = f.battle;
    const u = f.uber;
    if (o.hp <= 0) return;
    if (!u.caught) {
      // primeira passada decide: escapa quem está intocável ou no alto do pulo
      if (o.isInvulnerable() || o.y < -170) {
        u.missed = true;
        B.fx.text(o.x, o.y - o.def.height - 40, 'ERROU A ROTA', '#C9CEF5', 34, 50);
        return;
      }
      u.caught = true;
      if (o.sleeping > 0) o.sleeping = 0;
      o.setState('thrown', true);
      o.thrownRot = 0;
      o.airborne = false;
      o.y = 0;
      o.vy = 0;
    }
    u.passes++;
    const last = u.passes >= S.UBER_PASSES;
    FF.Combat.damage(o, Math.min(S.UBER_DMG, o.hp));
    B.stats.uberHits = (B.stats.uberHits || 0) + 1;
    o.comboHits++;
    o.comboDmg += S.UBER_DMG;
    o.face = 'hurt';
    o.flash = 6;
    o.squash = 0.62;
    o.gainMeter(3);
    FF.Audio.sfx('punchH');
    FF.Audio.sfx('kickH');
    B.cam.shake(last ? 20 : 12);
    B.fx.impact(o.x, o.y - 70, Math.sign(u.car.x - o.x) || 1, 'heavy', 'kick');
    B.fx.dust(o.x, o.y, 12, 0);
    B.fx.text(o.x + ((u.passes % 2) * 2 - 1) * 90, o.y - o.def.height - 40 - u.passes * 24, UBER_TXT[u.passes - 1] || 'PASSOU!', '#FFC531', 40, 34);
    B.onHit(f, o, S.UBER_DMG);
    if (o.hp <= 0) {
      S.uberRelease(f, o, false);
      B.rounds.onKO(o, f);
      u.leg = u.legs.length; // acabou a corrida
    }
  };
  // solta o rival: no fim ele é arremessado de leve e cai
  // saída única do especial quando ele é interrompido (golpe, fim de round, Fechamento):
  // solta o rival pego pelo Uber e limpa tudo o que o especial deixou na tela
  S.abortSuper = function (f) {
    const o = f.opp;
    if (f.uber && f.uber.caught && o && o.state === 'thrown') {
      o.squash = 0;
      o.setState('knockdown', true);
    }
    if (f.uber && f.uber.hide) f.x = U.clamp(f.x, f.battle.arena ? f.battle.arena.lo : 0, f.battle.arena ? f.battle.arena.hi : FF.STAGE_W);
    if (f.uber || f.prop === 'phone') f.prop = null;
    f.uber = null;
    f.smokeShot = null;
    f.superActive = false;
    f.superInvuln = false;
    if (o && o.state !== 'thrown') o.squash = 0;
  };
  S.uberRelease = function (f, o, launch) {
    const B = f.battle;
    o.squash = 0;
    if (o.hp <= 0 || !launch) return;
    o.setState('juggle', true);
    o.airborne = true;
    o.y = -4;
    o.vy = -13;
    o.vx = f.uber.dir * 6;
    o.juggleKD = true;
    o.juggleInvuln = true;
    o.juggleCount = FF.JUGGLE_LIMIT;
    B.message('SUPER COMBO', f.slot);
  };

  // ---------------- agarrões ----------------
  S.beginThrow = function (a, d, hug) {
    const B = a.battle;
    const back = !hug && a.input.dir(a.facing) === 4;
    a.setState('throw', true);
    a.throwData = { victim: d, hug, back };
    a.vx = 0;
    d.setState('thrown', true);
    d.thrower = a;
    d.vx = d.vy = 0;
    d.airborne = false;
    d.y = 0;
    d.face = 'hurt';
    FF.Audio.sfx('throw', 0.6);
    B.stats.throws++;
    if (hug) B.fx.text(a.x, a.y - a.def.height - 50, 'ABRAÇO DE URSO!', '#E8323C', 44, 60);
  };

  S.throwUpdate = function (a) {
    const B = a.battle;
    const T = a.throwData;
    if (!T) return a.setState('idle', true);
    const d = T.victim;
    const t = a.stateFrame;
    const mult = a.strMul() * d.def.defMul;
    // escape de agarrão comum (U+J nos primeiros quadros)
    if (!T.hug && t < 7 && d.chord('lp', 'lk')) {
      a.throwData = null;
      FF.Combat.tech(a, d);
      return;
    }
    if (T.hug) {
      d.x = a.x + a.facing * (a.def.width * 0.45 + d.def.width * 0.2);
      d.y = -20;
      d.thrownRot = Math.sin(t * 0.6) * 6;
      if (t === 14 || t === 30 || t === 46) {
        const dmg = 5 * mult;
        FF.Combat.damage(d, dmg);
        d.comboHits++;
        d.comboDmg += dmg;
        d.gainMeter(3);
        a.hitstop = d.hitstop = 6;
        B.cam.shake(10);
        B.fx.spark(d.x, d.y - d.def.height * 0.55, -a.facing, '#FFC531', 10, 1);
        FF.Audio.sfx('punchH');
        B.onHit(a, d, dmg);
        if (d.hp <= 0) {
          release(a, d, 1, true);
          B.rounds.onKO(d, a);
          return;
        }
      }
      if (t >= 58) release(a, d, 1, false);
    } else {
      if (t < 13) {
        d.x = a.x + a.facing * (a.def.width * 0.55 + d.def.width * 0.3);
        d.y = -10 - t * 2;
        d.thrownRot = -t * 3;
      } else if (t === 13) {
        const dmg = 10 * mult;
        FF.Combat.damage(d, dmg);
        d.comboHits = 1;
        d.comboDmg = dmg;
        d.gainMeter(3);
        B.cam.shake(14);
        B.fx.flash = 3;
        FF.Audio.sfx('throw');
        B.fx.spark(d.x, d.y - 120, a.facing, '#FFFFFF', 12, 1.2);
        B.onHit(a, d, dmg);
        if (T.back) {
          d.x = a.x - a.facing * 90;
        }
        release(a, d, T.back ? -1 : 1, d.hp <= 0);
        if (d.hp <= 0) B.rounds.onKO(d, a);
      }
      if (t >= 26) {
        a.throwData = null;
        a.setState('idle', true);
      }
    }
  };
  function release(a, d, dirSign, ko) {
    d.thrownRot = 0;
    d.setState('juggle', true);
    d.airborne = true;
    d.y = Math.min(d.y, -6);
    d.vy = ko ? -15 : -12;
    d.vx = a.facing * dirSign * (ko ? 13 : 10);
    d.juggleKD = true;
    d.juggleInvuln = true;
    d.juggleCount = FF.JUGGLE_LIMIT;
    if (a.throwData && a.throwData.hug) {
      a.throwData = null;
      a.setState('idle', true);
    }
  }

  // ---------------- projéteis ----------------
  class Projectile {
    constructor(owner, s) {
      this.owner = owner;
      this.type = s.type;
      this.facing = owner.facing;
      this.x = owner.x + owner.facing * s.x;
      this.z = owner.z || 0;
      this.y = s.y;
      this.w = s.w;
      this.h = s.h;
      this.vx = s.speed * owner.facing;
      this.life = 160;
      this.t = 0;
      this.dead = false;
      this.hit = { dmg: s.dmg, level: s.level, height: s.height || 'mid', hitstun: 19, blockstun: 14, push: 10, hitstop: 8, stun: 7, sfx: s.type === 'wave' ? 'punchH' : 'punchM' };
    }
    box() {
      return { x: this.x - this.w / 2, y: this.y, w: this.w, h: this.h };
    }
    update(B) {
      this.t++;
      this.x += this.vx;
      const lo = B.arena ? B.arena.lo : 0, hi = B.arena ? B.arena.hi : FF.STAGE_W;
      if (--this.life <= 0 || this.x < lo - 300 || this.x > hi + 300) this.dead = true;
      if (this.type === 'code' && this.t % 2 === 0) B.fx.code(this.x - this.facing * 40, this.y + 30, 1);
      if (this.type === 'wave' && this.t % 2 === 0) B.fx.dust(this.x, 0, 1, this.facing);
      if (this.type === 'tire' && this.t % 3 === 0) B.fx.dust(this.x, 0, 1, -this.facing);
      if (this.type === 'smoke' && this.t % 2 === 0) B.fx.smoke(this.x - this.facing * 50, this.y + this.h / 2 + U.rand(-30, 30), 1, -this.facing);
    }
    draw(ctx, time) {
      ctx.save();
      ctx.translate(this.x, this.y + this.h / 2);
      ctx.scale(this.facing, 1);
      if (this.type === 'cookie') {
        // Oreo girando: some de lado e volta, com o recheio aparecendo na borda
        const sp = Math.abs(Math.cos(this.t * 0.35));
        ctx.save();
        ctx.scale(Math.max(0.22, sp), 1);
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.fillStyle = '#231816';
        ctx.fill();
        ctx.strokeStyle = '#0E0908';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = '#3B2B27';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 25, Math.sin(a) * 25, 2.5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
        if (sp < 0.6) {
          ctx.fillStyle = '#F3EFE6';
          ctx.fillRect(-3, -28, 6, 56);
        }
      } else if (this.type === 'tball') {
        ctx.globalAlpha = 0.3;
        for (let i = 1; i <= 3; i++) S.drawTBall(ctx, -i * 26, Math.sin(this.t * 0.4 - i) * 3, 22 - i * 3, this.t * 0.5);
        ctx.globalAlpha = 1;
        S.drawTBall(ctx, 0, 0, 26, this.t * 0.5);
        ctx.scale(this.facing, 1);
        FF.text(ctx, 'ping 12ms', 0, -44, { size: 16, font: FF.FONT_UI, weight: '700', color: '#E3F27A', lw: 4 });
      } else if (this.type === 'hu') {
        ctx.rotate(Math.sin(time * 0.3) * 0.25);
        ctx.fillStyle = '#F3F6FF';
        ctx.strokeStyle = '#1A1033';
        ctx.lineWidth = 4;
        ctx.fillRect(-46, -34, 92, 68);
        ctx.strokeRect(-46, -34, 92, 68);
        ctx.fillStyle = '#3E7BD6';
        ctx.fillRect(-46, -34, 92, 18);
        ctx.scale(this.facing, 1);
        FF.text(ctx, 'HU-' + (1000 + ((this.t * 7) % 900)), 0, -25, { size: 13, color: '#FFFFFF', lw: 0 });
        ctx.fillStyle = '#8A8F9C';
        for (let i = 0; i < 3; i++) ctx.fillRect(-36, -6 + i * 12, 72 - i * 16, 5);
      } else if (this.type === 'tire') {
        ctx.save();
        ctx.rotate(time * 0.3);
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#1A1033';
        ctx.lineWidth = 16;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0.3, Math.PI * 1.85);
        ctx.stroke();
        ctx.strokeStyle = '#9EC1FF';
        ctx.lineWidth = 9;
        ctx.stroke();
        // ponta da seta do laço
        const a = Math.PI * 1.85;
        const tx = Math.cos(a) * 34, ty = Math.sin(a) * 34;
        ctx.fillStyle = '#9EC1FF';
        ctx.strokeStyle = '#1A1033';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tx + 16, ty + 4);
        ctx.lineTo(tx - 4, ty - 14);
        ctx.lineTo(tx - 8, ty + 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        FF.text(ctx, '∞', 0, 2, { size: 30, color: '#E9F1FF', lw: 5 });
        FF.text(ctx, 'while(true)', 0, -56, { size: 16, font: FF.FONT_UI, weight: '700', color: '#9EC1FF', lw: 4 });
      } else if (this.type === 'bug') {
        const wob = Math.sin(time * 0.8) * 4;
        ctx.strokeStyle = '#1A1033';
        ctx.lineWidth = 4;
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(i * 14, 0);
          ctx.lineTo(i * 18 - 6, -30 + wob * i);
          ctx.moveTo(i * 14, 0);
          ctx.lineTo(i * 18 - 6, 30 - wob * i);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.ellipse(0, 0, 40, 26, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#E8323C';
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(40, 0, 14, 0, Math.PI * 2);
        ctx.fillStyle = '#1A1033';
        ctx.fill();
        ctx.fillStyle = '#1A1033';
        [[-14, -10], [8, -12], [-4, 10], [16, 8]].forEach((q) => {
          ctx.beginPath();
          ctx.arc(q[0], q[1], 5, 0, Math.PI * 2);
          ctx.fill();
        });
        FF.text(ctx, 'BUG', 0, -48, { size: 20, color: '#C4F59E', lw: 5 });
      } else if (this.type === 'smoke') {
        for (let i = 0; i < 7; i++) {
          const a = time * 0.05 + i;
          ctx.globalAlpha = 0.75;
          ctx.fillStyle = i % 2 ? '#E6E9F2' : '#C9CEDB';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 34 - i * 4, Math.sin(a * 1.3) * 22, 30 + (i % 3) * 8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (this.type === 'code') {
        const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 70);
        g.addColorStop(0, 'rgba(233,255,253,0.95)');
        g.addColorStop(0.4, 'rgba(77,243,232,0.6)');
        g.addColorStop(1, 'rgba(77,243,232,0)');
        ctx.fillStyle = g;
        ctx.fillRect(-80, -60, 160, 120);
        FF.text(ctx, '</>', 0, 2, { size: 46, color: '#E9FFFD', stroke: '#0F6E6A', lw: 7 });
        ctx.strokeStyle = 'rgba(77,243,232,0.7)';
        ctx.lineWidth = 3;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(-50 - i * 16, -18 + i * 12);
          ctx.lineTo(-90 - i * 22 - (time % 6) * 3, -18 + i * 12);
          ctx.stroke();
        }
      } else {
        const h = this.h;
        const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
        g.addColorStop(0, 'rgba(255,197,49,0)');
        g.addColorStop(0.5, 'rgba(255,197,49,0.85)');
        g.addColorStop(1, 'rgba(232,50,60,0.95)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-70, h / 2);
        ctx.quadraticCurveTo(-20, -h / 2 - 10 + Math.sin(time * 0.6) * 8, 50, h / 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#FFF3C4';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  S.Projectile = Projectile;

  S.spawnProjectile = function (f, s) {
    const B = f.battle;
    B.projectiles.push(new Projectile(f, s));
    FF.Audio.sfx(s.type === 'wave' ? 'wave' : s.type === 'tball' ? 'pock' : s.type === 'cookie' ? 'crunch' : 'projectile');
    if (s.type === 'wave') {
      B.cam.shake(10);
      B.fx.dust(f.x + f.facing * 80, 0, 10);
    }
  };

  return S;
})();
