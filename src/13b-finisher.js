// ============================================================
// FECHAMENTO — finalizador em cadeia depois do último round.
// O perdedor fica tonto; o vencedor encadeia golpes dentro de uma
// janela de tempo que encurta a cada acerto. Cada golpe ganha um
// nome de escritório e soma na nota. O botão do especial
// definitivo encerra com o fechamento próprio do personagem.
// Tudo cômico: ninguém se machuca de verdade, só perde o emprego.
// ============================================================
FF.Finisher = (function () {
  const U = FF.U;
  const W = FF.W;

  const POOL = {
    light: ['Ping na DM', 'Cutucada de Status', 'Bom Dia Passivo-Agressivo', 'Emoji de Joinha', 'Lembrete no Slack', 'Tapinha de Code Review'],
    medium: ['Merge Conflict', 'Reunião que Era E-mail', 'Revisão de Escopo', 'Ticket Reaberto', 'Pull Request Recusado', 'Retro Sincera'],
    heavy: ['Rollback Brutal', 'Deploy Sem Teste', 'Refatoração Total', 'Hotfix na Sexta', 'Migração de Banco', 'Push no Main'],
    special: ['Especial de Sprint', 'Planejamento de Capacidade', 'Débito Técnico Cobrado', 'Escalonamento ao Diretor', 'Bug Crítico em Produção'],
    air: ['Deploy na Nuvem', 'Escalada Vertical', 'Bug Voador', 'Upload Forçado'],
    throw: ['Realocação de Time', 'Mudança de Mesa', 'Transferência de Squad'],
    proj: ['E-mail com Cópia pro Chefe', 'Print no Grupo', 'Convite de Reunião às 18h'],
  };

  // fechamentos de cada personagem (o tema vem do especial definitivo dele)
  const SIG = {
    andinho: { name: 'Ctrl+Alt+Del', line: 'Cladiio, formata ele!', end: 'vanish', stamp: '404 · RIVAL NÃO ENCONTRADO', color: '#4DF3E8', fx: 'code' },
    marcelao: { name: 'Supino Orbital', line: 'Vai pro espaço!', end: 'orbit', stamp: 'FOI PRO ESPAÇO', color: '#FFC531', fx: 'dust' },
    jailson: { name: 'Teste de Carga', line: 'Reprovado em homologação!', end: 'stamp', stamp: 'REPROVADO', color: '#E8323C', fx: 'stars' },
    thiago: { name: 'Fumaça Total', line: 'Isso aqui virou legado.', end: 'smoke', stamp: 'DEPRECIADO', color: '#C9CEDB', fx: 'smoke' },
    marcus: { name: 'Rolo Compressor', line: 'Rolamento em produção!', end: 'flatten', stamp: 'ACHATADO NO DEPLOY', color: '#FF8A3C', fx: 'dust' },
    tom: { name: 'Desligamento Imediato', line: 'Pode passar no RH.', end: 'fired', stamp: 'DESLIGADO', color: '#7FD8FF', fx: 'code' },
    ed: { name: 'Chamado Encerrado', line: 'Fechei o chamado. E a bolacha.', end: 'stamp', stamp: 'CHAMADO ENCERRADO', color: '#14D9FF', fx: 'code' },
    lucas: { name: 'Permissão Revogada', line: 'Teu acesso expirou.', end: 'stamp', stamp: 'ACESSO REVOGADO', color: '#FF6A6F', fx: 'code' },
    rodolfo: { name: 'Saque Final', line: 'Ponto, set e demissão!', end: 'smash', stamp: 'PONTO, SET E DEMISSÃO', color: '#D8F04A', fx: 'stars' },
  };

  const RANKS = [
    [0, 'SEM FECHAMENTO', '#8C93C9'],
    [1, 'ENTREGA PARCIAL', '#C9CEF5'],
    [3, 'SPRINT FECHADA', '#7CFF8A'],
    [6, 'RELEASE PERFEITA', '#4DF3E8'],
    [10, 'DEPLOY LENDÁRIO', '#FFC531'],
  ];
  function rankOf(n) {
    let r = RANKS[0];
    for (const k of RANKS) if (n >= k[0]) r = k;
    return { name: r[1], color: r[2] };
  }

  class Finisher {
    constructor(B, w) {
      this.B = B;
      this.wi = w;
      this.w = B.f[w];
      this.l = B.f[1 - w];
      this.t = 0;
      this.chain = 0;
      this.window = 180;
      this.left = 240; // primeira janela é mais longa
      this.names = [];
      this.last = null;
      this.phase = 'play';
      this.sig = false;
      this.st = 0;
      this.sigDef = SIG[this.w.id] || SIG.andinho;
      this.done = false;
    }
    start() {
      const B = this.B, w = this.w, l = this.l;
      B.projectiles.length = 0;
      B.stands.length = 0;
      B.freeze = null;
      for (const f of B.f) {
        if (FF.Specials.abortSuper) FF.Specials.abortSuper(f);
        f.caged = 0;
        f.smokeDot = 0;
        if (f.state === 'caged' || f.state === 'thrown') f.setState('idle', true);
        f.sleeping = 0;
        f.rolling = false;
        f.whip = null;
        f.tb = null;
        f.superActive = false;
        f.meter = 0;
        f.z = 0;
        f.vz = 0;
      }
      l.hp = 0.001;
      l.airborne = false;
      l.y = 0;
      l.vx = l.vy = 0;
      l.invulnT = 0;
      l.juggleInvuln = false;
      l.setState('dizzy', true);
      l.dizzyT = 1e9;
      // deixa o perdedor ao alcance
      const dir = Math.sign(l.x - w.x) || w.facing;
      const lo = B.arena ? B.arena.lo : 70, hi = B.arena ? B.arena.hi : FF.STAGE_W - 70;
      w.x = U.clamp(w.x, lo + 260, hi - 260);
      l.x = w.x + dir * 160;
      w.facing = dir;
      l.facing = -dir;
      w.setState('idle', true);
      B.message('FECHA A SPRINT!', -1, 'big', 100);
      FF.Audio.speak('Fecha a sprint!', { pitch: 0.55, rate: 0.95 });
      FF.Audio.sfx('stinger');
      B.cam.zoomTo(1.12, (w.x + l.x) / 2);
    }
    // segura o perdedor tonto até o fim
    hold() {
      const l = this.l;
      if (['idle', 'walkF', 'walkB', 'crouch', 'land', 'blockstun', 'wakeup'].includes(l.state)) {
        l.setState('dizzy', true);
        l.dizzyT = 1e9;
      }
      if (l.state === 'dizzy') l.dizzyT = 1e9;
      l.hp = Math.min(l.hp, 0.001);
      // o perdedor cambaleia de volta para perto (o empurrão dos golpes não o tira do alcance)
      const w = this.w;
      if (!l.airborne && l.state !== 'thrown') {
        const dir = Math.sign(l.x - w.x) || 1;
        const want = w.x + dir * 150;
        if (Math.abs(l.x - want) > 20) l.x += (want - l.x) * 0.12;
        l.z += (w.z - l.z) * 0.2;
      }
    }
    update() {
      this.t++;
      const B = this.B, w = this.w;
      if (this.phase === 'play') {
        this.hold();
        // botão do especial definitivo: fechamento do personagem
        if (this.t > 20 && (w.consume(['sup']) || (w.input.raw.sup && !w.input.prev.sup))) {
          this.signature();
          return true;
        }
        if (--this.left <= 0) this.close();
        return false;
      }
      if (this.phase === 'sig') {
        this.st++;
        this.animateSig();
        if (this.st >= 200) this.close();
        return true; // durante o fechamento o resto da luta fica parado
      }
      if (this.phase === 'rank') {
        this.st++;
        if (this.st >= 150) this.finish();
        return true;
      }
      return true;
    }
    onHit(att) {
      if (this.phase !== 'play' || att !== this.w) return;
      const key = att.state === 'attack' ? att.hitIds : 'p' + this.t;
      if (key === this.last) return;
      this.last = key;
      this.chain++;
      const m = att.move;
      let pool = POOL.medium;
      if (!m) pool = POOL.proj;
      else if (m.kind === 'throw' || m.kind === 'cmdgrab') pool = POOL.throw;
      else if (att.airborne) pool = POOL.air;
      else if (m.kind === 'special') pool = POOL.special;
      else pool = POOL[m.level] || POOL.medium;
      const name = U.choice(pool);
      this.names.unshift({ name, t: 0 });
      if (this.names.length > 5) this.names.pop();
      this.window = Math.max(70, 180 - this.chain * 11);
      this.left = this.window;
      const l = this.l;
      this.B.fx.text(l.x, l.y - l.def.height - 60 - (this.chain % 3) * 34, name.toUpperCase(), '#FFC531', 34, 70);
      this.B.hype = 1;
    }
    signature() {
      this.phase = 'sig';
      this.sig = true;
      this.st = 0;
      const B = this.B, w = this.w;
      w.setState('idle', true);
      w.say(this.sigDef.line);
      B.message(this.sigDef.name.toUpperCase(), this.wi, 'callout', 120);
      FF.Audio.sfx('superStart');
      B.darkT = 200;
      B.cam.zoomTo(1.2, (w.x + this.l.x) / 2);
    }
    animateSig() {
      const B = this.B, w = this.w, l = this.l, s = this.st, d = this.sigDef;
      const hx = l.x, hy = l.y - l.def.height * 0.55;
      const burst = (n) => {
        if (d.fx === 'code') B.fx.code(hx + U.rand(-80, 80), hy + U.rand(-120, 120), n);
        else if (d.fx === 'smoke') B.fx.smoke(hx + U.rand(-90, 90), hy + U.rand(-120, 80), 1.6, 0);
        else if (d.fx === 'stars') B.fx.stars(hx, l.y - l.def.height - 20, s * 3);
        else B.fx.dust(l.x, l.y, 6);
      };
      if (s < 60 && s % 3 === 0) burst(2);
      if (s === 1) FF.Audio.sfx(w.id === 'andinho' ? 'laptop' : 'whooshH');
      switch (d.end) {
        case 'vanish':
          if (s > 40) l.vanish = U.clamp((s - 40) / 50, 0, 1);
          if (s > 40 && s < 90 && s % 2 === 0) B.fx.code(hx + U.rand(-90, 90), hy + U.rand(-150, 150), 3);
          if (s === 45) FF.Audio.sfx('cladiioHit');
          break;
        case 'orbit':
          if (s === 30) {
            B.cam.shake(24);
            FF.Audio.sfx('punchH');
          }
          if (s > 30) {
            l.y = -Math.pow(s - 30, 1.6) * 6;
            l.z = (s - 30) * 26;
            l.thrownRot = (l.thrownRot || 0) + 18;
            if (l.state !== 'thrown') l.setState('thrown', true);
          }
          break;
        case 'stamp':
          if (s % 4 === 0 && s < 110) B.fx.text(hx + U.rand(-160, 160), hy - 200 + U.rand(-40, 40), U.choice(['BUG', 'FAIL', 'ERRO 500', 'TIMEOUT', 'NULL']), '#E8323C', 30, 40);
          if (s % 10 === 0 && s < 110) {
            l.flash = 4;
            FF.Audio.sfx('punchL', 0.7);
          }
          if (s === 110) l.setState('lose', true);
          break;
        case 'smoke':
          if (s < 90 && s % 2 === 0) B.fx.smoke(hx + U.rand(-120, 120), hy + U.rand(-150, 100), 2.2, 0);
          if (s > 50) l.vanish = U.clamp((s - 50) / 40, 0, 1);
          B.smokeT = Math.max(B.smokeT, 60);
          break;
        case 'flatten':
          if (s === 10) {
            w.rolling = true;
            w.rollPhase = 'roll';
          }
          if (s >= 10 && s < 70) {
            const tx = l.x + w.facing * 260;
            w.x += (tx - w.x) * 0.08;
            if (Math.abs(w.x - l.x) < 90 && !l.squash) {
              l.squash = 0.01;
              B.cam.shake(22);
              FF.Audio.sfx('punchH');
            }
          }
          if (l.squash) l.squash = Math.min(0.82, l.squash + 0.08);
          if (s === 80) w.rolling = false;
          break;
        case 'fired':
          this.cardY = s < 40 ? -600 + s * 20 : 200;
          if (s === 40) {
            B.cam.shake(16);
            FF.Audio.sfx('land', 1);
          }
          if (s > 60) l.vanish = U.clamp((s - 60) / 40, 0, 1);
          break;
        case 'smash':
          if (s === 20) {
            FF.Audio.sfx('pock');
            B.cam.shake(20);
          }
          if (s > 20) {
            l.y = -Math.sin(U.clamp((s - 20) / 80, 0, 1) * Math.PI) * 420;
            l.z = (s - 20) * 38;
            l.x += w.facing * 6;
            l.thrownRot = (l.thrownRot || 0) + 22;
            if (l.state !== 'thrown') l.setState('thrown', true);
          }
          break;
      }
    }
    close() {
      if (this.phase === 'rank') return;
      this.phase = 'rank';
      this.st = 0;
      const r = rankOf(this.chain + (this.sig ? 2 : 0));
      this.rank = r;
      if (!this.chain && !this.sig) this.rank = rankOf(0);
      this.coins = this.chain * 8 + (this.sig ? 40 : 0);
      const B = this.B;
      B.message(this.rank.name, -1, 'big', 140);
      FF.Audio.sfx(this.chain || this.sig ? 'ready' : 'back');
      // progresso: só o jogador humano ganha moedas
      const human = B.mode === 'vs' || this.wi === 0;
      if (human && FF.Save && (this.chain || this.sig)) {
        const st = FF.Save.data.stats;
        st.finishers++;
        st.bestChain = Math.max(st.bestChain, this.chain);
        FF.Save.addCoins(this.coins);
      }
      if (!human) this.coins = 0;
      B.finishResult = { chain: this.chain, sig: this.sig, rank: this.rank.name, coins: this.coins, name: this.sig ? this.sigDef.name : null };
    }
    finish() {
      if (this.done) return;
      this.done = true;
      const B = this.B;
      B.finisher = null;
      B.darkT = 0;
      B.cam.zoomTo(1, null);
      B.rounds.finalizeMatch(this.wi);
    }
    // ---------- interface por cima da luta ----------
    render(ctx) {
      const B = this.B;
      if (this.phase === 'play') {
        const k = U.clamp(this.left / this.window, 0, 1);
        const x = W / 2 - 360, y = 170;
        ctx.save();
        ctx.fillStyle = 'rgba(10,8,30,0.75)';
        ctx.fillRect(x - 6, y - 6, 732, 40);
        ctx.fillStyle = k > 0.35 ? '#FFC531' : '#E8323C';
        ctx.fillRect(x, y, 720 * k, 28);
        ctx.restore();
        FF.text(ctx, `CADEIA ${this.chain}`, W / 2, y + 74, { size: 44, color: '#F3F6FF', lw: 8 });
        const kb = FF.Settings.data.bindings[B.mode === 'vs' && this.wi === 1 ? 'p2' : 'p1'];
        const key = FF.Input.keyLabel((kb.sup || [])[0]);
        const human = B.mode === 'vs' || this.wi === 0;
        if (human && Math.floor(this.t / 20) % 2 === 0)
          FF.text(ctx, `Encadeie golpes · ${key} (ou LT) = ${this.sigDef.name.toUpperCase()}`, W / 2, y + 126, { size: 24, font: FF.FONT_UI, weight: '700', color: '#C9CEF5', lw: 5 });
        this.names.forEach((n, i) => {
          n.t++;
          FF.text(ctx, n.name, W / 2, y + 170 + i * 34, { size: 24 - i * 2, font: FF.FONT_UI, weight: '700', color: i ? '#8C93C9' : '#FFC531', lw: 5, alpha: 1 - i * 0.15 });
        });
      }
      if (this.phase === 'sig' && this.sigDef.end === 'fired') {
        // a HU gigante caindo em cima do rival
        const p = B.worldToScreen(this.l.x, 0);
        const y = p.y - 520 + (this.cardY || 0) * B.cam.zoom * 0.5;
        ctx.save();
        ctx.translate(p.x, y);
        ctx.rotate(-0.06);
        ctx.fillStyle = '#F3F6FF';
        ctx.strokeStyle = '#1A1033';
        ctx.lineWidth = 8;
        ctx.fillRect(-220, -150, 440, 300);
        ctx.strokeRect(-220, -150, 440, 300);
        ctx.fillStyle = '#E8323C';
        ctx.fillRect(-220, -150, 440, 56);
        FF.text(ctx, 'HU-0001', -200, -122, { size: 26, align: 'left', color: '#F3F6FF', lw: 0 });
        FF.text(ctx, 'Desligar colaborador', 0, -40, { size: 30, font: FF.FONT_UI, weight: '700', color: '#1A1033', lw: 0 });
        FF.text(ctx, 'Prioridade: AGORA', 0, 10, { size: 26, font: FF.FONT_UI, weight: '700', color: '#E8323C', lw: 0 });
        ctx.restore();
      }
      if ((this.phase === 'sig' && this.st > 120) || (this.phase === 'rank' && this.sig)) {
        // carimbo final
        const a = this.phase === 'rank' ? 1 : U.clamp((this.st - 120) / 10, 0, 1);
        const sc = 1 + (1 - a) * 1.2;
        ctx.save();
        const ry = this.phase === 'rank' ? 230 : 420;
        const rs = this.phase === 'rank' ? 0.7 : 1;
        ctx.translate(W / 2, ry);
        ctx.rotate(-0.12);
        ctx.scale(sc * rs, sc * rs);
        ctx.globalAlpha = a;
        ctx.strokeStyle = this.sigDef.color;
        ctx.lineWidth = 10;
        const tw = Math.max(520, this.sigDef.stamp.length * 34);
        ctx.strokeRect(-tw / 2, -70, tw, 140);
        FF.text(ctx, this.sigDef.stamp, 0, 2, { size: 58, color: this.sigDef.color, lw: 10 });
        ctx.restore();
      }
      if (this.phase === 'rank' && this.st > 30 && this.rank) {
        FF.text(ctx, `Cadeia de ${this.chain} golpe${this.chain === 1 ? '' : 's'}${this.sig ? ' + fechamento' : ''}`, W / 2, 610, { size: 34, font: FF.FONT_UI, weight: '700', color: '#F3F6FF', lw: 7 });
        if (this.coins) FF.text(ctx, `+${this.coins} Commits`, W / 2, 670, { size: 40, color: '#FFC531', lw: 8 });
      }
    }
  }

  return { Finisher, SIG, rankOf };
})();
