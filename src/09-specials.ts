// ============================================================
// HABILIDADES ESPECIAIS — Cladiio AI, Chama o Uber, Gaiola de Fumaça, Chamado no GLPI, agarrões
// e projéteis. O Cladiio é uma entidade interna do jogo.
// ============================================================
FF.Specials = (function () {
  const U = FF.U;
  const S = {} as Especiais;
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
    const freeze = { cladiio: 80, uber: 100, tester: 60, fumada: 74, rolamento: 40, chicote: 34, tamboreu: 34, glpi: 56, adm: 600 }[sup] || 70;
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
    else if (sup === 'adm') S.admUpdate(f);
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

  // ---------------- CIGARRÃO: Gaiola de Fumaça ----------------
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
    // boca pela pose (lógica): a f.emberPos vem do desenho e muda com o motor/quadro desenhado
    const mouth = () => {
      const J = FF.Anim.joints(f);
      if (!J) return { x: f.x + f.facing * 40, y: f.y - f.def.height + 30 };
      const r = f.def.dims.head;
      return { x: f.x + (J.head.x + r * 1.4) * f.facing, y: f.y + J.head.y - J.ground + r * 0.6 };
    };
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

  // campos em src/tipos/jogo.d.ts; a interface só existe para o TypeScript
  interface Cladiio extends CladiioDados {}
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
  // ---------------- ED: Chamado no GLPI ----------------
  // come a bolacha, o robô GLPI cai do céu, pega o Ed pelos pés e usa ele de
  // espada: 4 golpes de cima para baixo no rival
  S.GLPI_HITS = 4;
  S.GLPI_DMG = 7;
  const GLPI_TXT = ['CHAMADO ABERTO!', 'ESCALONADO!', 'PRIORIDADE ALTA!', 'CHAMADO FECHADO!'];
  const GLPI_SWING = 26; // quadros por golpe
  const botPose = (fa1: number, lean?: number) => ({ lean: lean || 0, head: 0, fa1, fa2: 0, ba1: 12, ba2: 16, fl1: 10, fl2: -4, bl1: -10, bl2: -4, rot: 0 });
  const EP = { lean: 0, head: 0, fa1: 160, fa2: 18, ba1: 170, ba2: 24, fl1: 3, fl2: 0, bl1: -3, bl2: 0, rot: 0 };
  let edHead = null; // cabeça do Ed pendurado, medida a partir dos pés (x para frente, y para cima)
  function glpiHeadLocal() {
    if (!edHead) {
      const J = FF.Anim.solve(FF.Chars.ed.dims, EP);
      edHead = { x: J.head.x, y: J.low - J.head.y };
    }
    return edHead;
  }
  // mão da frente do robô no mundo (pés do Ed ficam presos nela)
  function botHand(bot: ComPose) {
    const J = FF.Anim.solve(FF.Chars.glpi.dims, bot.poseOverride);
    const dx = J.fh.x - J.fe.x, dy = J.fh.y - J.fe.y, L = Math.hypot(dx, dy) || 1;
    const hx = J.fh.x + (dx / L) * 34, hy = J.fh.y + (dy / L) * 34; // palma, um pouco além do pulso
    return { x: bot.x + hx * bot.facing, y: bot.y + hy - J.low };
  }
  // cabeça do Ed no mundo, com o corpo girado de ang em volta dos pés
  function edHeadWorld(f: Fighter, ang: number) {
    const h = glpiHeadLocal();
    const c = Math.cos(ang), sn = Math.sin(ang);
    return { x: f.x + f.facing * (h.x * c - h.y * sn), y: f.y - (h.x * sn + h.y * c) };
  }
  S.glpiUpdate = function (f) {
    const B = f.battle;
    const t = f.superFrame++;
    const o = f.opp;
    f.vx = 0;
    if (!f.glpi) {
      const dir = Math.sign(o.x - f.x) || f.facing;
      f.glpi = { dir, bot: null, held: false, drop: false, hits: 0, caught: false, missed: false, swing: -1, swingT: 0, ang: 0, from: null, done: false, endT: 0, slamAng: 0, reach: 0 };
    }
    const g = f.glpi;
    const d = g.dir;
    const lo = B.arena ? B.arena.lo : 0, hi = B.arena ? B.arena.hi : FF.STAGE_W;
    // o Ed caiu (fumaça, sangramento) no meio do especial: larga tudo e vai ao chão
    if (f.hp <= 0) {
      S.abortSuper(f, true);
      f.setState('knockdown', true);
      return;
    }
    // round acabou (tempo esgotado ou K.O.): o robô solta o Ed e vai embora, sem bater mais
    if (B.rounds && !B.rounds.fighting && !g.done) {
      S.glpiDrop(f, t);
      if (!f.glpi) return;
    }
    // 1) come a bolacha
    if (t === 2) {
      f.prop = 'oreo';
      f.bites = 0;
      B.message('HORA DO BISCOITO!', f.slot, 'callout');
    }
    if (t === 12 || t === 24) {
      f.bites++;
      FF.Audio.sfx('crunch');
      B.fx.text(f.x + d * 70, f.y - f.def.height - 20 - (t === 24 ? 26 : 0), '*crec*', '#F4EFE6', 26, 26);
      B.fx.dust(f.x + d * 40, f.y - 300, 3, d);
    }
    if (t === 32) {
      f.prop = null;
      f.face = 'shout';
      f.say(f.def.lines.super); // "GLPI, ABRE CHAMADO!"
      B.darkT = 60;
      FF.Audio.sfx('laptop');
    }
    // 2) o robô cai do céu atrás do Ed
    if (t === 34) {
      const bx = f.x - d * 150;
      g.bot = { id: 'glpi', def: FF.Chars.glpi, state: 'idle', stateFrame: 0, frameCount: 0, facing: d, pump: 0, altColor: false, face: 'normal', prop: null, airborne: false, blocking: false, walkPhase: 0, vy: 0, jumpDir: 0, superFrame: 0, superStow: 0, x: bx, y: -1100, z: 0, trail: [], flash: 0, poseOverride: botPose(20) };
    }
    const bot = g.bot;
    const LIFT = -70; // a bota do modelo fica abaixo do tornozelo do esqueleto
    if (bot) {
      bot.frameCount++;
      bot.stateFrame++;
    }
    if (bot && t > 34 && t <= 50) {
      bot.y = LIFT - 1100 * (1 - U.easeIn((t - 34) / 16));
      if (t === 50) {
        B.cam.shake(16);
        FF.Audio.sfx('land', 1);
        B.fx.dust(bot.x, 0, 16, 0);
        B.fx.text(bot.x, -660, 'GLPI ONLINE', '#14D9FF', 40, 46);
        FF.Audio.sfx('glpi');
      }
    }
    // 3) pega o Ed pelos pés e levanta de cabeça para baixo
    if (bot && !g.done && t >= 54 && t < 66) {
      if (t === 54) {
        g.from = { x: f.x, y: f.y };
        f.face = 'shock';
        FF.Audio.sfx('whoosh');
      }
      const k = U.easeOut((t - 54) / 11);
      bot.poseOverride = botPose(20 + 90 * k);
      const h = botHand(bot);
      g.held = true;
      g.ang = Math.PI * k;
      f.x = g.from.x + (h.x - g.from.x) * k;
      f.y = g.from.y + (h.y - g.from.y) * k;
    }
    // 4) anda até o rival, com o Ed balançando
    if (bot && g.held && !g.done && t >= 66) {
      if (!g.reach) {
        // onde a cabeça do Ed bate quando o braço desce: ~110 px acima do chão
        const probe = { x: 0, y: LIFT, facing: 1, poseOverride: botPose(72, 10) };
        const h = botHand(probe);
        const hd = glpiHeadLocal();
        g.slamAng = -Math.acos(U.clamp((h.y + 110) / hd.y, -1, 1));
        const head = { x: h.x + (hd.x * Math.cos(g.slamAng) - hd.y * Math.sin(g.slamAng)) };
        g.reach = head.x;
      }
      if (g.swing < 0) {
        const target = o.x - d * g.reach;
        const step = U.clamp(target - bot.x, -15, 15);
        bot.x += step;
        bot.poseOverride = botPose(110 + Math.sin(t * 0.35) * 6);
        g.ang = Math.PI + Math.sin(t * 0.35) * 0.25;
        if (Math.abs(target - bot.x) < 4 || t > 110) {
          g.swing = 0;
          g.swingT = 0;
        }
      } else {
        // golpe: ergue por trás (cabeça para trás) e desce na frente
        const st = g.swingT++;
        const upA = Math.PI * 0.42, upF = 158;
        if (st < 12) {
          const k = U.easeOut(st / 12);
          const a0 = g.swing === 0 ? Math.PI : g.slamAng;
          const f0 = g.swing === 0 ? 110 : 72;
          g.ang = a0 + (upA - a0) * k;
          bot.poseOverride = botPose(f0 + (upF - f0) * k, -6 * k);
        } else if (st < 17) {
          const k = U.easeIn((st - 12) / 5);
          g.ang = upA + (g.slamAng - upA) * k;
          bot.poseOverride = botPose(upF + (72 - upF) * k, -6 + 16 * k);
        } else {
          g.ang = g.slamAng;
          bot.poseOverride = botPose(72, 10);
        }
        if (st === 12) FF.Audio.sfx('whooshH');
        if (st === 17) S.glpiHit(f, o);
        if (st >= GLPI_SWING - 1) {
          g.swing++;
          g.swingT = 0;
          if (g.swing >= S.GLPI_HITS || g.missed || o.hp <= 0) S.glpiDrop(f, t);
        }
      }
      if (g.held) {
        const h = botHand(bot);
        f.x = h.x;
        f.y = h.y;
      }
    }
    if (g.held) {
      f.spinZ = g.ang;
      f.facing = d;
    }
    // 5) solta o Ed e o robô sobe de volta
    if (g.done) {
      if (bot) {
        bot.poseOverride = botPose(170);
        if (t >= g.endT + 14) {
          bot.y -= Math.min(60, (t - g.endT - 13) * 4);
          if (t % 2 === 0) B.fx.smoke(bot.x, bot.y + 10, 1, 0);
        }
      }
      if (t === g.endT + 22) B.fx.text(bot ? bot.x : f.x, -620, 'CHAMADO RESOLVIDO!', '#14D9FF', 36, 54);
      if (t >= g.endT + 44 && !f.airborne) {
        f.glpi = null;
        f.spinZ = 0;
        f.face = 'normal';
        f.superActive = false;
        f.superInvuln = false;
        f.setState('idle', true);
      }
    }
    // o rival pego fica preso no chão entre os golpes
    if (g.caught && o.state === 'thrown') {
      o.vx = 0;
      o.squash = Math.max(0, (o.squash || 0) - 0.04);
    }
    if (t > 600 && f.glpi) S.glpiDrop(f, t); // trava de segurança
  };
  S.glpiHit = function (f, o) {
    const B = f.battle;
    const g = f.glpi;
    if (o.hp <= 0 || f.hp <= 0 || (B.rounds && !B.rounds.fighting)) return;
    const head = edHeadWorld(f, g.ang);
    if (!g.caught) {
      // o primeiro golpe decide: escapa quem está longe, intocável ou no alto do pulo
      if (o.isInvulnerable() || o.y < -170 || Math.abs(head.x - o.x) > 170) {
        g.missed = true;
        B.cam.shake(10);
        B.fx.dust(head.x, 0, 10, 0);
        B.fx.text(head.x, -420, 'CHAMADO SEM SOLUÇÃO', '#C9CEF5', 32, 50);
        return;
      }
      g.caught = true;
      if (o.sleeping > 0) o.sleeping = 0;
      o.setState('thrown', true);
      o.thrownRot = 0;
      o.airborne = false;
      o.y = 0;
      o.vy = 0;
    }
    g.hits++;
    const last = g.hits >= S.GLPI_HITS;
    FF.Combat.damage(o, Math.min(S.GLPI_DMG, o.hp));
    B.stats.glpiHits = (B.stats.glpiHits || 0) + 1;
    o.comboHits++;
    o.comboDmg += S.GLPI_DMG;
    o.face = 'hurt';
    o.flash = 6;
    o.squash = 0.45;
    o.gainMeter(3);
    FF.Audio.sfx('punchH');
    FF.Audio.sfx('kickH');
    B.cam.shake(last ? 22 : 13);
    B.fx.impact(o.x, o.y - 160, g.dir, 'heavy', 'punch');
    B.fx.dust(o.x, o.y, 12, 0);
    B.fx.text(o.x + ((g.hits % 2) * 2 - 1) * 90, o.y - o.def.height - 40 - g.hits * 24, GLPI_TXT[g.hits - 1] || 'CHAMADO!', '#14D9FF', 38, 34);
    B.onHit(f, o, S.GLPI_DMG);
    if (o.hp <= 0) {
      o.squash = 0;
      B.rounds.onKO(o, f);
    } else if (last) S.glpiRelease(f, o, true);
  };
  // solta o rival no último golpe: sai voando de leve e cai
  S.glpiRelease = function (f, o, launch) {
    const B = f.battle;
    o.squash = 0;
    if (o.hp <= 0 || !launch || o.state !== 'thrown') return;
    o.setState('juggle', true);
    o.airborne = true;
    o.y = -4;
    o.vy = -14;
    o.vx = f.glpi.dir * 7;
    o.juggleKD = true;
    o.juggleInvuln = true;
    o.juggleCount = FF.JUGGLE_LIMIT;
    B.message('SUPER COMBO', f.slot);
  };
  // o robô larga o Ed, que cai de pé
  S.glpiDrop = function (f, t) {
    const g = f.glpi;
    if (!g || g.done) return;
    const B = f.battle;
    f.prop = null;
    // o robô nem chegou (ainda comendo): só encerra o especial
    if (!g.bot) {
      S.abortSuper(f);
      return;
    }
    g.done = true;
    g.endT = t;
    g.held = false;
    g.drop = true;
    f.spinZ = 0;
    f.x = U.clamp(f.x, B.arena ? B.arena.lo : 0, B.arena ? B.arena.hi : FF.STAGE_W);
    if (f.y < 0) {
      f.airborne = true;
      f.vy = 0;
    }
    const o = f.opp;
    if (g.caught && o && o.state === 'thrown') {
      o.squash = 0;
      if (o.hp > 0) o.setState('knockdown', true);
    }
  };

  // solta o rival: no fim ele é arremessado de leve e cai
  // saída única do especial quando ele é interrompido (golpe, fim de round, Fechamento):
  // solta o rival pego pelo Uber e limpa tudo o que o especial deixou na tela
  // ---------------- LUCAS (ADM): Acesso de ADM ----------------
  // cena de anime (só 2D, cobre a tela; a arena nem é desenhada enquanto isso), o rival
  // ouve umas verdades, deita no chão chorando e perde a luta inteira. Não tem como escapar.
  // tempo da cena: a fala é digitada devagar, fica na tela ~2 s depois de pronta e só corta para o
  // choro quando a voz termina (no máximo 7 s a mais, se o navegador não avisar o fim da fala)
  S.ADM_TYPE = 0.42; // letras por quadro (~25 por segundo)
  S.ADM_HOLD = 120; // quadros parados com a frase inteira na tela
  S.ADM_CRY = 170; // quadros do close do rival chorando
  const ADM_ROAST = {
    andinho: 'Pede pro Cladiio te ensinar a lutar, porque programar você já não sabe!',
    marcelao: 'Muito músculo e nenhum try/catch. Vai treinar lógica, monstro!',
    jailson: 'Você testa tudo, menos a própria coragem!',
    cigarrao: 'Um cigarro programando PHP? Nem o alarme de incêndio aguenta esse legado!',
    marcus: 'Teu código compila, carrega... e sai rolando pro lixo!',
    tom: 'Abre uma HU pra aprender a lutar, porque prazo você não cumpre!',
    rodolfo: 'Vai jogar tamboréu, porque deploy você só derruba!',
    ed: 'Larga o biscoito e vai fechar teus chamados atrasados!',
    lucas: 'Eu sou o ADM original. Você é só um fork sem permissão!',
  };
  // frase trocada quando o rival está com skin 3D ou traje temático
  const ADM_ROAST_SKIN = {
    'andinho-marujo': 'Ô mexilhão, volta pro barco! Teu código naufragou antes do deploy!',
    'marcelao-heroi': 'Homem sereia aposentado? Volta pro aquário que aqui é produção!',
    noel: 'Papai Noel? O único presente que você entrega é bug em produção!',
    verdao: 'Camisa verde não ganha luta, Thiagão. E Mundial também não!',
    pijama: 'Veio de pijama? Então volta pra cama que esse bug é meu!',
  };
  S.admLine = function (o) {
    const c = o.colors || {};
    const tem = (k: unknown) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(ADM_ROAST_SKIN, k); // o traje pode vir do outro PC
    return (tem(c.outfit) && ADM_ROAST_SKIN[c.outfit]) || (tem(c.model3d) && ADM_ROAST_SKIN[c.model3d]) || ADM_ROAST[o.id] || FF.RNG.choice(ADM_GENERIC); // lógica: o tamanho da frase dita a duração da cena
  };
  const ADM_GENERIC = ['Teu código é tão ruim que o linter pediu demissão!', 'Commit direto na main e ainda culpa o estagiário?!', 'Seu PR tem 3 mil linhas e zero teste. Vergonha!'];
  S.admUpdate = function (f) {
    const B = f.battle;
    const t = f.superFrame++;
    const o = f.opp;
    f.vx = 0;
    if (!f.adm) {
      f.adm = { done: false };
      f.face = 'smug';
      B.message('ACESSO DE ADM!', f.slot, 'callout');
      FF.Audio.sfx('whooshH');
    }
    if (t === 14) {
      const line = S.admLine(o);
      const c = (B.cine = { t: 0, f, o, line, lines: null, spoken: false, cryAt: 0 } as CineAdm);
      c.typed = 24 + Math.ceil(line.length / S.ADM_TYPE);
      FF.Audio.sfx('superStart');
      // voz um pouco mais lenta para dar para entender; a cena espera ela terminar
      // online (B.lockstep) a cena não espera a voz: o fim dela muda de PC para PC e dessincronizaria
      const u = FF.Audio.speak(line, { pitch: f.def.voice.pitch, rate: 0.92, onend: () => (c.spoken = true) });
      if (!u || B.lockstep) c.spoken = true;
    }
    if (B.cine && B.cine.f === f) {
      const c = B.cine;
      c.t++;
      if (!c.cryAt) {
        if ((c.t >= c.typed + S.ADM_HOLD && c.spoken) || c.t >= c.typed + 420) {
          c.cryAt = c.t;
          FF.Audio.sfx('ko', 0.5);
          FF.Audio.speak('Buááá! Não é justo!', { pitch: (o.def.voice.pitch || 1) * 1.15, rate: 0.95 });
        }
      } else if (c.t >= c.cryAt + S.ADM_CRY) S.admFinish(f);
    }
    if (t > 1500) S.admFinish(f); // trava de segurança
  };
  // fim da cena: volta para a arena com o rival deitado chorando e a luta decidida
  S.admFinish = function (f) {
    const B = f.battle;
    const o = f.opp;
    B.cine = null;
    B.freeze = null;
    B.cam.zoomTo(1, null);
    B.projectiles.length = 0;
    if (o.state === 'super') S.abortSuper(o);
    o.sleeping = 0;
    o.caged = 0;
    o.airborne = false;
    o.y = 0;
    o.vy = 0;
    o.vx = 0;
    o.squash = 0;
    o.hp = 0;
    o.face = 'hurt';
    o.setState('knockdown', true);
    o.cryT = 300;
    f.adm = null;
    f.superActive = false;
    f.superInvuln = false;
    f.face = 'smug';
    f.setState('idle', true);
    B.message('ACESSO NEGADO', -1, 'big', 90);
    B.stats.admKOs = (B.stats.admKOs || 0) + 1;
    if (!B.training && B.rounds && B.rounds.phase === 'fight') {
      // perde a luta inteira: o round decide a partida e não tem Fechamento
      B.finisherDone = true;
      B.rounds.wins[f.slot] = Math.max(B.rounds.wins[f.slot], B.rounds.need() - 1);
    }
    if (B.rounds) B.rounds.onKO(o, f);
  };
  // lágrimas do rival deitado
  S.cryTick = function (B, f) {
    f.cryT--;
    if (f.state !== 'knockdown' && f.state !== 'lose') {
      f.cryT = 0;
      return;
    }
    f.face = 'hurt';
    if (B.time % 4 === 0) {
      const hx = f.x - f.facing * 118, hy = f.y - 52;
      for (const d of [-1, 1]) B.fx.add({ t: 'streak', x: hx + d * 8, y: hy, vx: d * U.rand(2, 5), vy: U.rand(-7, -3), life: 18, max: 18, color: '#7FD3FF', w: 4, g: 0.45 });
    }
    if (f.cryT % 70 === 0) B.fx.text(f.x - f.facing * 110, f.y - 150, 'BUÁÁÁ!', '#7FD3FF', 40, 50);
  };

  // linhas de velocidade em imagem pronta (duas variações alternadas = tremido de anime)
  let admLines = null;
  function admSpeedLines() {
    if (admLines || typeof document === 'undefined') return admLines;
    const W = FF.W, H = FF.H;
    admLines = [0, 1].map((k) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');
      const cx = W * 0.5, cy = H * 0.5;
      let seed = 7 + k * 101;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      g.fillStyle = '#FFFFFF';
      for (let i = 0; i < 150; i++) {
        const a = rnd() * Math.PI * 2;
        const w = 0.004 + rnd() * 0.012;
        const r0 = 260 + rnd() * 260;
        g.globalAlpha = 0.35 + rnd() * 0.5;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        g.lineTo(cx + Math.cos(a - w) * 1600, cy + Math.sin(a - w) * 1600);
        g.lineTo(cx + Math.cos(a + w) * 1600, cy + Math.sin(a + w) * 1600);
        g.closePath();
        g.fill();
      }
      return c;
    });
    return admLines;
  }
  // a cena cobre a tela inteira (a batalha pode pular o desenho da arena)
  S.cineCovers = (B) => !!(B.cine && B.cine.t >= 10);
  S.drawCine = function (ctx, B) {
    const c = B.cine;
    if (!c) return;
    const W = FF.W, H = FF.H, t = c.t;
    const T = (str, x, y, o) => FF.text(ctx, str, x, y, o);
    ctx.save();
    // entrada: duas lâminas diagonais fecham a tela
    const k = Math.min(1, t / 10);
    const crying = c.cryAt > 0 && t >= c.cryAt;
    const tc = crying ? t - c.cryAt : 0;
    ctx.fillStyle = crying ? '#16285A' : '#B3121B';
    ctx.beginPath();
    ctx.moveTo(-200, 0);
    ctx.lineTo(-200 + (W + 600) * k, 0);
    ctx.lineTo(-600 + (W + 600) * k, H);
    ctx.lineTo(-200, H);
    ctx.closePath();
    ctx.fill();
    if (k >= 1) {
      // fundo com degradê forte e linhas de velocidade tremendo
      const bg = ctx.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, W * 0.7);
      bg.addColorStop(0, crying ? '#3C6FD8' : '#FF5A3C');
      bg.addColorStop(1, crying ? '#0B1230' : '#5A060C');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      const sl = admSpeedLines();
      if (sl) {
        ctx.globalAlpha = crying ? 0.25 : 0.4;
        ctx.drawImage(sl[(t >> 1) & 1], 0, 0);
        ctx.globalAlpha = 1;
      }
      const shake = !crying ? Math.sin(t * 1.7) * 4 : Math.sin(t * 2.3) * 7;
      if (!crying) {
        // close no Lucas entrando pela esquerda
        const ix = Math.min(1, (t - 10) / 14);
        const px = -300 + U.easeOutBack(Math.max(0, ix), 1.4) * 820;
        FF.Anim.drawPortrait(ctx, c.f.id, px + shake, H / 2 + 40, 5.2, 1, 'smug', c.f.colors);
        T('[ ROOT ]  ACESSO DE ADM CONCEDIDO', W - 80, 200, { size: 34, font: FF.FONT_T, weight: '900', align: 'right', color: '#FFC531', lw: 8 });
        // fala sendo digitada: quebra medida em pixels uma vez só (as palavras não pulam de linha
        // enquanto aparecem) e fica toda à direita do close, sem passar por cima do rosto
        const size = 62, maxW = 860;
        if (!c.lines) {
          ctx.save();
          ctx.font = `${size}px ${FF.FONT_D}`;
          c.lines = [];
          let cur = '';
          for (const w of c.line.split(' ')) {
            const test = cur ? cur + ' ' + w : w;
            if (cur && ctx.measureText(test).width > maxW) {
              c.lines.push(cur);
              cur = w;
            } else cur = test;
          }
          if (cur) c.lines.push(cur);
          ctx.restore();
        }
        let left = Math.max(0, Math.floor((t - 24) * S.ADM_TYPE));
        const y0 = H / 2 - ((c.lines.length - 1) * 84) / 2 + 10;
        c.lines.forEach((ln, i) => {
          const part = ln.slice(0, Math.max(0, left));
          left -= ln.length + 1;
          if (part) T(part, W - 970, y0 + i * 84, { size, font: FF.FONT_D, align: 'left', color: '#FFFFFF', lw: 11 });
        });
      } else {
        // close no rival chorando
        const ix = Math.min(1, tc / 12);
        const px = W + 300 - U.easeOutBack(ix, 1.4) * 820;
        FF.Anim.drawPortrait(ctx, c.o.id, px + shake, H / 2 + 40, 5.2, -1, 'hurt', c.o.colors);
        // rios de lágrimas saindo dos olhos
        ctx.strokeStyle = '#9FE3FF';
        ctx.lineCap = 'round';
        for (const ex of [-120, -16]) {
          for (let j = 0; j < 3; j++) {
            const ph = (t * 0.25 + j * 1.3) % 4;
            ctx.globalAlpha = 0.85 - j * 0.2;
            ctx.lineWidth = 20 - j * 5;
            ctx.beginPath();
            ctx.moveTo(px + ex + shake, H / 2 - 20);
            ctx.quadraticCurveTo(px + ex - 40 - ph * 20, H / 2 + 120, px + ex - 30 - ph * 40, H + 40);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
        T('BUÁÁÁÁ!', 520 + Math.sin(t * 0.9) * 10, H / 2 - 80, { size: 150, font: FF.FONT_D, color: '#9FE3FF', lw: 14 });
        T(`${c.o.def.name} FOI CHORAR NO CANTINHO`, 520, H / 2 + 80, { size: 44, font: FF.FONT_T, weight: '900', color: '#FFFFFF', lw: 9 });
      }
      // tarjas de cinema
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, 110);
      ctx.fillRect(0, H - 110, W, 110);
      // escurece no fim (sem clarão branco: a luta volta do escuro)
      if (crying && tc > S.ADM_CRY - 12) {
        ctx.fillStyle = `rgba(4,3,14,${(tc - (S.ADM_CRY - 12)) / 12})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
    ctx.restore();
  };

  // fromSetState: chamado de dentro do setState (que já troca o estado)
  S.abortSuper = function (f, fromSetState) {
    const o = f.opp;
    if (f.uber && f.uber.caught && o && o.state === 'thrown') {
      o.squash = 0;
      o.setState('knockdown', true);
    }
    if (f.uber && f.uber.hide) f.x = U.clamp(f.x, f.battle.arena ? f.battle.arena.lo : 0, f.battle.arena ? f.battle.arena.hi : FF.STAGE_W);
    if (f.glpi) {
      // robô larga o Ed e o rival preso; o Ed volta para o chão, de pé
      if (f.glpi.caught && o && o.state === 'thrown') {
        o.squash = 0;
        o.setState('knockdown', true);
      }
      f.x = U.clamp(f.x, f.battle.arena ? f.battle.arena.lo : 0, f.battle.arena ? f.battle.arena.hi : FF.STAGE_W);
      f.y = 0;
      f.vy = 0;
      f.airborne = false;
      f.spinZ = 0;
    }
    // larga qualquer objeto do super (notebook, raquete, celular, bolacha): apanhar no meio do
    // super não pode deixar o objeto na mão até o fim do round
    f.prop = null;
    if (f.adm && f.battle.cine && f.battle.cine.f === f) {
      f.battle.cine = null;
      if (f.battle.freeze && f.battle.freeze.owner === f) f.battle.freeze = null;
    }
    f.adm = null;
    f.uber = null;
    f.glpi = null;
    f.smokeShot = null;
    f.superActive = false;
    f.superInvuln = false;
    if (o && o.state !== 'thrown') o.squash = 0;
    // sem isso o especial recomeçaria do zero no próximo quadro (ainda em 'super')
    if (!fromSetState && f.state === 'super') f.setState('idle', true);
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
  function release(a: Fighter, d: Fighter, dirSign: number, ko?: boolean) {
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
  // campos em src/tipos/jogo.d.ts; a interface só existe para o TypeScript
  interface Projectile extends ProjetilDados {}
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
        ctx.globalAlpha = 0.3;
        for (let i = 1; i <= 3; i++) FF.Anim.drawCookie(ctx, -i * 24, 0, 30 - i * 4, -this.t * 0.4 + i);
        ctx.globalAlpha = 1;
        FF.Anim.drawCookie(ctx, 0, 0, 32, -this.t * 0.4);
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
    FF.Audio.sfx(s.type === 'wave' ? 'wave' : s.type === 'tball' ? 'pock' : 'projectile');
    if (s.type === 'wave') {
      B.cam.shake(10);
      B.fx.dust(f.x + f.facing * 80, 0, 10);
    }
  };

  return S;
})();
