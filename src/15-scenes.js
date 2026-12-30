// ============================================================
// CENAS — título/menu, seleção de personagens, controles,
// configurações, luta (com pausa) e resultado
// ============================================================
FF.Scenes = (function () {
  const U = FF.U;
  const W = FF.W, H = FF.H;
  const T = FF.text;
  const S = {};
  let current = null;
  let fade = 0;

  S.go = function (scene) {
    current = scene;
    fade = 18;
    if (scene.enter) scene.enter();
  };
  S.current = () => current;
  S.update = function (ev) {
    if (current) current.update(ev);
  };
  S.render = function (ctx) {
    if (current) current.render(ctx);
    if (fade > 0) {
      ctx.fillStyle = `rgba(10,8,30,${fade / 18})`;
      ctx.fillRect(0, 0, W, H);
      fade--;
    }
  };

  // boneco de vitrine (usa o mesmo desenhista dos lutadores)
  // lutadores na seleção: os 8 de sempre + o secreto, depois do código (só nesta sessão)
  function roster() {
    const L = FF.Chars.list;
    return FF.secretLucas ? L.concat(FF.Chars.secret || []) : L;
  }
  const gridCols = () => (roster().length > 8 ? 5 : 4);
  function mock(id, state, facing, alt) {
    return { id, state: state || 'idle', stateFrame: 0, frameCount: 0, facing: facing || 1, pump: 0, altColor: !!alt, face: 'normal', prop: null, airborne: false, blocking: false, walkPhase: 0, vy: 0, jumpDir: 0, superFrame: 0, superStow: 0, def: FF.Chars[id] };
  }
  // vários bonecos num só envio à placa de vídeo (uma cópia por quadro em vez de uma por boneco)
  // hold (opcional): guarda o resultado numa imagem e só redesenha a cada `every` quadros
  function mockBatch(ctx, fn, hold, every) {
    const gl = FF.GL && FF.GL.ok && !FF.force2D;
    if (!hold || !gl || typeof document === 'undefined' || !ctx.getTransform) {
      if (gl) FF.GL.begin();
      try {
        fn(ctx);
      } finally {
        if (gl) FF.GL.flush(ctx);
      }
      return;
    }
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    if (!hold.cv) hold.cv = document.createElement('canvas');
    const cv = hold.cv;
    const fresh = cv.width !== cw || cv.height !== ch;
    if (fresh) {
      cv.width = cw;
      cv.height = ch;
    }
    hold.n = (hold.n || 0) + 1;
    if (fresh || hold.n % (every || 2) === 1) {
      const c2 = cv.getContext('2d');
      c2.setTransform(1, 0, 0, 1, 0, 0);
      c2.clearRect(0, 0, cw, ch);
      c2.setTransform(ctx.getTransform());
      FF.GL.begin();
      try {
        fn(c2);
      } finally {
        FF.GL.flush(c2);
      }
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cv, 0, 0);
    ctx.restore();
  }
  function drawMock(ctx, m, x, y, scale, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale * m.facing, scale);
    if (alpha != null) ctx.globalAlpha *= alpha; // multiplica: preserva a pulsação de quem chamou
    FF.Anim.drawBody(ctx, m, FF.Anim.pose(m), null);
    ctx.restore();
  }

  function backdrop(ctx, t, dim) {
    FF.Theme.backdrop(ctx, t, dim == null ? 0.55 : Math.min(0.8, dim));
  }

  // ---------- logotipo (tema Forja: medalhão de engrenagem + letreiro de metal) ----------
  function logo(ctx, cx, cy, t, scale) {
    FF.Theme.logo(ctx, cx, cy, t, scale);
  }

  // ---------- lista de botões verticais ----------  // ---------- lista de botões verticais ----------
  // lista de botões: o realce desliza até o item focado (~200 ms, ease-out)
  // e os itens entram escalonados só na primeira vez que a lista aparece
  function menuList(ctx, items, sel, x, y, w, h, gap, rects) {
    rects.length = 0;
    rects._t = (rects._t || 0) + 1;
    const key = items.map((it) => it.label).join('|');
    if (rects._n !== items.length || (rects._key !== key && rects._key && rects._key.split('|')[0] !== key.split('|')[0])) {
      rects._n = items.length;
      rects._key = key;
      rects._f = items.map((_, i) => (i === sel ? 1 : 0));
      rects._t = 1;
    }
    const enter = (i) => (FF.reduced ? 1 : U.easeOut(U.clamp((rects._t - i * 3) / 16, 0, 1)));
    items.forEach((it, i) => {
      const yy = y + i * (h + gap);
      const k = enter(i);
      // acendimento: sobe rápido e apaga devagar (como brasa)
      const want = i === sel ? 1 : 0;
      rects._f[i] = FF.reduced ? want : FF.approach(rects._f[i] || 0, want, want ? 0.35 : 0.15);
      ctx.save();
      ctx.globalAlpha *= k;
      ctx.translate(0, (1 - k) * 24);
      const push = rects._f[i] * 10;
      FF.Theme.plate(ctx, x - push, yy, w + push * 2, h, { focus: rects._f[i], t: rects._t, label: it.label, size: it.size ? Math.round(it.size * 0.95) : Math.round(h * 0.4), color: it.color });
      ctx.restore();
      rects.push({ x, y: yy, w, h, i });
    });
    // marcadores laterais da placa escolhida
    const sy = y + sel * (h + gap) + h / 2;
    ctx.save();
    ctx.globalAlpha *= enter(sel);
    const bob = FF.reduced ? 0 : Math.sin(rects._t * 0.12) * 4;
    for (const side of [-1, 1]) {
      const ax = side < 0 ? x - 30 - bob : x + w + 30 + bob;
      ctx.beginPath();
      ctx.moveTo(ax, sy);
      ctx.lineTo(ax - side * 20, sy - 13);
      ctx.lineTo(ax - side * 20, sy + 13);
      ctx.closePath();
      const g = ctx.createLinearGradient(ax - 20, 0, ax + 20, 0);
      g.addColorStop(0, FF.Theme.C.flame);
      g.addColorStop(1, FF.Theme.C.ember);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#0A0708';
      ctx.stroke();
    }
    ctx.restore();
  }

  function mouseSel(rects) {
    const m = FF.Input.mouse;
    if (!m.moved && !m.click) return -1;
    for (const r of rects) if (FF.UI.inside(m.x, m.y, r.x, r.y, r.w, r.h)) return r.i;
    return -1;
  }

  // =========================================================
  // TÍTULO + MENU PRINCIPAL
  // =========================================================
  S.Title = function () {
    this.t = 0;
    this.started = false;
    this.sel = 0;
    this.sub = null;
    this.rects = [];
    this.mA = mock('andinho', 'idle', 1);
    this.mM = mock('marcelao', 'idle', -1);
    this.mJ = mock('jailson', 'idle', 1);
    this.mT = mock('cigarrao', 'idle', -1);
  };
  S.Title.prototype.enter = function () {
    if (this.started) FF.Audio.playMusic('menu');
  };
  S.Title.prototype.items = function () {
    if (this.sub === 'play')
      return [
        { label: 'Torre', act: 'tower' },
        { label: 'História', act: 'story' },
        { label: 'Luta rápida (CPU)', act: 'cpu' },
        { label: 'Dois jogadores', act: 'vs' },
        { label: 'Online (2 PCs)', act: 'online' },
        { label: 'Treinamento', act: 'training' },
        { label: 'Voltar', act: 'back' },
      ];
    if (this.sub === 'extras')
      return [
        { label: 'Cofre', act: 'vault' },
        { label: 'Visual', act: 'wardrobe' },
        { label: 'Controles', act: 'controls' },
        { label: 'Voltar', act: 'back' },
      ];
    const d = FF.Settings.data.difficulty;
    return [
      { label: 'Jogar', act: 'play' },
      { label: 'Cofre e extras', act: 'extras' },
      { label: 'Configurações', act: 'settings' },
      { label: `${FF.Save.data.coins} Commits`, act: 'vault', size: 26, color: '#FFC531' },
      { label: `◀  ${{ easy: 'Fácil', normal: 'Normal', hard: 'Difícil' }[d]}  ▶`, act: 'diff', size: 28, color: '#4DF3E8' },
    ];
  };
  S.Title.prototype.update = function (ev) {
    this.t++;
    this.mA.frameCount++;
    this.mM.frameCount++;
    this.mJ.frameCount++;
    this.mT.frameCount++;
    const click = FF.Input.consumeClick();
    if (!this.started) {
      if (ev.some((e) => e.type === 'key' || e.src === 'pad') || click) {
        this.started = true;
        FF.Audio.init();
        FF.Audio.playMusic('menu');
        FF.Audio.sfx('ok');
        this.t = Math.max(this.t, 80);
      }
      return;
    }
    const items = this.items();
    const ms = mouseSel(this.rects);
    if (ms >= 0 && FF.Input.mouse.moved) {
      if (ms !== this.sel) FF.Audio.sfx('ui');
      this.sel = ms;
      FF.Input.mouse.moved = false;
    }
    let act = null;
    for (const e of ev) {
      if (e.type === 'up') { this.sel = (this.sel + items.length - 1) % items.length; FF.Audio.sfx('ui'); }
      if (e.type === 'down') { this.sel = (this.sel + 1) % items.length; FF.Audio.sfx('ui'); }
      if ((e.type === 'left' || e.type === 'right') && items[this.sel].act === 'diff') this.cycleDiff(e.type === 'left' ? -1 : 1);
      if (e.type === 'ok') act = items[this.sel].act;
      if (e.type === 'back' && this.sub) act = 'back';
    }
    if (click && ms >= 0) {
      this.sel = ms;
      act = items[ms].act;
    }
    if (!act) return;
    FF.Audio.sfx(act === 'back' ? 'back' : 'ok');
    switch (act) {
      case 'play': this.sub = 'play'; this.sel = 0; break;
      case 'extras': this.sub = 'extras'; this.sel = 0; break;
      case 'tower': S.go(new S.Select('tower')); break;
      case 'story': S.go(new S.Story()); break;
      case 'vault': S.go(new S.Vault()); break;
      case 'wardrobe': S.go(new S.Wardrobe()); break;
      case 'back': this.sub = null; this.sel = 0; break;
      case 'diff': this.cycleDiff(1); break;
      case 'cpu': S.go(new S.Select('cpu')); break;
      case 'vs': S.go(new S.Select('vs')); break;
      case 'online': S.go(new S.Online()); break;
      case 'training': S.go(new S.Select('training')); break;
      case 'controls': S.go(new S.Controls()); break;
      case 'settings': S.go(new S.Settings()); break;
    }
  };
  S.Title.prototype.cycleDiff = function (d) {
    const order = ['easy', 'normal', 'hard'];
    const s = FF.Settings.data;
    s.difficulty = order[(order.indexOf(s.difficulty) + d + 3) % 3];
    FF.Settings.save();
    FF.Audio.sfx('ui');
  };
  S.Title.prototype.render = function (ctx) {
    const t = this.t;
    const Th = FF.Theme;
    Th.backdrop(ctx, t, this.started ? 0.5 : 0.4, { arena: 'fabrica', angle: 2.2 });
    if (!this.started) {
      // tela de abertura: emblema grande e convite pulsando
      Th.logo(ctx, W / 2, 380, t, 1.25);
      if (t > 60) {
        const a = FF.reduced ? 1 : 0.55 + 0.45 * Math.sin(t * 0.07);
        ctx.save();
        ctx.globalAlpha = a;
        Th.metalText(ctx, 'PRESSIONE QUALQUER TECLA', W / 2, 820, 40, { metal: 'fire', spacing: 6 });
        ctx.restore();
        T(ctx, 'teclado ou controle', W / 2, 875, { size: 22, font: FF.FONT_T, weight: '700', color: Th.C.ash, lw: 4 });
      }
    } else {
      // lutadores na penumbra, recortados pela luz do fogo
      const sway = Math.sin(t * 0.03) * 6;
      // os 4 bonecos parados do menu: 30 quadros por segundo bastam
      mockBatch(ctx, (c) => {
        drawMock(c, this.mA, 400, 1040 + sway * 0.3, 1.65, 1);
        drawMock(c, this.mJ, 170, 1030, 1.5, 1);
        drawMock(c, this.mT, 1750, 1030, 1.45, 1);
        drawMock(c, this.mM, 1520, 1040, 1.6, 1);
      }, (this._mh = this._mh || {}), 2);
      // fumaça escura subindo pelos lados para fundir os bonecos ao cenário
      const sg = ctx.createLinearGradient(0, H * 0.55, 0, H);
      sg.addColorStop(0, 'rgba(8,5,6,0)');
      sg.addColorStop(1, 'rgba(8,5,6,0.85)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, W, H);
      Th.logo(ctx, W / 2, 175, Math.max(t, 70), 0.62);
      const items = this.items();
      const n = items.length;
      const ih = n > 5 ? 60 : 68, ig = n > 5 ? 12 : 16;
      const top = 430;
      menuList(ctx, items, this.sel, W / 2 - 250, top, 500, ih, ig, this.rects);
      if (!this.sub) T(ctx, 'dificuldade da CPU', W / 2, top + (n - 1) * (ih + ig) + ih + 26, { size: 18, font: FF.FONT_T, weight: '700', color: Th.C.ash, lw: 4 });
      const head = { play: 'JOGAR', extras: 'COFRE E EXTRAS' }[this.sub];
      if (head) Th.metalText(ctx, head, W / 2, top - 46, 34, { metal: 'steel', spacing: 8 });
    }
    T(ctx, 'Setas/WASD navegam  ·  Enter/U confirma  ·  Esc volta', W / 2, H - 30, { size: 18, font: FF.FONT_T, weight: '700', color: FF.Theme.C.ash, lw: 4 });
  };

  // =========================================================
  // SELEÇÃO DE PERSONAGENS
  // =========================================================
  S.Select = function (mode) {
    this.mode = mode;
    this.t = 0;
    const ids = roster();
    this.cur = [0, 1];
    this.lock = [false, false];
    this.phase = 0; // treino: 0 = escolhe lutador, 1 = escolhe alvo
    this.roll = 0; // CPU sorteando
    this.go = 0;
    this.rects = [];
    this.side = [mock(ids[0], 'intro', 1), mock(ids[1], 'intro', -1)];
    this.slide = [1, 1];
    this.statsShown = [[0, 0, 0, 0], [0, 0, 0, 0]];
    this.lift = new Array(12).fill(0);
    this.code = []; // teclas recentes do código secreto: [tecla, quadro]
    this.padBack = null; // "voltar" do controle esperando (◯ pode ser metade do ◯ + △)
    this.revealT = 0;
  };
  // código secreto: L U C no teclado, ◯ + △ (B + Y) no controle ou uma volta no analógico de toque (02b-toque) revela o Lucas (ADM)
  S.Select.prototype.secretFilter = function (ev) {
    let out = [];
    let swallowU = false;
    for (const e of ev) {
      if (e.type === 'key' && e.src === 'kb' && /^Key[A-Z]$/.test(e.code)) {
        const ch = e.code.slice(3);
        this.code = this.code.filter((c) => this.t - c[1] < 60);
        const prev = this.code.map((c) => c[0]).join('');
        // o U do meio do código também é "confirmar": engole quando vem logo depois do L
        if (ch === 'U' && prev.endsWith('L')) swallowU = true;
        this.code.push([ch, this.t]);
        if (this.code.map((c) => c[0]).join('').endsWith('LUC')) {
          this.code.length = 0;
          this.revealSecret();
        }
      }
      if (e.type === 'secret') {
        this.padBack = null;
        this.revealSecret();
        continue;
      }
      if (e.type === 'back' && e.src === 'pad') {
        // segura (um só) por 7 quadros: o ◯ pode ser metade do ◯ + △
        if (!this.padBack) this.padBack = { e, t: 7 };
        continue;
      }
      out.push(e);
    }
    if (swallowU) out = out.filter((e) => !(e.type === 'ok' && e.code === 'KeyU'));
    if (this.padBack && --this.padBack.t <= 0) {
      out.push(this.padBack.e);
      this.padBack = null;
    }
    return out;
  };
  S.Select.prototype.revealSecret = function () {
    if (FF.secretLucas) return;
    FF.secretLucas = true;
    this.revealT = 110;
    FF.Audio.sfx('superStart');
    FF.Audio.speak('Acesso de administrador detectado', { pitch: 0.8, rate: 1.0 });
    // o cursor de quem está escolhendo vai direto para o Lucas
    const s = this.mode === 'vs' ? (this.lock[0] ? 1 : 0) : this.activeSlot();
    if (!this.lock[s] && !this.roll && !this.go) {
      this.cur[s] = roster().indexOf('lucas');
      this.setSide(s);
    }
  };
  S.Select.prototype.enter = function () {
    FF.Audio.playMusic('select');
  };
  S.Select.prototype.setSide = function (s) {
    const ids = roster();
    const id = ids[this.cur[s]];
    const mirror = s === 1 && this.cur[0] === this.cur[1];
    if (this.side[s] && this.side[s].id === id && this.side[s].altColor === mirror) return;
    this.side[s] = mock(id, 'intro', s === 0 ? 1 : -1, mirror);
    this.side[s].colors = mirror ? null : FF.Modes.colorsFor(id);
    this.slide[s] = 1; // entra deslizando de fora da tela
  };
  // visual (paleta ou skin 3D) do lutador sob o cursor: mesmo save da tela Visual
  S.Select.prototype.costumeOptions = function (id) {
    return S.Wardrobe.prototype.options(id);
  };
  S.Select.prototype.cycleCostume = function (s, d) {
    if (this.lock[s]) return;
    const id = roster()[this.cur[s]];
    const opts = this.costumeOptions(id);
    if (opts.length < 2) return;
    let k = opts.findIndex((o) => o.id === (FF.Save.data.costume[id] || 'default'));
    k = (Math.max(0, k) + d + opts.length) % opts.length;
    FF.Save.data.costume[id] = opts[k].id;
    FF.Save.save();
    for (let i = 0; i < 2; i++) {
      const m = this.side[i];
      if (m && m.id === id) m.colors = m.altColor ? null : FF.Modes.colorsFor(id);
    }
    FF.Audio.sfx('ui');
  };
  S.Select.prototype.costumeName = function (s) {
    const id = roster()[this.cur[s]];
    const cur = FF.Save.data.costume[id] || 'default';
    const o = this.costumeOptions(id).find((o) => o.id === cur);
    return o ? o.name : 'Padrão';
  };
  // quem está escolhendo agora com o cursor do jogador 1
  S.Select.prototype.activeSlot = function () {
    if (this.mode === 'training' && this.lock[0]) return 1;
    return 0;
  };
  S.Select.prototype.move = function (s, d) {
    const n = roster().length;
    this.cur[s] = (this.cur[s] + d + n) % n;
    this.setSide(s);
    if (s === 0 && this.lock[1] === false && this.mode !== 'vs') this.setSide(1);
    FF.Audio.sfx('ui');
  };
  S.Select.prototype.update = function (ev) {
    this.t++;
    for (let s = 0; s < 2; s++) this.slide[s] = FF.reduced ? 0 : Math.max(0, this.slide[s] - 1 / 14);
    for (const m of this.side) {
      m.frameCount++;
      m.stateFrame++;
      if (m.state === 'intro' && m.stateFrame > 90) {
        m.state = 'idle';
        m.stateFrame = 0;
      }
    }
    const click = FF.Input.consumeClick();
    if (this.revealT > 0) this.revealT--;
    ev = this.secretFilter(ev);
    if (this.go > 0) {
      if (--this.go === 0) this.start();
      return;
    }
    // CPU sorteando o rival
    if (this.roll > 0) {
      this.roll--;
      if (this.roll % 5 === 0) {
        this.cur[1] = (this.cur[1] + 1) % roster().length;
        this.setSide(1);
        this.slide[1] = 0;
        FF.Audio.sfx('ui');
      }
      if (this.roll === 0) {
        // a CPU não sorteia o secreto (ele é só de quem sabe o código)
        const others = FF.Chars.list.map((_, i) => i).filter((i) => i !== this.cur[0]);
        this.cur[1] = U.choice(others);
        this.setSide(1);
        this.confirm(1);
      }
      return;
    }
    for (const e of ev) {
      let p = this.mode === 'vs' ? (e.player === 1 ? 1 : 0) : this.activeSlot();
      if (this.mode === 'vs' && e.src === 'kb' && e.player < 0) p = 0;
      if (e.type === 'back') {
        if (this.mode === 'training' && this.lock[0] && !this.lock[1]) {
          this.lock[0] = false;
          FF.Audio.sfx('back');
        } else if (this.mode === 'vs' && this.lock[p]) {
          this.lock[p] = false;
          FF.Audio.sfx('back');
        } else {
          FF.Audio.sfx('back');
          const tt = new S.Title();
          tt.started = true;
          S.go(tt);
          return;
        }
        continue;
      }
      if (this.lock[p]) continue;
      if (e.type === 'key' && (e.code === 'KeyQ' || e.code === 'KeyE')) this.cycleCostume(this.mode === 'vs' ? 0 : p, e.code === 'KeyQ' ? -1 : 1);
      if (e.type === 'key' && this.mode === 'vs' && (e.code === 'NumpadSubtract' || e.code === 'NumpadAdd')) this.cycleCostume(1, e.code === 'NumpadSubtract' ? -1 : 1);
      if (e.type === 'grabBtn' || e.type === 'select') this.cycleCostume(p, 1);
      if (e.type === 'left') this.move(p, -1);
      if (e.type === 'right') this.move(p, 1);
      if (e.type === 'up' || e.type === 'down') {
        // grade 4 × 2: cima/baixo pula uma linha
        const n = roster().length;
        const ni = this.cur[p] + (e.type === 'up' ? -gridCols() : gridCols());
        if (ni >= 0 && ni < n) this.move(p, ni - this.cur[p]);
      }
      if (e.type === 'ok' || (e.type === 'key' && p === 1 && ['Numpad4', 'Insert', 'NumpadEnter'].includes(e.code))) this.confirm(p);
    }
    // mouse: setas do visual sob o pedestal
    const m = FF.Input.mouse;
    if (click && this.visRects) {
      for (const r of this.visRects) if (FF.UI.inside(m.x, m.y, r.x, r.y, r.w, r.h)) this.cycleCostume(r.s, r.d);
    }
    // mouse: passar por cima escolhe, clicar confirma
    for (const r of this.rects) {
      if (FF.UI.inside(m.x, m.y, r.x, r.y, r.w, r.h)) {
        const s = this.mode === 'vs' ? (this.lock[0] ? 1 : 0) : this.activeSlot();
        if (!this.lock[s] && m.moved && this.cur[s] !== r.i) {
          this.cur[s] = r.i;
          this.setSide(s);
          if (s === 0 && this.mode !== 'vs') this.setSide(1);
          FF.Audio.sfx('ui');
        }
        if (click && !this.lock[s]) {
          this.cur[s] = r.i;
          this.setSide(s);
          this.confirm(s);
        }
      }
    }
    m.moved = false;
    if (this.lock[0] && this.lock[1] && this.go === 0) this.go = 80;
  };
  S.Select.prototype.confirm = function (p) {
    if (this.lock[p]) return;
    this.lock[p] = true;
    const id = roster()[this.cur[p]];
    const m = this.side[p];
    m.state = 'win';
    m.stateFrame = 0;
    FF.Audio.sfx('ok');
    FF.Audio.speak(FF.Chars[id].lines.intro, FF.Chars[id].voice);
    if (p === 0 && this.mode === 'cpu') this.roll = 40;
    if (p === 0 && this.mode === 'tower') {
      this.cur[1] = this.cur[0];
      this.lock[1] = true;
    }
    if (p === 0 && this.mode === 'training') {
      this.cur[1] = (this.cur[0] + 1) % roster().length;
      this.setSide(1);
    }
  };
  S.Select.prototype.start = function () {
    const ids = roster();
    const p1 = ids[this.cur[0]], p2 = ids[this.cur[1]];
    if (this.mode === 'tower') {
      return S.go(new S.Tower({ p1, ladder: FF.Modes.towerLadder(p1), idx: 0, earned: 0, continues: 0 }));
    }
    const ch = FF.Save.data.cheats || {};
    const quick = this.mode === 'cpu' || this.mode === 'vs';
    const opts = {
      mode: this.mode, p1, p2, difficulty: FF.Settings.data.difficulty,
      colors1: FF.Modes.colorsFor(p1),
      colors2: this.mode === 'vs' || p1 !== p2 ? FF.Modes.colorsFor(p2) : null,
      turbo: quick && !!ch['cheat-turbo'],
      rules: quick && ch['cheat-meter'] ? { p1Meter: 100, p2Meter: this.mode === 'vs' ? 100 : 0 } : {},
    };
    S.go(new S.ArenaSelect(opts));
  };

  // =========================================================
  // TELA DE CONFRONTO (o momento marcante antes da luta)
  // =========================================================
  S.Versus = function (opts) {
    this.opts = opts;
    this.t = 0;
    this.m = [mock(opts.p1, 'win', 1), mock(opts.p2, 'win', -1, opts.p1 === opts.p2 && !opts.boss)];
    this.m[0].colors = opts.colors1 || null;
    this.m[1].colors = opts.colors2 || null;
  };
  S.Versus.prototype.enter = function () {
    const a = FF.Chars[this.opts.p1], b = FF.Chars[this.opts.p2];
    FF.Audio.speak(`${a.name.toLowerCase()} contra ${b.name.toLowerCase()}`, { pitch: 0.55, rate: 1 });
  };
  S.Versus.prototype.update = function (ev) {
    this.t++;
    this.m.forEach((m) => {
      m.frameCount++;
      m.stateFrame++;
    });
    if (this.t === 20) {
      FF.Audio.sfx('stinger');
      FF.Audio.sfx('punchH');
    }
    const click = FF.Input.consumeClick();
    const skip = this.t > 24 && (click || ev.some((e) => e.type === 'ok' || e.type === 'back' || e.type === 'pause'));
    if (this.t >= 150 || skip) S.go(new S.Fight(this.opts));
  };
  S.Versus.prototype.render = function (ctx) {
    const t = this.t;
    const R = FF.reduced;
    const a = FF.Chars[this.opts.p1], b = FF.Chars[this.opts.p2];
    const k = R ? 1 : U.easeOut(U.clamp(t / 18, 0, 1));
    // metades diagonais com a cor de cada lutador
    const half = (side, tint) => {
      ctx.save();
      ctx.beginPath();
      if (side === 0) { ctx.moveTo(0, 0); ctx.lineTo(W / 2 + 140, 0); ctx.lineTo(W / 2 - 140, H); ctx.lineTo(0, H); }
      else { ctx.moveTo(W / 2 + 140, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H); ctx.lineTo(W / 2 - 140, H); }
      ctx.closePath();
      const g = ctx.createLinearGradient(side === 0 ? 0 : W, 0, W / 2, 0);
      g.addColorStop(0, tint);
      g.addColorStop(1, '#14152A');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    };
    half(0, a.portraitTint);
    half(1, b.portraitTint);
    // faixa diagonal central
    ctx.save();
    ctx.strokeStyle = '#FFC531';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(W / 2 + 140, 0);
    ctx.lineTo(W / 2 - 140, H);
    ctx.stroke();
    ctx.restore();
    // lutadores entram pelos lados
    const scaleFor = (id) => 700 / FF.Chars[id].height * (id === 'jailson' ? 0.85 : 1);
    mockBatch(ctx, () => {
      drawMock(ctx, this.m[0], 430 - (1 - k) * 600, 1040, scaleFor(this.opts.p1), 1);
      drawMock(ctx, this.m[1], W - 430 + (1 - k) * 600, 1040, scaleFor(this.opts.p2), 1);
    });
    // nomes
    T(ctx, a.name, 120 - (1 - k) * 300, 150, { size: 96, align: 'left', color: a.look.nameColor, lw: 12 });
    // subtítulo quebra em linhas para não passar da faixa do meio
    wrap(ctx, a.title, 124 - (1 - k) * 300, 225, 660, 26, 'left', '#F3F6FF');
    T(ctx, b.name, W - 120 + (1 - k) * 300, 150, { size: 96, align: 'right', color: b.look.nameColor, lw: 12 });
    wrap(ctx, b.title, W - 124 + (1 - k) * 300, 225, 660, 26, 'right', '#F3F6FF');
    // VS bate no centro
    if (t >= 18 || R) {
      const v = R ? 1 : U.clamp((t - 18) / 8, 0, 1);
      const sc = R ? 1 : 2.2 - U.easeOut(v) * 1.2;
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-0.12);
      ctx.scale(sc, sc);
      ctx.globalAlpha = v;
      T(ctx, 'VS', 0, 0, { size: 230, color: '#FFC531', stroke: '#1A1033', lw: 22 });
      ctx.restore();
    }
    T(ctx, 'Fabricar Arena', W / 2, H - 70, { size: 34, color: '#F3F6FF', lw: 7, alpha: k });
    if (t > 24) T(ctx, 'Enter pula', W / 2, H - 26, { size: 18, font: FF.FONT_UI, weight: '700', color: '#C9CEF5', lw: 4 });
  };

  // emblema original do jogo (hexágono com </>), no lugar de qualquer logotipo de terceiros
  function emblem(ctx, x, y, r, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = 0.45;
    for (let ring = 0; ring < 2; ring++) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + Math.PI / 6;
        const rr = r * (ring ? 0.8 : 1);
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.lineWidth = ring ? 6 : 18;
      ctx.strokeStyle = ring ? 'rgba(255,225,240,0.55)' : 'rgba(255,225,240,0.85)';
      ctx.stroke();
    }
    ctx.font = `${r * 0.62}px ${FF.FONT_D}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,225,240,0.9)';
    ctx.fillText('</>', 0, r * 0.04);
    ctx.restore();
  }

  // tela de seleção no estilo dos jogos de luta 3D da era PS2 (tema Forja):
  // grade central de retratos em molduras de bronze, lutadores grandes sobre
  // pedestais de pedra com fogo e placas de nome; tudo com identidade própria
  S.Select.prototype.render = function (ctx) {
    const t = this.t;
    const ids = roster();
    const Th = FF.Theme, C = Th.C;
    Th.backdrop(ctx, t, 0.6, { arena: 'servidor', angle: 0.9, embers: 0.8 });

    // faixa do título com ornamentos
    Th.metalText(ctx, 'ESCOLHA SEU LUTADOR', W / 2, 82, 58, { metal: 'bronze', spacing: 8, sweep: t / 260 });
    ctx.save();
    for (const sd of [-1, 1]) {
      const g = ctx.createLinearGradient(W / 2 + sd * 430, 0, W / 2 + sd * 900, 0);
      g.addColorStop(0, C.bronze);
      g.addColorStop(1, 'rgba(176,122,58,0)');
      ctx.fillStyle = g;
      ctx.fillRect(Math.min(W / 2 + sd * 430, W / 2 + sd * 900), 80, 470, 3);
      ctx.beginPath();
      ctx.arc(W / 2 + sd * 420, 82, 7, 0, Math.PI * 2);
      ctx.fillStyle = C.gold;
      ctx.fill();
    }
    ctx.restore();

    // lutadores grandes sobre pedestais
    const hideRight = (this.mode === 'cpu' && !this.lock[0]) || this.mode === 'tower';
    const scaleFor = (id) => (560 / FF.Chars[id].height) * (id === 'jailson' ? 0.86 : 1);
    const FEET = 830;
    for (let s = 0; s < 2; s++) {
      const x0 = s === 0 ? 380 : W - 380;
      Th.pedestal(ctx, x0, FEET, 380, t + s * 40, s === 0 ? 'p1' : 'p2');
      if (s === 1 && hideRight) {
        Th.metalText(ctx, '?', x0, FEET - 280, 300, { metal: 'steel' });
        continue;
      }
      const m = this.side[s];
      const k = 1 - U.easeOut(1 - this.slide[s]);
      const x = x0 + (s === 0 ? -1 : 1) * 220 * k;
      (this._mq = this._mq || []).push([m, x, FEET, scaleFor(m.id)]);
      // fogo do travamento: chama sobe pelo pedestal quando o jogador confirma
      if (this.lock[s] && !FF.reduced) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fg = ctx.createRadialGradient(x0, FEET, 20, x0, FEET - 200, 420);
        fg.addColorStop(0, s === 0 ? 'rgba(255,120,30,0.35)' : 'rgba(80,160,255,0.35)');
        fg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fg;
        ctx.fillRect(x0 - 420, FEET - 620, 840, 700);
        ctx.restore();
      }
    }

    if (this._mq && this._mq.length) {
      const q = this._mq;
      this._mq = [];
      mockBatch(ctx, () => q.forEach(([m, x, y, sc]) => drawMock(ctx, m, x, y, sc, 1)));
    }
    // placas de nome sob os pedestais
    const nameOf = (s) => FF.Chars[ids[this.cur[s]]].name;
    for (let s = 0; s < 2; s++) {
      const x0 = s === 0 ? 380 : W - 380;
      const lbl = s === 1 && hideRight ? (this.mode === 'tower' ? 'TORRE' : 'CPU') : nameOf(s);
      Th.plate(ctx, x0 - 230, 912, 460, 72, { focus: this.lock[s] ? 1 : 0.15, t, label: lbl, size: 38 });
      const tag = s === 0 ? 'JOGADOR 1' : this.mode === 'vs' ? 'JOGADOR 2' : this.mode === 'training' ? 'ALVO' : 'CPU';
      T(ctx, tag, x0, 1010, { size: 20, font: FF.FONT_T, weight: '900', color: s === 0 ? C.flame : C.p2, lw: 5 });
    }
    // visual escolhido (paleta ou skin 3D): ◀ ▶ com Q/E, Num −/+ (2P), □/X ou Select no controle
    this.visRects = [];
    for (let s = 0; s < 2; s++) {
      const canPick = s === 0 || this.mode === 'vs' || (this.mode === 'training' && this.lock[0]);
      if (!canPick || (s === 1 && hideRight)) continue;
      const x0 = s === 0 ? 380 : W - 380;
      const keys = s === 0 ? 'Q / E' : this.mode === 'vs' ? 'NUM − / +' : 'Q / E';
      const lockd = this.lock[s];
      T(ctx, `${lockd ? '' : '◀  '}Visual: ${this.costumeName(s)}${lockd ? '' : '  ▶'}`, x0, 1046, { size: 21, font: FF.FONT_UI, weight: '800', color: lockd ? C.ash : '#FFC531', lw: 5 });
      if (!lockd) {
        T(ctx, keys, x0, 1072, { size: 14, font: FF.FONT_UI, weight: '700', color: C.ash, lw: 3 });
        this.visRects.push({ x: x0 - 240, y: 1022, w: 80, h: 48, s, d: -1 }, { x: x0 + 160, y: 1022, w: 80, h: 48, s, d: 1 });
      }
    }

    // grade de retratos 4 × 2 em molduras de bronze
    // com o secreto revelado a grade vira 5 × 2, com retratos um pouco menores
    const cols = gridCols(), big = cols === 4;
    const tw = big ? 150 : 128, th = big ? 172 : 158, gap = big ? 16 : 12;
    const gx0 = W / 2 - (cols * tw + (cols - 1) * gap) / 2;
    const gy0 = 190;
    this.rects.length = 0;
    for (let i = 0; i < Math.max(8, ids.length); i++) {
      const x = gx0 + (i % cols) * (tw + gap);
      const y = gy0 + Math.floor(i / cols) * (th + gap);
      const id = ids[i];
      ctx.save();
      ctx.fillStyle = '#0B080A';
      ctx.fillRect(x - 4, y - 4, tw + 8, th + 8);
      if (!id) {
        // vaga trancada (um lutador ainda por vir)
        const lg = ctx.createLinearGradient(0, y, 0, y + th);
        lg.addColorStop(0, '#221B20');
        lg.addColorStop(1, '#0D0A0C');
        ctx.fillStyle = lg;
        ctx.fillRect(x, y, tw, th);
        Th.metalText(ctx, '?', x + tw / 2, y + th / 2 - 8, 90, { metal: 'steel' });
        T(ctx, 'EM BREVE', x + tw / 2, y + th - 20, { size: 15, font: FF.FONT_T, weight: '900', color: C.ash, lw: 3 });
        ctx.restore();
        Th.frame(ctx, x, y, tw, th, { lw: 4, corner: 10, color: '#5A5258', hi: '#8A8288', lo: '#2A2428' });
        continue;
      }
      this.rects.push({ x, y, w: tw, h: th, i });
      const d = FF.Chars[id];
      const sel0 = this.cur[0] === i;
      const sel1 = !hideRight && this.cur[1] === i && (this.mode !== 'training' || this.lock[0]);
      const mm = FF.Input.mouse;
      const hov = FF.UI.inside(mm.x, mm.y, x, y, tw, th);
      this.lift[i] = FF.reduced ? 0 : FF.approach(this.lift[i], (hov || sel0 || sel1) ? -6 : 0, 0.25);
      const yy = y + this.lift[i];
      const pg = ctx.createLinearGradient(0, yy, 0, yy + th);
      pg.addColorStop(0, d.portraitTint);
      pg.addColorStop(0.55, '#1A1216');
      pg.addColorStop(1, '#0B080A');
      ctx.fillStyle = pg;
      ctx.fillRect(x, yy, tw, th);
      ctx.beginPath();
      ctx.rect(x, yy, tw, th);
      ctx.clip();
      // retrato apagado quando não está em foco, aceso quando escolhido
      ctx.globalAlpha = sel0 || sel1 ? 1 : 0.72;
      FF.Anim.drawPortrait(ctx, id, x + tw / 2, yy + th * 0.49, big ? 1.4 : 1.22, 1, sel0 || sel1 ? 'smug' : 'normal');
      ctx.globalAlpha = 1;
      const sh = ctx.createLinearGradient(0, yy + th - 48, 0, yy + th);
      sh.addColorStop(0, 'rgba(0,0,0,0)');
      sh.addColorStop(1, 'rgba(0,0,0,0.85)');
      ctx.fillStyle = sh;
      ctx.fillRect(x, yy + th - 48, tw, 48);
      ctx.restore();
      T(ctx, d.name, x + tw / 2, yy + th - 18, { size: d.name.length > 9 ? 14 : d.name.length > 7 ? 17 : 20, font: FF.FONT_T, weight: '900', color: sel0 || sel1 ? C.bone : C.ash, lw: 4 });
      Th.frame(ctx, x, yy, tw, th, { lw: 4, corner: 10 });
      // moldura de seleção: brasa para o jogador 1, azul para o 2/CPU
      for (const [on, col, right] of [[sel0, 'p1', false], [sel1, 'p2', true]]) {
        if (!on) continue;
        ctx.save();
        const pulse = FF.reduced ? 1 : 0.75 + 0.25 * Math.sin(t * 0.18);
        ctx.shadowColor = col === 'p1' ? C.ember : C.p2;
        ctx.shadowBlur = 22 * pulse;
        ctx.lineWidth = 6;
        ctx.strokeStyle = col === 'p1' ? C.flame : C.p2;
        const inset = sel0 && sel1 && right ? 7 : 0;
        ctx.strokeRect(x - 3 + inset, yy - 3 + inset, tw + 6 - inset * 2, th + 6 - inset * 2);
        ctx.restore();
        const lbl = col === 'p1' ? (this.lock[0] ? '1P ✔' : '1P') : this.mode === 'cpu' ? 'CPU' : this.mode === 'training' ? 'ALVO' : this.lock[1] ? '2P ✔' : '2P';
        ctx.save();
        ctx.font = `900 16px ${FF.FONT_T}`;
        const w = ctx.measureText(lbl).width + 16;
        const tx = right ? x + tw - w + 4 : x - 4;
        ctx.fillStyle = col === 'p1' ? '#3A1406' : '#0A1A33';
        ctx.fillRect(tx, yy - 26, w, 24);
        ctx.restore();
        T(ctx, lbl, tx + w / 2, yy - 14, { size: 16, font: FF.FONT_T, weight: '900', color: col === 'p1' ? C.flame : C.p2, lw: 0 });
      }
    }

    // ficha do lutador (atributos e especial) sob a grade, um lado por jogador
    const px = gx0 - 20, pw = cols * tw + (cols - 1) * gap + 40, py = gy0 + 2 * th + gap + 34, ph = 300;
    Th.panel(ctx, px, py, pw, ph);
    const info = (s, x, w) => {
      const d = FF.Chars[ids[this.cur[s]]];
      const tint = s === 0 ? C.flame : C.p2;
      T(ctx, `${d.role} · ${d.hp} de vida`, x, py + 28, { size: 16, font: FF.FONT_UI, weight: '700', align: 'left', color: C.ash, lw: 3 });
      const stats = [['Força', d.stats.str], ['Velocidade', d.stats.spd], ['Defesa', d.stats.def], ['Inteligência', d.stats.int]];
      stats.forEach((st, k) => {
        const y = py + 62 + k * 30;
        T(ctx, st[0], x, y, { size: 15, font: FF.FONT_T, weight: '700', align: 'left', color: C.bone, lw: 3 });
        const bx = x + 118, bw = w - 160;
        const shown = (this.statsShown[s][k] = FF.reduced ? st[1] : FF.approach(this.statsShown[s][k], st[1], 0.16));
        ctx.fillStyle = '#0A0708';
        ctx.fillRect(bx - 2, y - 7, bw + 4, 14);
        const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
        g.addColorStop(0, s === 0 ? '#7A1E08' : '#0E3A7A');
        g.addColorStop(1, tint);
        ctx.fillStyle = g;
        ctx.fillRect(bx, y - 5, Math.max(3, (bw * shown) / 100), 10);
        T(ctx, String(st[1]), bx + bw + 30, y, { size: 15, font: FF.FONT_UI, weight: '700', color: C.bone, lw: 3 });
      });
      Th.metalText(ctx, d.superName, x, py + 200, 22, { metal: s === 0 ? 'fire' : 'steel', align: 'left' });
      wrap(ctx, d.superDesc, x, py + 232, w - 10, 14, 'left', '#D8CFC2');
    };
    const half = (pw - 60) / 2;
    info(0, px + 22, half);
    if (!hideRight) info(1, px + 38 + half, half);
    else Th.metalText(ctx, this.mode === 'tower' ? 'SEIS LUTAS E O CHEFE' : 'A CPU ESCOLHE DEPOIS', px + 38 + half + half / 2, py + ph / 2, 22, { metal: 'steel' });
    ctx.fillStyle = 'rgba(176,122,58,0.45)';
    ctx.fillRect(px + pw / 2 - 1, py + 18, 2, ph - 36);

    // frase de entrada do lutador 1 (sotaque de personalidade)
    const q = FF.Chars[ids[this.cur[0]]].lines.intro;
    T(ctx, `“${q}”`, 380, 165, { size: 22, font: FF.FONT_UI, weight: '700', color: C.bone, lw: 5 });
    if (!hideRight) T(ctx, `“${FF.Chars[ids[this.cur[1]]].lines.intro}”`, W - 380, 165, { size: 22, font: FF.FONT_UI, weight: '700', color: C.bone, lw: 5 });

    // atalhos nos cantos
    Th.plate(ctx, 24, 20, 200, 44, { label: 'ESC  VOLTAR', size: 17 });
    const modeLbl = { cpu: '1P  CONTRA  CPU', vs: '1P  CONTRA  2P', training: this.lock[0] ? 'TREINO · ALVO' : 'TREINO', tower: 'TORRE' }[this.mode] || '';
    Th.plate(ctx, W - 304, 20, 280, 44, { label: modeLbl, size: 17 });
    // revelação do secreto: clarão vermelho e aviso de acesso
    if (this.revealT > 0) {
      const a = Math.min(1, this.revealT / 30);
      ctx.fillStyle = `rgba(211,34,43,${0.35 * Math.max(0, (this.revealT - 80) / 30)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(8,4,8,0.82)';
      ctx.fillRect(0, 540, W, 150);
      T(ctx, 'ACESSO DE ADM DETECTADO', W / 2, 600, { size: 64, font: FF.FONT_D, color: '#FF6A6F', lw: 10 });
      T(ctx, 'LUCAS (ADM) liberado nesta sessão', W / 2, 660, { size: 26, font: FF.FONT_UI, weight: '800', color: '#FFFFFF', lw: 6 });
      ctx.globalAlpha = 1;
    }
    if (this.go > 0) {
      ctx.fillStyle = `rgba(255,190,120,${Math.max(0, (this.go - 60) / 20) * 0.5})`;
      ctx.fillRect(0, 0, W, H);
    }
  };
  function wrap(ctx, text, x, y, maxW, size, align, color) {
    ctx.save();
    ctx.font = `700 ${size}px ${FF.FONT_UI}`;
    const words = text.split(' ');
    let line = '';
    let yy = y;
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && line) {
        T(ctx, line, x, yy, { size, font: FF.FONT_UI, weight: '700', align, color: color || '#F3F6FF', lw: 5 });
        line = w;
        yy += size * 1.35;
      } else line = test;
    }
    if (line) T(ctx, line, x, yy, { size, font: FF.FONT_UI, weight: '700', align, color: color || '#F3F6FF', lw: 5 });
    ctx.restore();
  }

  // =========================================================
  // LUTA
  // =========================================================
  S.Fight = function (opts) {
    this.opts = opts;
    this.battle = new FF.Battle(Object.assign({}, opts, { onFinish: (w) => this.finish(w) }));
    this.pauseSel = 0;
    this.showMoves = false;
    this.rects = [];
  };
  S.Fight.prototype.enter = function () {
    FF.Audio.playMusic('battle');
  };
  S.Fight.prototype.finish = function (w) {
    const B = this.battle, sv = FF.Save;
    if (this.opts.mode !== 'training') {
      sv.data.stats.fights++;
      if (w === 0 || this.opts.mode === 'vs') sv.data.stats.wins++;
      sv.save();
    }
    if (this.opts.onDone) return this.opts.onDone(w, B);
    // luta rápida: vitória sobre a CPU rende Commits; versus rende para os dois
    let earned = (B.finishResult && B.finishResult.coins) || 0;
    if (this.opts.mode === 'cpu' && w === 0) {
      const bonus = { easy: 15, normal: 25, hard: 40 }[this.opts.difficulty] || 25;
      sv.addCoins(bonus);
      earned += bonus;
    } else if (this.opts.mode === 'vs') {
      sv.addCoins(10);
      earned += 10;
    }
    B.earned = earned;
    S.go(new S.Results(this.opts, w, B));
  };
  S.Fight.prototype.pauseItems = function () {
    const B = this.battle;
    const o = B.trainingOpts;
    const items = [{ label: 'Continuar', act: 'resume' }, { label: 'Lista de golpes', act: 'moves' }];
    if (B.training) {
      // troca de personagem sem sair do treino (◀ ▶ ou confirmar para o próximo)
      items.push({ label: `◀  Seu lutador: ${FF.Chars[this.opts.p1].name}  ▶`, act: 'p1char', size: 28 });
      items.push({ label: `◀  Alvo: ${FF.Chars[this.opts.p2].name}  ▶`, act: 'p2char', size: 28 });
      items.push({ label: 'Escolher na tela de seleção', act: 'select', size: 28 });
      items.push({ label: `Adversário: ${{ stand: 'Parado', block: 'Defende tudo', crouch: 'Agachado', cpu: 'CPU' }[o.dummy]}`, act: 'dummy', size: 28 });
      items.push({ label: `Vida infinita: ${o.infiniteLife ? 'Sim' : 'Não'}`, act: 'life', size: 28 });
      items.push({ label: `Barra infinita: ${o.infiniteMeter ? 'Sim' : 'Não'}`, act: 'meter', size: 28 });
      items.push({ label: `Hitboxes: ${o.hitboxes ? 'Visíveis' : 'Ocultas'}`, act: 'hitbox', size: 28 });
      items.push({ label: 'Reiniciar posição', act: 'reset', size: 28 });
      const sig = FF.Finisher.SIG[this.opts.p1];
      if (sig && FF.Cenas.ROT[this.opts.p1]) items.push({ label: `Ver cutscene do fechamento: ${sig.name}`, act: 'cutscene', size: 28 });
    } else items.push({ label: 'Reiniciar partida', act: 'restart' });
    items.push({ label: 'Sair para o menu', act: 'quit' });
    return items;
  };
  S.Fight.prototype.update = function (ev) {
    const B = this.battle;
    const click = FF.Input.consumeClick();
    for (const e of ev) {
      if ((e.type === 'key' && e.code === 'Escape') || e.type === 'pause') {
        if (this.showMoves) this.showMoves = false;
        else {
          B.paused = !B.paused;
          this.pauseSel = 0;
          FF.Audio.sfx(B.paused ? 'ok' : 'back');
        }
      }
      if (B.training && e.type === 'key') {
        if (e.code === 'F1') B.trainingOpts.hitboxes = !B.trainingOpts.hitboxes;
        if (e.code === 'F2') B.cycleDummy();
        if (e.code === 'F3') B.trainingOpts.infiniteMeter = !B.trainingOpts.infiniteMeter;
        if (e.code === 'Backspace' && !B.paused) B.trainingResetPos();
      }
      if (B.training && e.type === 'select') B.trainingResetPos();
    }
    if (B.paused) {
      if (this.showMoves) {
        if (ev.some((e) => e.type === 'back' || e.type === 'ok') || click) this.showMoves = false;
        return;
      }
      const items = this.pauseItems();
      const ms = mouseSel(this.rects);
      if (ms >= 0 && FF.Input.mouse.moved) {
        this.pauseSel = ms;
        FF.Input.mouse.moved = false;
      }
      let act = null;
      for (const e of ev) {
        if (e.type === 'up') { this.pauseSel = (this.pauseSel + items.length - 1) % items.length; FF.Audio.sfx('ui'); }
        if (e.type === 'down') { this.pauseSel = (this.pauseSel + 1) % items.length; FF.Audio.sfx('ui'); }
        if (e.type === 'ok') act = items[this.pauseSel].act;
        if (e.type === 'back' && !(e.code === 'Escape')) act = 'resume';
        // ◀ ▶ na troca de personagem do treino
        const cur = items[this.pauseSel] && items[this.pauseSel].act;
        if ((e.type === 'left' || e.type === 'right') && (cur === 'p1char' || cur === 'p2char')) return this.swapChar(cur === 'p1char' ? 'p1' : 'p2', e.type === 'left' ? -1 : 1);
      }
      if (click && ms >= 0) act = items[ms].act;
      if (act) this.pauseAction(act);
      return;
    }
    B.update();
    if (this.opts.turbo && B.time % 4 === 0) B.update(); // truque do Cofre: 25% mais rápido
  };
  S.Fight.prototype.pauseAction = function (act) {
    const B = this.battle;
    const o = B.trainingOpts;
    FF.Audio.sfx('ok');
    switch (act) {
      case 'resume': B.paused = false; break;
      case 'moves': this.showMoves = true; break;
      case 'dummy': B.cycleDummy(); break;
      case 'life': o.infiniteLife = !o.infiniteLife; break;
      case 'meter': o.infiniteMeter = !o.infiniteMeter; break;
      case 'hitbox': o.hitboxes = !o.hitboxes; break;
      case 'reset': B.trainingResetPos(); B.paused = false; break;
      case 'cutscene': B.trainingCutscene(); B.paused = false; break;
      case 'p1char': this.swapChar('p1', 1); break;
      case 'p2char': this.swapChar('p2', 1); break;
      case 'select': S.go(new S.Select('training')); break;
      case 'restart': S.go(new S.Fight(this.opts)); break;
      case 'quit': {
        FF.Audio.hush();
        const tt = new S.Title();
        tt.started = true;
        S.go(tt);
        break;
      }
    }
  };
  // treino: troca o lutador (p1) ou o alvo (p2) e recomeça na hora, mantendo as opções e a pausa aberta
  S.Fight.prototype.swapChar = function (slot, d) {
    const ids = roster();
    const i = ids.indexOf(this.opts[slot]);
    const opts = Object.assign({}, this.opts, { [slot]: ids[(i + d + ids.length) % ids.length] });
    // paleta/skin escolhida no Visual, como na tela de seleção (espelho usa a cor alternativa)
    opts.colors1 = FF.Modes.colorsFor(opts.p1);
    opts.colors2 = opts.p1 !== opts.p2 ? FF.Modes.colorsFor(opts.p2) : null;
    const next = new S.Fight(opts);
    Object.assign(next.battle.trainingOpts, this.battle.trainingOpts);
    next.battle.paused = true;
    next.pauseSel = this.pauseSel;
    next.pauseT = 12;
    next.rects = this.rects; // o menu não refaz a animação de entrada a cada troca
    FF.Audio.sfx('ui');
    S.go(next);
  };
  S.Fight.prototype.render = function (ctx) {
    const B = this.battle;
    B.render(ctx);
    this.pauseT = B.paused ? (this.pauseT || 0) + 1 : 0;
    if (B.paused) {
      // painel de pausa entra com leve escala (ease-out ~200 ms)
      const k = FF.reduced ? 1 : U.easeOut(U.clamp(this.pauseT / 12, 0, 1));
      ctx.fillStyle = `rgba(10,8,30,${0.72 * k})`;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.globalAlpha = k;
      ctx.translate(W / 2, H / 2);
      ctx.scale(0.96 + 0.04 * k, 0.96 + 0.04 * k);
      ctx.translate(-W / 2, -H / 2);
      if (this.showMoves) moveList(ctx, B);
      else {
        FF.Theme.metalText(ctx, 'PAUSA', W / 2, 200, 90, { metal: 'bronze', spacing: 14 });
        const items = this.pauseItems();
        const many = items.length > 8; // treino: lista longa, placas mais baixas
        menuList(ctx, items, this.pauseSel, W / 2 - 300, many ? 260 : 300, 600, many ? 54 : 62, many ? 10 : 14, this.rects);
      }
      ctx.restore();
    }
  };
  function moveList(ctx, B) {
    FF.Theme.metalText(ctx, 'Lista de golpes', W / 2, 90, 50, { metal: 'bronze', spacing: 6 });
    B.f.forEach((f, i) => {
      const x = i === 0 ? 140 : W / 2 + 60;
      const d = f.def;
      T(ctx, d.name, x, 180, { size: 44, align: 'left', color: i === 0 ? '#5FE0D2' : '#FF6A78' });
      const bk = FF.Settings.data.bindings[B.mode === 'vs' && i === 1 ? 'p2' : 'p1'];
      const kl = (a) => FF.Input.keyLabel((bk[a] || [])[0]);
      const rows = [
        [`${d.superName} (especial definitivo)`, `${kl('sup')}  ou  O + L  ou  ↓↘→↓↘→ + forte`],
        [d.secondaryName.replace(' (I+K)', ''), `${kl('sec')}  ou  I + K`],
        ...d.specialList.map((s) => [s.name, `${kl(s.key)}  ou  ${s.label}`]),
        ['Agarrão', `${kl('grab')}  ou  U + J (perto)`],
        ['Passo lateral (desvia de golpes retos)', `${kl('stIn')} / ${kl('stOut')}  ou  analógico direito ↑/↓`],
        ['Upper lançador → combate aéreo', '↓ + O, depois segure ↑ no acerto'],
        ['Quebra-combo (34% da barra, 2 por luta)', `${kl('grab')}  durante um combo do rival`],
        ['Fechamento (fim da luta)', `encadeie golpes · ${kl('sup')} fecha com ${(FF.Finisher.SIG[d.id] || {}).name || 'assinatura'}`],
      ];
      rows.forEach((r, k) => {
        T(ctx, r[0], x, 240 + k * 62, { size: 24, font: FF.FONT_UI, weight: '700', align: 'left', color: '#F3F6FF', lw: 5 });
        T(ctx, r[1], x, 267 + k * 62, { size: 20, font: FF.FONT_UI, weight: '600', align: 'left', color: '#8C93C9', lw: 4 });
      });
    });
    T(ctx, 'Comandos se invertem sozinhos conforme o lado do personagem · Enter ou Esc volta', W / 2, H - 50, { size: 20, font: FF.FONT_UI, weight: '700', color: '#C9CEF5', lw: 4 });
  }

  // =========================================================
  // RESULTADO
  // =========================================================
  S.Results = function (opts, w, battle) {
    this.opts = opts;
    this.w = w;
    this.t = 0;
    this.sel = 0;
    this.rects = [];
    const id = w === 0 ? opts.p1 : opts.p2;
    this.id = id;
    this.mock = mock(id, 'win', 1, w === 1 && opts.p1 === opts.p2);
    this.stats = battle.stats;
    this.rounds = battle.rounds.wins.slice();
    this.earned = battle.earned || 0;
    this.fin = battle.finishResult;
  };
  S.Results.prototype.enter = function () {
    FF.Audio.playMusic('victory');
  };
  S.Results.prototype.update = function (ev) {
    this.t++;
    this.mock.frameCount++;
    const items = ['Revanche', 'Trocar personagem', 'Menu principal'];
    const click = FF.Input.consumeClick();
    const ms = mouseSel(this.rects);
    if (ms >= 0 && FF.Input.mouse.moved) {
      this.sel = ms;
      FF.Input.mouse.moved = false;
    }
    let act = -1;
    for (const e of ev) {
      if (e.type === 'up') this.sel = (this.sel + 2) % 3;
      if (e.type === 'down') this.sel = (this.sel + 1) % 3;
      if (e.type === 'ok') act = this.sel;
    }
    if (click && ms >= 0) act = ms;
    if (act < 0 || this.t < 30) return;
    FF.Audio.sfx('ok');
    if (act === 0) S.go(new S.Fight(this.opts));
    else if (act === 1) S.go(new S.Select(this.opts.mode));
    else {
      const tt = new S.Title();
      tt.started = true;
      S.go(tt);
    }
    void items;
  };
  S.Results.prototype.render = function (ctx) {
    backdrop(ctx, this.t, 0.74);
    const def = FF.Chars[this.id];
    const k = FF.reduced ? 1 : U.easeOut(U.clamp(this.t / 20, 0, 1));
    drawMock(ctx, this.mock, 520 - (1 - k) * 300, 1010, 1.8, 1);
    const head = this.opts.mode === 'cpu' ? (this.w === 0 ? 'YOU WIN' : 'YOU LOSE') : `JOGADOR ${this.w + 1} VENCE`;
    FF.Theme.metalText(ctx, head, 1300, 140, 96, { metal: 'fire', spacing: 6 });
    T(ctx, def.name, 1300, 252, { size: 60, color: def.look.nameColor });
    T(ctx, `“${def.lines.win}”`, 1300, 326, { size: 30, font: FF.FONT_UI, weight: '700', color: '#F3F6FF', lw: 6 });
    // resumo da partida em números grandes com rótulo curto
    const mc = this.stats.maxCombo || [0, 0];
    const tiles = [
      [`${this.rounds[0]}×${this.rounds[1]}`, 'Placar'],
      [String(this.stats.hits), 'Golpes certos'],
      [String(this.stats.blocks), 'Defesas'],
      [String(Math.max(mc[0], mc[1])), 'Maior combo'],
    ];
    const tw = 200, gap = 20, tx0 = 1300 - (tiles.length * tw + (tiles.length - 1) * gap) / 2;
    tiles.forEach((tl, i) => {
      const x = tx0 + i * (tw + gap);
      const kk = FF.reduced ? 1 : U.easeOut(U.clamp((this.t - 10 - i * 4) / 14, 0, 1));
      ctx.save();
      ctx.globalAlpha = kk;
      ctx.fillStyle = 'rgba(18,22,58,0.78)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, 380, tw, 112, 8);
      else ctx.rect(x, 380, tw, 112);
      ctx.fill();
      ctx.restore();
      T(ctx, tl[0], x + tw / 2, 426, { size: 50, color: '#F3F6FF', lw: 0, alpha: kk });
      T(ctx, tl[1], x + tw / 2, 470, { size: 20, font: FF.FONT_UI, weight: '700', color: '#C9CEF5', lw: 0, alpha: kk });
    });
    if (this.fin && (this.fin.chain || this.fin.sig)) T(ctx, `Fechamento: ${this.fin.rank} · cadeia ${this.fin.chain}${this.fin.name ? ' · ' + this.fin.name : ''}`, 1300, 528, { size: 24, font: FF.FONT_UI, weight: '800', color: '#4DF3E8', lw: 5 });
    menuList(ctx, [{ label: 'Revanche' }, { label: 'Trocar personagem' }, { label: 'Menu principal' }], this.sel, 1060, 570, 480, 72, 18, this.rects);
    if (this.earned) T(ctx, `+${this.earned} Commits  ·  total ${FF.Save.data.coins}`, 1300, 870, { size: 34, color: '#FFC531', lw: 7 });
  };

  // =========================================================
  // CONTROLES (reconfiguração de teclas)
  // =========================================================
  const ACTION_LABEL = {
    left: 'Esquerda', right: 'Direita', up: 'Pular', down: 'Agachar',
    lp: 'Soco leve', mp: 'Soco médio', hp: 'Soco forte', lk: 'Chute leve', mk: 'Chute médio', hk: 'Chute forte',
    grab: 'Agarrão', sec: 'Especial secundário', sup: 'Especial definitivo',
    sp1: 'Especial 1 · projétil', sp2: 'Especial 2 · upper', sp3: 'Especial 3 · avanço', sp4: 'Especial 4 · meia-lua',
    stIn: 'Passo lateral · fundo', stOut: 'Passo lateral · frente',
  };
  S.Controls = function () {
    this.t = 0;
    this.col = 0;
    this.row = 0;
    this.waiting = false;
    this.rects = [];
  };
  S.Controls.prototype.rows = function () {
    return FF.Input.ACTIONS.concat(['reset', 'back']);
  };
  S.Controls.prototype.update = function (ev) {
    this.t++;
    if (this.waiting) return;
    const rows = this.rows();
    const click = FF.Input.consumeClick();
    let act = false;
    for (const e of ev) {
      if (e.type === 'up') this.row = (this.row + rows.length - 1) % rows.length;
      if (e.type === 'down') this.row = (this.row + 1) % rows.length;
      if (e.type === 'left' || e.type === 'right') this.col = 1 - this.col;
      if (e.type === 'ok') act = true;
      if (e.type === 'back') {
        FF.Audio.sfx('back');
        const tt = new S.Title();
        tt.started = true;
        S.go(tt);
        return;
      }
      if (e.type === 'up' || e.type === 'down' || e.type === 'left' || e.type === 'right') FF.Audio.sfx('ui');
    }
    if (click) {
      const m = FF.Input.mouse;
      for (const r of this.rects) if (FF.UI.inside(m.x, m.y, r.x, r.y, r.w, r.h)) {
        this.row = r.row;
        this.col = r.col;
        act = true;
      }
    }
    if (!act) return;
    const key = rows[this.row];
    if (key === 'back') {
      const tt = new S.Title();
      tt.started = true;
      S.go(tt);
      return;
    }
    if (key === 'reset') {
      FF.Settings.data.bindings = FF.Input.defaultBindings();
      FF.Settings.save();
      FF.Audio.sfx('ok');
      return;
    }
    this.waiting = true;
    FF.Audio.sfx('ok');
    FF.Input.waitRebind((code) => {
      this.waiting = false;
      if (code === 'Escape') return;
      const b = FF.Settings.data.bindings[this.col === 0 ? 'p1' : 'p2'];
      // remove a tecla de qualquer outra ação para evitar conflito
      for (const p of ['p1', 'p2'])
        for (const a of FF.Input.ACTIONS) {
          const arr = FF.Settings.data.bindings[p][a];
          const i = arr.indexOf(code);
          if (i >= 0) arr.splice(i, 1);
        }
      b[key] = [code].concat((b[key] || []).filter((c) => c !== code).slice(0, 1));
      FF.Settings.save();
      FF.Audio.sfx('ok');
    });
  };
  S.Controls.prototype.render = function (ctx) {
    backdrop(ctx, this.t, 0.78);
    FF.Theme.metalText(ctx, 'Controles', W / 2, 70, 54, { metal: 'bronze', spacing: 6 });
    const rows = this.rows();
    this.rects.length = 0;
    const b = FF.Settings.data.bindings;
    const x0 = 90, colW = 270, rh = rows.length > 19 ? 41 : 45, y0 = 160;
    T(ctx, 'Jogador 1', x0 + 310 + colW / 2, y0 - 30, { size: 26, color: '#4DF3E8' });
    T(ctx, 'Jogador 2', x0 + 310 + colW + 20 + colW / 2, y0 - 30, { size: 26, color: '#FF6A78' });
    rows.forEach((r, i) => {
      const y = y0 + i * rh;
      const label = r === 'reset' ? 'Restaurar padrão' : r === 'back' ? 'Voltar' : ACTION_LABEL[r];
      T(ctx, label, x0, y + 18, { size: 21, font: FF.FONT_UI, weight: '700', align: 'left', color: this.row === i ? '#FFC531' : '#F3F6FF', lw: 5 });
      if (r === 'reset' || r === 'back') {
        if (this.row === i) FF.UI.slant(ctx, x0 - 20, y + 36, 260, 4, 0, '#FFC531');
        this.rects.push({ x: x0, y, w: 300, h: rh - 6, row: i, col: this.col });
        return;
      }
      for (let c = 0; c < 2; c++) {
        const bx = x0 + 310 + c * (colW + 20);
        const focused = this.row === i && this.col === c;
        const keys = b[c === 0 ? 'p1' : 'p2'][r] || [];
        const txt = this.waiting && focused ? 'Pressione uma tecla…' : keys.map(FF.Input.keyLabel).join(' / ') || '—';
        FF.UI.button(ctx, txt, bx, y, colW, rh - 8, focused, { size: 20, color: c === 0 ? '#4DF3E8' : '#FF6A78' });
        this.rects.push({ x: bx, y, w: colW, h: rh - 8, row: i, col: c });
      }
    });
    // comandos e controle
    const rx = 1130;
    T(ctx, 'Comandos especiais', rx, 160, { size: 30, align: 'left', color: '#FFC531' });
    const k1 = (a) => FF.Input.keyLabel((FF.Settings.data.bindings.p1[a] || [])[0]);
    const cmds = [
      [`${k1('grab')}  (ou U + J)`, 'Agarrão'],
      [`${k1('sec')}  (ou I + K)`, 'Especial secundário'],
      [`${k1('sup')}  (ou O + L)`, 'Especial definitivo (barra 100%)'],
      [`${k1('sp1')}  (ou ↓↘→ + soco)`, 'Especial 1 · projétil'],
      [`${k1('sp2')}  (ou →↓↘ + soco)`, 'Especial 2 · upper'],
      [`${k1('sp3')}  (ou ↓↙← + chute)`, 'Especial 3 · avanço'],
      [`${k1('sp4')}  (ou meia-lua + ataque)`, 'Especial 4 · meia-lua'],
      ['Toque duplo ← ou →', 'Dash'],
      ['Segurar trás / ↙', 'Defesa em pé / baixa'],
      ['Esc', 'Pausar'],
    ];
    cmds.forEach((c, i) => {
      T(ctx, c[0], rx, 210 + i * 46, { size: 22, font: FF.FONT_UI, weight: '700', align: 'left', color: '#F3F6FF', lw: 4 });
      T(ctx, c[1], rx + 330, 210 + i * 46, { size: 20, font: FF.FONT_UI, weight: '600', align: 'left', color: '#C9CEF5', lw: 4 });
    });
    const ps = FF.Input.padKind() !== 'xbox';
    T(ctx, ps ? 'Controle de PS4 / PS5' : 'Controle (Xbox e similares)', rx, 720, { size: 26, align: 'left', color: '#FFC531' });
    const pads = ps
      ? [
          '□ / △ / R1 = socos leve, médio, forte',
          '✕ / ○ / R2 = chutes leve, médio, forte',
          'L1 = agarrão · L2 = especial definitivo',
          'L3 = secundário · R3 = especial 1 · touchpad = especial 2',
          'Direcional ou analógico move · Options pausa',
          FF.Input.padCount() ? `Controles conectados: ${FF.Input.padCount()}` : 'Conecte por USB ou Bluetooth e aperte qualquer botão',
        ]
      : [
          'X / Y / RB = socos leve, médio, forte',
          'A / B / RT = chutes leve, médio, forte',
          'LB = agarrão · LT = especial definitivo',
          'L3 = especial secundário · R3 = especial 1',
          'Direcional ou analógico move · Start pausa',
          `Controles conectados: ${FF.Input.padCount()}`,
        ];
    pads.forEach((p, i) => T(ctx, p, rx, 770 + i * 32, { size: 20, font: FF.FONT_UI, weight: '600', align: 'left', color: '#C9CEF5', lw: 4 }));
    T(ctx, 'Enter para trocar a tecla · ←/→ muda de jogador · Esc volta', W / 2, H - 30, { size: 20, font: FF.FONT_UI, weight: '700', color: '#8C93C9', lw: 4 });
  };

  // =========================================================
  // CONFIGURAÇÕES
  // =========================================================
  S.Settings = function () {
    this.t = 0;
    this.sel = 0;
    this.rects = [];
  };
  S.Settings.prototype.items = function () {
    const s = FF.Settings.data;
    const pct = (v) => `${Math.round(v * 100)}%`;
    return [
      { key: 'music', label: `Música: ${pct(s.music)}` },
      { key: 'sfx', label: `Efeitos sonoros: ${pct(s.sfx)}` },
      { key: 'voice', label: `Falas e locutor: ${s.voice ? 'Ligado' : 'Desligado'}` },
      { key: 'shake', label: `Tremor de câmera: ${s.shake ? 'Ligado' : 'Desligado'}` },
      { key: 'graphics', label: `Gráficos: ${{ '3d': '3D (automático)', '3dmax': '3D (máximo)', '3dlite': '3D leve (PC fraco)', '2d': '2D clássico' }[s.graphics] || '3D (automático)'}` },
      { key: 'engine', label: `Motor 3D: ${s.engine === 'classic' ? 'Clássico (antigo)' : FF.R3 && FF.R3.soft ? 'Three.js (sem GPU: clássico)' : 'Three.js'}` },
      { key: 'shadows', label: `Sombras: ${s.shadows !== false ? 'Ligadas' : 'Desligadas'}` },
      { key: 'bloom', label: `Brilho nos supers: ${s.bloom !== false ? 'Ligado' : 'Desligado'}` },
      { key: 'realismo', label: `Realismo (reflexos, chuva, luz): ${s.realismo !== false ? 'Ligado' : 'Desligado'}` },
      { key: 'difficulty', label: `Dificuldade da CPU: ${{ easy: 'Fácil', normal: 'Normal', hard: 'Difícil' }[s.difficulty]}` },
      { key: 'back', label: 'Voltar' },
    ];
  };
  S.Settings.prototype.change = function (key, d) {
    const s = FF.Settings.data;
    if (key === 'music' || key === 'sfx') s[key] = U.clamp(Math.round((s[key] + d * 0.1) * 10) / 10, 0, 1);
    if (key === 'voice' || key === 'shake') s[key] = !s[key];
    if (key === 'shadows') s.shadows = s.shadows === false;
    if (key === 'bloom') s.bloom = s.bloom === false;
    if (key === 'realismo') {
      s.realismo = s.realismo === false;
      if (FF.R3) FF.R3.semRealismo = false; // religou à mão: vale mesmo depois do desligamento automático
    }
    if (key === 'engine') {
      s.engine = s.engine === 'classic' ? 'three' : 'classic';
      if (s.engine === 'three' && !(FF.R3 && FF.R3.ok && !FF.R3.soft)) FF.notify('Three.js indisponível neste navegador: a luta usa o motor clássico.', 6000);
    }
    if (key === 'graphics') {
      const o = ['3d', '3dmax', '3dlite', '2d'];
      s.graphics = o[(Math.max(0, o.indexOf(s.graphics)) + (d || 1) + o.length) % o.length];
      FF.force2D = s.graphics === '2d';
      FF.lite = s.graphics === '3dlite';
      if (s.graphics === '3dmax') FF.GL.res = 1;
      if (!FF.force2D && !FF.GL.ok) FF.notify('WebGL indisponível neste navegador: o 3D não pode ser ligado.', 6000);
    }
    if (key === 'difficulty') {
      const o = ['easy', 'normal', 'hard'];
      s.difficulty = o[(o.indexOf(s.difficulty) + d + 3) % 3];
    }
    FF.Settings.save();
    FF.Audio.applyVolumes();
    FF.Audio.sfx('ui');
  };
  S.Settings.prototype.update = function (ev) {
    this.t++;
    const items = this.items();
    const click = FF.Input.consumeClick();
    const ms = mouseSel(this.rects);
    if (ms >= 0 && FF.Input.mouse.moved) {
      this.sel = ms;
      FF.Input.mouse.moved = false;
    }
    const leave = () => {
      FF.Audio.sfx('back');
      const tt = new S.Title();
      tt.started = true;
      S.go(tt);
    };
    for (const e of ev) {
      if (e.type === 'up') this.sel = (this.sel + items.length - 1) % items.length;
      if (e.type === 'down') this.sel = (this.sel + 1) % items.length;
      if (e.type === 'left') this.change(items[this.sel].key, -1);
      if (e.type === 'right') this.change(items[this.sel].key, 1);
      if (e.type === 'ok') {
        if (items[this.sel].key === 'back') return leave();
        this.change(items[this.sel].key, 1);
      }
      if (e.type === 'back') return leave();
    }
    if (click && ms >= 0) {
      if (items[ms].key === 'back') return leave();
      this.change(items[ms].key, 1);
    }
  };
  S.Settings.prototype.render = function (ctx) {
    backdrop(ctx, this.t, 0.75);
    FF.Theme.metalText(ctx, 'Configurações', W / 2, 120, 57, { metal: 'bronze', spacing: 6 });
    // 10 opções: um pouco mais compactas para o "Voltar" não encostar na dica do rodapé
    menuList(ctx, this.items(), this.sel, W / 2 - 330, 205, 660, 62, 12, this.rects);
    T(ctx, '←/→ ajusta · Enter alterna · Esc volta', W / 2, H - 40, { size: 20, font: FF.FONT_UI, weight: '700', color: '#8C93C9', lw: 4 });
  };

  S._h = { backdrop, menuList, mouseSel, mock, drawMock, mockBatch };
  // peças de tela usadas pelas telas do modo online (15c-online)
  S.ui = { backdrop, menuList, mouseSel, roster };
  return S;
})();
