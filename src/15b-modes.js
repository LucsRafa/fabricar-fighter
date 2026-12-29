// ============================================================
// MODOS DE JOGO: escolha de arena, Torre (com o chefe Bug de
// Produção e finais), História em capítulos com regras, Cofre
// (gasta Commits) e Visual (paletas desbloqueadas no Cofre).
// ============================================================
FF.Modes = (function () {
  const S = FF.Scenes;
  const U = FF.U;
  const W = FF.W, H = FF.H;
  const T = FF.text;
  const h = S._h; // auxiliares de desenho das cenas
  const Save = FF.Save;
  const CH = () => FF.Chars;

  const toTitle = () => {
    const tt = new S.Title();
    tt.started = true;
    S.go(tt);
  };
  const hint = (ctx, s) => T(ctx, s, W / 2, H - 34, { size: 19, font: FF.FONT_UI, weight: '700', color: '#8C93C9', lw: 4 });
  const coinsTag = (ctx) => {
    T(ctx, `${Save.data.coins} Commits`, W - 60, 60, { size: 34, align: 'right', color: '#FFC531', lw: 7 });
  };
  function panel(ctx, x, y, w, hh, a, col) {
    // painéis no tema Forja; a cor pedida vira o tom da moldura/realce
    ctx.save();
    ctx.globalAlpha *= a == null ? 1 : a;
    FF.Theme.panel(ctx, x, y, w, hh, { alpha: 0.86 });
    if (col && /255,197,49|rgba\(30,60,40|#F3F0E6/.test(col)) {
      ctx.fillStyle = col.indexOf('255,197,49') >= 0 ? 'rgba(255,120,40,0.22)' : col;
      ctx.fillRect(x, y, w, hh);
    }
    ctx.restore();
  }
  // eventos de navegação comuns (teclado, controle e clique)
  function nav(ev) {
    const o = { dx: 0, dy: 0, ok: false, back: false };
    for (const e of ev) {
      if (e.type === 'left') o.dx--;
      if (e.type === 'right') o.dx++;
      if (e.type === 'up') o.dy--;
      if (e.type === 'down') o.dy++;
      if (e.type === 'ok') o.ok = true;
      if (e.type === 'back') o.back = true;
    }
    if (o.dx || o.dy) FF.Audio.sfx('ui');
    return o;
  }

  // ---------------- paletas (Visual) ----------------
  const PALETTES = [
    { id: 'pal-firma', name: 'Uniforme da Firma', cost: 60, c: { main: '#F28C28', shade: '#B4601A', light: '#FFC48A', pants: '#2C2F3A', pantsShade: '#1C1E26' } },
    { id: 'pal-sexta', name: 'Sexta Casual', cost: 60, c: { main: '#F3F0E6', shade: '#C9C3B2', light: '#FFFFFF', pants: '#5B83C2', pantsShade: '#3D5F95' } },
    { id: 'pal-plantao', name: 'Plantão Noturno', cost: 80, c: { main: '#141629', shade: '#0B0C18', light: '#7C6BFF', pants: '#232641', pantsShade: '#15172B', accent: '#7C6BFF' } },
    { id: 'pal-hack', name: 'Hackathon', cost: 80, c: { main: '#00C46A', shade: '#008548', light: '#9CFFC9', pants: '#1E1E1E', pantsShade: '#111111', accent: '#00FF88' } },
    { id: 'pal-festa', name: 'Festa da Firma', cost: 100, c: { main: '#E0218A', shade: '#99145D', light: '#FF8AC8', pants: '#3B1F5E', pantsShade: '#26133F', accent: '#FFE14D' } },
    { id: 'pal-black', name: 'Black Friday', cost: 120, c: { main: '#101010', shade: '#050505', light: '#FFD400', pants: '#101010', pantsShade: '#050505', accent: '#FFD400', shoeAccent: '#FFD400' } },
  ];
  // trajes temáticos (liberados desde o início): cores + acessórios desenhados no 2D e no 3D
  const OUTFITS = [
    { id: 'marcus-noel', char: 'marcus', name: 'Traje · Papai Noel', c: { outfit: 'noel', main: '#C8102E', shade: '#8E0B20', light: '#FFFFFF', pants: '#C8102E', pantsShade: '#8E0B20', hair: '#F4F4F6', accent: '#F4F4F6', shoe: '#17171C', shoeAccent: '#E6B422' } },
    { id: 'cigarrao-verdao', char: 'cigarrao', name: 'Traje · Papel do Verdão', c: { outfit: 'verdao', main: '#0B6B3A', shade: '#064726', light: '#FFFFFF', pants: '#0B6B3A', pantsShade: '#064726', filter: '#F3F6FF', filterShade: '#C9CEDB', shoe: '#0B6B3A', shoeAccent: '#FFFFFF' } },
    { id: 'jailson-pijama', char: 'jailson', name: 'Traje · Pijama', c: { outfit: 'pijama', main: '#8FB8F0', shade: '#5F86C4', light: '#FFFFFF', pants: '#8FB8F0', pantsShade: '#5F86C4', accent: '#FFE14D', shoe: '#F3F0E6', shoeAccent: '#8FB8F0' } },
  ];
  const BOSS_COLORS = { main: '#1B0F2E', shade: '#0C0716', light: '#FF2E6B', pants: '#22113A', pantsShade: '#140A23', accent: '#FF2E6B', shoeAccent: '#4DF3E8' };
  // cores escolhidas no Visual para um personagem (null = padrão)
  function colorsFor(id) {
    const k = Save.data.costume[id];
    if (!k || k === 'default') return null;
    if (k === 'alt') return Object.assign({}, CH()[id].alt);
    // skin 3D (liberada desde o início): o modelo .glb substitui o boneco no 3D
    if (k.indexOf('skin:') === 0) return FF.Skins && FF.Skins.DEFS[k.slice(5)] && !FF.Skins.DEFS[k.slice(5)].npc ? { model3d: k.slice(5) } : null;
    if (k.indexOf('outfit:') === 0) {
      const o = OUTFITS.find((o) => o.id === k.slice(7) && o.char === id);
      return o ? Object.assign({}, o.c) : null;
    }
    const p = PALETTES.find((p) => p.id === k);
    return p && Save.has(p.id) ? Object.assign({}, p.c) : null;
  }

  // ---------------- itens do Cofre ----------------
  const LORE = {
    andinho: 'Ficha de RH · Andinho. Contratado para "ajudar um pouco com IA". Hoje o Cladiio responde por ele em 4 reuniões simultâneas. Ninguém percebeu.',
    marcelao: 'Ficha de RH · Marcelão. Registrou o supino como horas extras. O financeiro aprovou por medo.',
    jailson: 'Ficha de RH · Jailson. Testador desde 2009. Diz que dorme "em modo de observação". Encontra bugs até sonhando.',
    cigarrao: 'Ficha de RH · Cigarrão. Ninguém sabe quando ele foi contratado: um dia alguém esqueceu um cigarro aceso na pausa e ele voltou sozinho, de crachá e falando PHP. A pausa dele tem SLA próprio, documentado e auditado.',
    marcus: 'Ficha de RH · Marcus. Vai de cadeira de escritório até a copa rolando. Recorde: 4,2 segundos.',
    tom: 'Ficha de RH · Tom. O chicote é metafórico. O prazo, infelizmente, não.',
    rodolfo: 'Ficha de RH · Rodolfo. Defende que tamboréu é reunião de alinhamento ao ar livre.',
    lucas: 'Ficha de RH · Lucas (ADM). O DEV supremo. Tem senha de root de tudo, até da cafeteira. Ninguém sabe como ele entrou na lista de lutadores: ele só digitou três letras.',
    ed: 'Ficha de RH · Ed. Analista de TI. Abre chamado no GLPI com uma mão e come biscoito com a outra. O teclado dele tem mais farelo que tecla.',
  };
  function vaultItems() {
    const items = [];
    for (const id of FF.Arena.LIST) {
      const d = FF.Arena.DEFS[id];
      if (d.unlock) items.push({ id: d.unlock, kind: 'arena', name: 'Arena · ' + d.name, desc: d.desc, cost: d.cost || 150 });
    }
    for (const p of PALETTES) items.push({ id: p.id, kind: 'pal', name: 'Visual · ' + p.name, desc: 'Paleta para qualquer lutador. Equipe na tela Visual.', cost: p.cost, pal: p });
    for (const id of CH().list) items.push({ id: 'lore-' + id, kind: 'lore', name: 'Ficha · ' + CH()[id].name, desc: LORE[id], cost: 40, char: id });
    items.push({ id: 'cheat-turbo', kind: 'cheat', name: 'Truque · Modo Turbo', desc: 'Lutas rápidas e versus rodam 25% mais rápido. Liga e desliga no Cofre.', cost: 150 });
    items.push({ id: 'cheat-meter', kind: 'cheat', name: 'Truque · Barra Cheia', desc: 'Luta rápida e versus começam com a barra de especial cheia.', cost: 150 });
    return items;
  }

  // =========================================================
  // ESCOLHA DE ARENA
  // =========================================================
  S.ArenaSelect = function (opts, back) {
    this.opts = opts;
    this.back = back;
    this.t = 0;
    this.list = FF.Arena.LIST;
    this.sel = 0;
    this.preview = new FF.Arena.State(this.list[0]);
  };
  S.ArenaSelect.prototype.open = function (id) {
    const d = FF.Arena.DEFS[id];
    return !d.unlock || Save.has(d.unlock);
  };
  S.ArenaSelect.prototype.update = function (ev) {
    this.t++;
    const n = nav(ev);
    const click = FF.Input.consumeClick();
    if (n.back) {
      FF.Audio.sfx('back');
      return S.go(new S.Select(this.opts.mode));
    }
    const len = this.list.length + 1; // + aleatória
    if (n.dx || n.dy) {
      this.sel = (this.sel + (n.dx || n.dy) + len) % len;
      if (this.sel < this.list.length) this.preview = new FF.Arena.State(this.list[this.sel]);
    }
    if (n.ok || click) {
      let id = this.list[this.sel];
      if (this.sel === this.list.length) id = U.choice(this.list.filter((a) => this.open(a)));
      if (!this.open(id)) {
        FF.Audio.sfx('back');
        FF.notify('Arena trancada: compre no Cofre com Commits.', 2500);
        return;
      }
      FF.Audio.sfx('ok');
      S.go(new S.Versus(Object.assign({}, this.opts, { arena: id })));
    }
  };
  S.ArenaSelect.prototype.render = function (ctx) {
    const rnd = this.sel === this.list.length;
    if (!rnd && FF.GL.ok && !FF.force2D && !FF.lite) {
      const st = this.preview;
      st.reset(this.t * 0.004);
      const cam = { x: FF.STAGE_W / 2, zoom: 0.62, sx: 0, sy: 60 };
      FF.GL.drawArena(ctx, st.items(), st.view(cam), st.proj(cam, 0, 60), st.def.clear, this.t);
      ctx.fillStyle = 'rgba(10,8,30,0.35)';
      ctx.fillRect(0, 0, W, H);
    } else h.backdrop(ctx, this.t, 0.7);
    FF.Theme.metalText(ctx, 'Escolha a arena', W / 2, 100, 57, { metal: 'bronze', spacing: 6 });
    coinsTag(ctx);
    const id = this.list[this.sel];
    const d = rnd ? null : FF.Arena.DEFS[id];
    const open = rnd || this.open(id);
    panel(ctx, W / 2 - 520, 650, 1040, 300);
    T(ctx, `◀  ${rnd ? 'Arena aleatória' : d.name}  ▶`, W / 2, 705, { size: 48, color: open ? '#F3F6FF' : '#8C93C9' });
    if (rnd) T(ctx, 'Sorteia entre as arenas liberadas.', W / 2, 770, { size: 26, font: FF.FONT_UI, weight: '700', color: '#C9CEF5', lw: 5 });
    else {
      T(ctx, d.desc, W / 2, 765, { size: 25, font: FF.FONT_UI, weight: '700', color: '#C9CEF5', lw: 5 });
      const hz = d.hazards.map((z) => z.name).join('  ·  ');
      T(ctx, 'Perigos: ' + hz, W / 2, 815, { size: 24, font: FF.FONT_UI, weight: '700', color: '#FF8A78', lw: 5 });
      if (!open) T(ctx, `TRANCADA · ${d.cost || 150} Commits no Cofre`, W / 2, 880, { size: 30, color: '#E8323C', lw: 6 });
      else T(ctx, 'Arremesse o rival contra um perigo para causar dano extra', W / 2, 880, { size: 22, font: FF.FONT_UI, weight: '700', color: '#8C93C9', lw: 4 });
    }
    hint(ctx, '←/→ escolhe · Enter confirma · Esc volta');
  };

  // =========================================================
  // TORRE
  // =========================================================
  const ENDINGS = {
    andinho: 'Com o Bug de Produção formatado, o Andinho entregou o Cladiio para a diretoria. Em uma semana a IA virou gerente dele. O Andinho diz que foi tudo planejado.',
    marcelao: 'O Marcelão derrotou o bug no braço e foi promovido a "Arquiteto de Força". Ninguém sabe o que o cargo faz. Ninguém tem coragem de perguntar.',
    jailson: 'O Jailson reprovou o Bug de Produção em homologação, acordou e percebeu que tinha testado tudo dormindo. Foi o melhor ciclo de testes da história da fábrica.',
    cigarrao: 'O Cigarrão voltou da última pausa e o bug tinha sumido. Ele afirma que a fumaça foi a solução. A brigada de incêndio do prédio prefere não comentar.',
    marcus: 'O Marcus atropelou o bug com a cadeira e seguiu rolando até a copa. O corredor foi renomeado em sua homenagem: Via Expressa Marcus.',
    tom: 'O Tom cumpriu o prazo, desligou o bug e marcou uma retrospectiva para discutir por que o bug existia. A reunião ainda está acontecendo.',
    rodolfo: 'O Rodolfo sacou o bug para fora do servidor. A diretoria aprovou o tamboréu como reunião oficial de sexta-feira.',
    lucas: 'O Lucas nem lutou contra o Bug de Produção: deu um sudo, revogou o acesso dele e foi almoçar. O bug está até hoje chorando no servidor.',
    ed: 'O Ed abriu um chamado contra o Bug de Produção e o robô GLPI resolveu no primeiro atendimento. O SLA nunca esteve tão bom. O pacote de biscoito acabou.',
  };
  function towerLadder(p1) {
    const others = CH().list.filter((id) => id !== p1);
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [others[i], others[j]] = [others[j], others[i]];
    }
    const arenas = FF.Arena.LIST;
    const lv = ['easy', 'easy', 'normal', 'normal', 'normal', 'hard'];
    const ladder = others.map((id, i) => ({ id, arena: arenas[i % arenas.length], level: lv[i] }));
    ladder.push({ id: p1, arena: 'servidor', level: 'hard', boss: true });
    return ladder;
  }
  S.Tower = function (state) {
    this.st = state;
    this.t = 0;
  };
  S.Tower.prototype.enter = function () {
    FF.Audio.playMusic('menu');
  };
  S.Tower.prototype.fight = function () {
    const st = this.st, step = st.ladder[st.idx];
    const opts = {
      mode: 'cpu',
      p1: st.p1,
      p2: step.id,
      arena: step.arena,
      difficulty: step.level,
      colors1: colorsFor(st.p1),
      tower: true,
      onDone: (w, B) => {
        if (w === 0) {
          Save.addCoins(25);
          st.earned += 25 + ((B.finishResult && B.finishResult.coins) || 0);
          st.idx++;
          if (st.idx >= st.ladder.length) {
            st.earned += 200;
            Save.addCoins(200);
            Save.data.tower[st.p1] = true;
            Save.save();
            return S.go(new S.Ending(st));
          }
          st.msg = 'Próximo adversário';
        } else {
          st.continues++;
          st.msg = 'Derrota. Tente de novo (o andar não muda).';
        }
        S.go(new S.Tower(st));
      },
    };
    if (step.boss) {
      opts.boss = { name: 'BUG DE PRODUÇÃO', hp: 150 };
      opts.colors2 = BOSS_COLORS;
      opts.p2 = st.p1;
    }
    S.go(new S.Versus(opts));
  };
  S.Tower.prototype.update = function (ev) {
    this.t++;
    const n = nav(ev);
    const click = FF.Input.consumeClick();
    if (n.back) {
      FF.Audio.sfx('back');
      return toTitle();
    }
    if ((n.ok || click) && this.t > 20) {
      FF.Audio.sfx('ok');
      this.fight();
    }
  };
  S.Tower.prototype.render = function (ctx) {
    h.backdrop(ctx, this.t, 0.78);
    const st = this.st;
    FF.Theme.metalText(ctx, 'TORRE DA FÁBRICA', W / 2, 90, 55, { metal: 'bronze', spacing: 6 });
    coinsTag(ctx);
    T(ctx, `${CH()[st.p1].name} · andar ${st.idx + 1} de ${st.ladder.length}`, W / 2, 150, { size: 28, font: FF.FONT_UI, weight: '700', color: '#C9CEF5', lw: 5 });
    const n = st.ladder.length;
    const cw = 190, gap = 18, x0 = W / 2 - (n * cw + (n - 1) * gap) / 2;
    h.mockBatch(ctx, () => st.ladder.forEach((s, i) => {
      const x = x0 + i * (cw + gap);
      const y = 520 - i * 40;
      const cur = i === st.idx, done = i < st.idx;
      panel(ctx, x, y, cw, 300, 1, cur ? 'rgba(255,197,49,0.25)' : done ? 'rgba(30,60,40,0.75)' : 'rgba(18,22,58,0.82)');
      if (!s.m) s.m = h.mock(s.id, 'idle', -1, false);
      s.m.colors = s.boss ? BOSS_COLORS : null;
      s.m.frameCount = this.t;
      ctx.save();
      if (s.boss && !done) ctx.globalAlpha = 0.6 + 0.4 * Math.abs(Math.sin(this.t * 0.2));
      h.drawMock(ctx, s.m, x + cw / 2, y + 250, 0.62, done ? 0.45 : 1);
      ctx.restore();
      const name = s.boss ? 'BUG DE PRODUÇÃO' : CH()[s.id].name;
      T(ctx, name, x + cw / 2, y + 278, { size: s.boss ? 17 : 22, font: FF.FONT_UI, weight: '800', color: s.boss ? '#FF2E6B' : '#F3F6FF', lw: 4 });
      if (done) T(ctx, '✔', x + cw / 2, y + 40, { size: 40, color: '#7CFF8A' });
      if (cur && Math.floor(this.t / 20) % 2 === 0) T(ctx, '▼', x + cw / 2, y - 26, { size: 34, color: '#FFC531' });
    }));
    const step = st.ladder[st.idx];
    const lvl = { easy: 'Fácil', normal: 'Normal', hard: 'Difícil' }[step.level];
    T(ctx, st.msg || 'Seis lutas e o chefe no topo. Chegue lá.', W / 2, 920, { size: 30, font: FF.FONT_UI, weight: '700', color: '#F3F6FF', lw: 6 });
    T(ctx, `Arena: ${FF.Arena.DEFS[step.arena].name} · CPU ${lvl} · ${st.earned} Commits ganhos na subida`, W / 2, 970, { size: 22, font: FF.FONT_UI, weight: '700', color: '#8C93C9', lw: 4 });
    hint(ctx, 'Enter luta · Esc desiste');
  };
  S.Ending = function (st) {
    this.st = st;
    this.t = 0;
    this.m = h.mock(st.p1, 'win', 1);
  };
  S.Ending.prototype.enter = function () {
    FF.Audio.playMusic('victory');
    FF.Audio.sfx('stinger');
  };
  S.Ending.prototype.update = function (ev) {
    this.t++;
    this.m.frameCount++;
    this.m.stateFrame++;
    const n = nav(ev);
    if ((n.ok || n.back || FF.Input.consumeClick()) && this.t > 60) toTitle();
  };
  S.Ending.prototype.render = function (ctx) {
    h.backdrop(ctx, this.t, 0.8);
    const def = CH()[this.st.p1];
    h.drawMock(ctx, this.m, 420, 1000, 1.8, 1);
    FF.Theme.metalText(ctx, 'TORRE CONCLUÍDA', 1240, 140, 76, { metal: 'fire', spacing: 6 });
    T(ctx, `Final de ${def.name}`, 1240, 230, { size: 44, color: def.look.nameColor });
    const words = ENDINGS[this.st.p1].split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).length > 46) {
        lines.push(cur);
        cur = w;
      } else cur = cur ? cur + ' ' + w : w;
    }
    lines.push(cur);
    const shown = Math.floor(this.t / 2);
    let used = 0;
    lines.forEach((l, i) => {
      const part = l.slice(0, Math.max(0, shown - used));
      used += l.length;
      T(ctx, part, 820, 330 + i * 52, { size: 30, font: FF.FONT_UI, weight: '700', color: '#F3F6FF', align: 'left', lw: 6 });
    });
    T(ctx, `+${this.st.earned} Commits na subida · continues usados: ${this.st.continues}`, 1240, 860, { size: 28, color: '#FFC531', lw: 6 });
    if (this.t > 60) hint(ctx, 'Enter volta ao menu');
  };

  // =========================================================
  // HISTÓRIA: "A Sprint Infinita"
  // =========================================================
  const N = 'narr';
  const CHAPTERS = [
    {
      title: 'Cap. 1 · Segunda-feira, 8h02', p1: 'andinho', p2: 'cigarrao', arena: 'fabrica',
      intro: [[N, 'O deploy de sexta quebrou tudo. O painel de produção pisca vermelho e o café acabou.'], ['cigarrao', 'Não fui eu. Eu estava na pausa.'], ['andinho', 'Cladiio, analisa o log... ele disse que foi você.']],
      outro: [['cigarrao', 'Tá bom, fui eu. Mas o bug que apareceu depois não é meu.'], [N, 'No log, uma linha estranha: "processo BUG_PROD replicando".']],
    },
    {
      title: 'Cap. 2 · Pré-treino no café', p1: 'marcelao', p2: 'marcus', arena: 'fabrica', rules: { p1Meter: 100 }, rule: 'Marcelão começa com a barra cheia',
      intro: [['marcelao', 'Tomei três cafés. Hoje eu entrego o sprint inteiro sozinho.'], ['marcus', 'Antes você vai ter que me pegar.']],
      outro: [['marcus', 'O bug derrubou a cadeira e eu rolei pela escada!'], ['marcelao', 'Então ele está no prédio. Vamos caçar.']],
    },
    {
      title: 'Cap. 3 · Prazo apertado', p1: 'jailson', p2: 'tom', arena: 'servidor', timeLimit: 45, rule: 'Cada round dura só 45 segundos',
      intro: [['tom', 'Jailson, quero esse teste aprovado em 45 segundos.'], ['jailson', 'Eu testo melhor dormindo. Mas tudo bem.']],
      outro: [['jailson', 'Achei: o bug está na sala de servidores, copiando a gente.'], ['tom', 'Copiando? Ele vai bater meta antes de mim?']],
    },
    {
      title: 'Cap. 4 · Reunião na praia', p1: 'cigarrao', p2: 'rodolfo', arena: 'praia', rules: { p2HpMul: 1.3 }, rule: 'Rodolfo tem 30% a mais de vida',
      intro: [['rodolfo', 'Alinhamento ao ar livre. Quem perder no tamboréu faz o deploy.'], ['cigarrao', 'Deixa eu só acender uma pausa antes.']],
      outro: [['rodolfo', 'Beleza, você ganhou. O deploy é meu... e o bug apareceu nele de novo.'], [N, 'O Bug de Produção agora usa a cara de quem fez o último commit.']],
    },
    {
      title: 'Cap. 5 · Plantão de madrugada', p1: 'marcus', p2: 'jailson', arena: 'servidor', rules: { p1HpMul: 0.7 }, rule: 'Marcus luta cansado: 30% menos vida',
      intro: [[N, '3h da manhã. Só o Marcus e o Jailson ficaram no plantão.'], ['jailson', 'Zzz... reprovado... zzz.'], ['marcus', 'Ele está lutando dormindo de novo.']],
      outro: [['jailson', 'Acordei. Tive um sonho com a origem do bug: foi um push direto na main.']],
    },
    {
      title: 'Cap. 6 · A culpa é da IA?', p1: 'tom', p2: 'andinho', arena: 'fabrica', rules: { p2Meter: 100 }, rule: 'Andinho começa com a barra cheia',
      intro: [['tom', 'Andinho, foi o seu Cladiio que fez o push na main?'], ['andinho', 'O Cladiio só faz o que eu peço... na maioria das vezes.']],
      outro: [['andinho', 'Tá, foi o Cladiio. Mas ele fez o push porque alguém aprovou sem revisar.'], ['tom', 'Quem aprovou...?']],
    },
    {
      title: 'Cap. 7 · Code review final', p1: 'rodolfo', p2: 'marcelao', arena: 'praia',
      intro: [['marcelao', 'Eu aprovei. O PR tinha 4.000 linhas, eu li o título.'], ['rodolfo', 'Então vai aprender a revisar no saque.']],
      outro: [[N, 'Todos se reúnem na sala de servidores. O Bug de Produção já tomou a forma do Andinho.']],
    },
    {
      title: 'Final · Bug de Produção', p1: 'andinho', p2: 'andinho', arena: 'servidor', boss: true, rule: 'Chefe: cópia corrompida com 150 de vida',
      intro: [['andinho', 'Então é isso. Um bug com a minha cara.'], [N, 'O Bug de Produção ri em loop: "funciona na minha máquina".']],
      outro: [['andinho', 'Rollback feito. Produção verde.'], [N, 'A equipe comemora. Na tela, um novo alerta: "segunda-feira, 8h02". Fim... por enquanto.']],
    },
  ];
  S.Dialogue = function (title, lines, next) {
    this.title = title;
    this.lines = lines;
    this.next = next;
    this.i = 0;
    this.t = 0;
    this.mocks = {};
  };
  S.Dialogue.prototype.update = function (ev) {
    this.t++;
    const n = nav(ev);
    const click = FF.Input.consumeClick();
    if (n.back) return this.next();
    if ((n.ok || click) && this.t > 12) {
      const len = this.lines[this.i][1].length;
      if (this.t < len + 12) this.t = len + 12; // termina de escrever
      else {
        this.i++;
        this.t = 0;
        FF.Audio.sfx('ui');
        if (this.i >= this.lines.length) this.next();
      }
    }
  };
  S.Dialogue.prototype.render = function (ctx) {
    h.backdrop(ctx, this.i * 200 + this.t, 0.78);
    FF.Theme.metalText(ctx, this.title, W / 2, 90, 46, { metal: 'bronze', spacing: 4 });
    const ln = this.lines[Math.min(this.i, this.lines.length - 1)];
    const who = ln[0];
    if (who !== N) {
      if (!this.mocks[who]) this.mocks[who] = h.mock(who, 'idle', 1);
      const m = this.mocks[who];
      m.frameCount++;
      h.drawMock(ctx, m, 360, 820, 1.5, 1);
    }
    panel(ctx, 640, 520, 1180, 300);
    const name = who === N ? 'Narrador' : CH()[who].name;
    T(ctx, name, 690, 570, { size: 36, align: 'left', color: who === N ? '#C9CEF5' : CH()[who].look.nameColor });
    const txt = ln[1].slice(0, Math.floor(this.t * 1.2));
    const words = txt.split(' ');
    let line = '', y = 640;
    for (const w of words) {
      if ((line + ' ' + w).length > 52) {
        T(ctx, line, 690, y, { size: 30, font: FF.FONT_UI, weight: '700', align: 'left', color: '#F3F6FF', lw: 5 });
        line = w;
        y += 46;
      } else line = line ? line + ' ' + w : w;
    }
    T(ctx, line, 690, y, { size: 30, font: FF.FONT_UI, weight: '700', align: 'left', color: '#F3F6FF', lw: 5 });
    hint(ctx, 'Enter avança · Esc pula');
  };
  S.Story = function (msg) {
    this.t = 0;
    this.sel = Math.min(Save.data.story, CHAPTERS.length - 1);
    this.msg = msg || '';
    this.rects = [];
  };
  S.Story.prototype.enter = function () {
    FF.Audio.playMusic('menu');
  };
  S.Story.prototype.play = function (i) {
    const c = CHAPTERS[i];
    const opts = { mode: 'cpu', p1: c.p1, p2: c.p2, arena: c.arena, difficulty: FF.Settings.data.difficulty, rules: c.rules || {}, timeLimit: c.timeLimit || 0, colors1: colorsFor(c.p1), story: true };
    if (c.boss) {
      opts.boss = { name: 'BUG DE PRODUÇÃO', hp: 150 };
      opts.colors2 = BOSS_COLORS;
    }
    opts.onDone = (w) => {
      if (w === 0) {
        const first = Save.data.story <= i;
        if (first) {
          Save.data.story = i + 1;
          Save.addCoins(60);
          if (i === CHAPTERS.length - 1) Save.addCoins(250);
        }
        Save.save();
        S.go(new S.Dialogue(c.title, c.outro, () => S.go(new S.Story(first ? `Capítulo concluído · +${i === CHAPTERS.length - 1 ? 310 : 60} Commits` : 'Capítulo concluído'))));
      } else S.go(new S.Story('Derrota. O capítulo continua disponível.'));
    };
    S.go(new S.Dialogue(c.title, c.intro, () => S.go(new S.Versus(opts))));
  };
  S.Story.prototype.update = function (ev) {
    this.t++;
    const n = nav(ev);
    const click = FF.Input.consumeClick();
    const max = Math.min(Save.data.story, CHAPTERS.length - 1);
    const ms = h.mouseSel(this.rects);
    if (ms >= 0 && FF.Input.mouse.moved) {
      this.sel = ms;
      FF.Input.mouse.moved = false;
    }
    if (n.back) {
      FF.Audio.sfx('back');
      return toTitle();
    }
    if (n.dy) this.sel = (this.sel + n.dy + CHAPTERS.length) % CHAPTERS.length;
    if (n.ok || (click && ms >= 0)) {
      if (this.sel > max) {
        FF.Audio.sfx('back');
        this.msg = 'Termine o capítulo anterior primeiro.';
        return;
      }
      FF.Audio.sfx('ok');
      this.play(this.sel);
    }
  };
  S.Story.prototype.render = function (ctx) {
    h.backdrop(ctx, this.t, 0.78);
    FF.Theme.metalText(ctx, 'HISTÓRIA · A SPRINT INFINITA', W / 2, 90, 50, { metal: 'bronze', spacing: 6 });
    coinsTag(ctx);
    const max = Math.min(Save.data.story, CHAPTERS.length - 1);
    const items = CHAPTERS.map((c, i) => ({ label: c.title + (i > max ? '  (trancado)' : i < Save.data.story ? '  ✓' : ''), size: 26 }));
    h.menuList(ctx, items, this.sel, 120, 170, 760, 76, 22, this.rects);
    const c = CHAPTERS[this.sel];
    panel(ctx, 960, 200, 860, 600);
    if (this.sel > max) T(ctx, 'Trancado', 1390, 480, { size: 60, color: '#8C93C9' });
    else {
      const m = (this._m && this._m.id === c.p1) ? this._m : (this._m = h.mock(c.p1, 'idle', 1));
      m.frameCount = this.t;
      const o = (this._o && this._o.id === c.p2) ? this._o : (this._o = h.mock(c.p2, 'idle', -1));
      o.colors = c.boss ? BOSS_COLORS : null;
      o.frameCount = this.t;
      h.mockBatch(ctx, () => {
        h.drawMock(ctx, m, 1180, 720, 1.05, 1);
        h.drawMock(ctx, o, 1600, 720, 1.05, 1);
      });
      T(ctx, 'VS', 1390, 520, { size: 70, color: '#E8323C' });
      T(ctx, `${CH()[c.p1].name}  ×  ${c.boss ? 'BUG DE PRODUÇÃO' : CH()[c.p2].name}`, 1390, 250, { size: 32, font: FF.FONT_UI, weight: '800', color: '#F3F6FF', lw: 5 });
      T(ctx, 'Arena: ' + FF.Arena.DEFS[c.arena].name, 1390, 296, { size: 24, font: FF.FONT_UI, weight: '700', color: '#C9CEF5', lw: 4 });
      if (c.rule) T(ctx, 'Regra: ' + c.rule, 1390, 770, { size: 24, font: FF.FONT_UI, weight: '800', color: '#FFC531', lw: 5 });
    }
    if (this.msg) T(ctx, this.msg, W / 2, 900, { size: 28, font: FF.FONT_UI, weight: '700', color: '#7CFF8A', lw: 6 });
    hint(ctx, '↑/↓ escolhe · Enter joga · Esc volta');
  };

  // =========================================================
  // COFRE
  // =========================================================
  S.Vault = function () {
    this.t = 0;
    this.sel = 0;
    this.items = vaultItems();
    this.msg = '';
    this.reading = null;
    this.rects = [];
  };
  S.Vault.prototype.enter = function () {
    FF.Audio.playMusic('menu');
  };
  S.Vault.prototype.update = function (ev) {
    this.t++;
    const n = nav(ev);
    const click = FF.Input.consumeClick();
    if (this.reading) {
      if (n.ok || n.back || click) this.reading = null;
      return;
    }
    if (n.back) {
      FF.Audio.sfx('back');
      return toTitle();
    }
    const cols = 4, len = this.items.length;
    if (n.dx) this.sel = (this.sel + n.dx + len) % len;
    if (n.dy) this.sel = (this.sel + n.dy * cols + len) % len;
    const m = FF.Input.mouse;
    let hit = -1;
    for (const r of this.rects) if (FF.UI.inside(m.x, m.y, r.x, r.y, r.w, r.h)) hit = r.i;
    if (hit >= 0 && m.moved) {
      this.sel = hit;
      m.moved = false;
    }
    if (n.ok || (click && hit >= 0)) this.act(this.items[this.sel]);
  };
  S.Vault.prototype.act = function (it) {
    if (Save.has(it.id)) {
      if (it.kind === 'lore') this.reading = it;
      else if (it.kind === 'cheat') {
        Save.data.cheats = Save.data.cheats || {};
        Save.data.cheats[it.id] = !Save.data.cheats[it.id];
        Save.save();
        this.msg = `${it.name}: ${Save.data.cheats[it.id] ? 'ligado' : 'desligado'}`;
      } else this.msg = it.kind === 'pal' ? 'Já é seu. Equipe na tela Visual.' : 'Já liberada.';
      FF.Audio.sfx('ui');
      return;
    }
    if (Save.data.coins < it.cost) {
      FF.Audio.sfx('back');
      this.msg = `Faltam ${it.cost - Save.data.coins} Commits. Ganhe lutando e fechando sprints.`;
      return;
    }
    Save.addCoins(-it.cost);
    Save.unlock(it.id);
    if (it.kind === 'cheat') {
      Save.data.cheats = Save.data.cheats || {};
      Save.data.cheats[it.id] = true;
      Save.save();
    }
    FF.Audio.sfx('ready');
    this.msg = 'Desbloqueado: ' + it.name;
    if (it.kind === 'lore') this.reading = it;
  };
  S.Vault.prototype.render = function (ctx) {
    h.backdrop(ctx, this.t, 0.82);
    FF.Theme.metalText(ctx, 'COFRE', W / 2, 80, 57, { metal: 'bronze', spacing: 6 });
    coinsTag(ctx);
    this.rects.length = 0;
    const cols = 4, cw = 420, ch = 112, gx = 22, gy = 16, x0 = W / 2 - (cols * cw + (cols - 1) * gx) / 2, y0 = 140;
    this.items.forEach((it, i) => {
      const x = x0 + (i % cols) * (cw + gx), y = y0 + Math.floor(i / cols) * (ch + gy);
      const own = Save.has(it.id), sel = i === this.sel;
      panel(ctx, x, y, cw, ch, 1, sel ? 'rgba(255,197,49,0.28)' : own ? 'rgba(24,60,44,0.8)' : 'rgba(18,22,58,0.82)');
      if (sel) {
        ctx.save();
        ctx.strokeStyle = '#FFC531';
        ctx.lineWidth = 4;
        ctx.strokeRect(x + 2, y + 2, cw - 4, ch - 4);
        ctx.restore();
      }
      if (it.kind === 'pal') {
        ['main', 'light', 'pants'].forEach((k, j) => {
          ctx.fillStyle = it.pal.c[k];
          ctx.fillRect(x + 16 + j * 26, y + 70, 22, 22);
        });
      }
      T(ctx, it.name, x + 16, y + 34, { size: 21, font: FF.FONT_UI, weight: '800', align: 'left', color: '#F3F6FF', lw: 4 });
      const on = it.kind === 'cheat' && Save.data.cheats && Save.data.cheats[it.id];
      const tag = own ? (it.kind === 'cheat' ? (on ? 'LIGADO' : 'DESLIGADO') : it.kind === 'lore' ? 'LER' : 'SEU') : `${it.cost} Commits`;
      T(ctx, tag, x + cw - 16, y + 84, { size: 22, align: 'right', color: own ? '#7CFF8A' : Save.data.coins >= it.cost ? '#FFC531' : '#8C93C9', lw: 4 });
      this.rects.push({ x, y, w: cw, h: ch, i });
    });
    const it = this.items[this.sel];
    T(ctx, it.kind === 'lore' && !Save.has(it.id) ? 'Uma ficha confidencial do RH. Compre para ler.' : it.desc, W / 2, 940, { size: 24, font: FF.FONT_UI, weight: '700', color: '#C9CEF5', lw: 5 });
    if (this.msg) T(ctx, this.msg, W / 2, 990, { size: 26, font: FF.FONT_UI, weight: '800', color: '#7CFF8A', lw: 5 });
    hint(ctx, 'Setas escolhem · Enter compra ou usa · Esc volta');
    if (this.reading) {
      ctx.fillStyle = 'rgba(8,6,24,0.86)';
      ctx.fillRect(0, 0, W, H);
      panel(ctx, W / 2 - 600, 260, 1200, 520, 1, '#F3F0E6');
      T(ctx, 'CONFIDENCIAL', W / 2, 320, { size: 40, color: '#E8323C', lw: 0 });
      const words = this.reading.desc.split(' ');
      let line = '', y = 410;
      for (const w of words) {
        if ((line + ' ' + w).length > 56) {
          T(ctx, line, W / 2, y, { size: 30, font: FF.FONT_UI, weight: '700', color: '#1A1033', lw: 0 });
          line = w;
          y += 48;
        } else line = line ? line + ' ' + w : w;
      }
      T(ctx, line, W / 2, y, { size: 30, font: FF.FONT_UI, weight: '700', color: '#1A1033', lw: 0 });
    }
  };

  // =========================================================
  // VISUAL (paletas por personagem)
  // =========================================================
  S.Wardrobe = function () {
    this.t = 0;
    this.ci = 0;
    this.m = null;
  };
  S.Wardrobe.prototype.options = function (id) {
    const skins = id && FF.Skins ? FF.Skins.forChar(id).map((k) => ({ id: 'skin:' + k.id, name: 'Skin 3D · ' + k.name, skin: true })) : [];
    const outfits = OUTFITS.filter((o) => o.char === id).map((o) => ({ id: 'outfit:' + o.id, name: o.name }));
    return [{ id: 'default', name: 'Padrão' }, { id: 'alt', name: 'Alternativo' }].concat(skins, outfits, PALETTES.filter((p) => Save.has(p.id)));
  };
  S.Wardrobe.prototype.update = function (ev) {
    this.t++;
    const n = nav(ev);
    FF.Input.consumeClick();
    if (n.back || n.ok) {
      FF.Audio.sfx(n.ok ? 'ok' : 'back');
      return toTitle();
    }
    const list = CH().list;
    if (n.dx) this.ci = (this.ci + n.dx + list.length) % list.length;
    if (n.dy) {
      const id = list[this.ci];
      const opts = this.options(id);
      let k = opts.findIndex((o) => o.id === (Save.data.costume[id] || 'default'));
      k = (Math.max(0, k) + n.dy + opts.length) % opts.length;
      Save.data.costume[id] = opts[k].id;
      Save.save();
    }
  };
  S.Wardrobe.prototype.render = function (ctx) {
    h.backdrop(ctx, this.t, 0.8);
    FF.Theme.metalText(ctx, 'VISUAL', W / 2, 90, 57, { metal: 'bronze', spacing: 6 });
    coinsTag(ctx);
    const id = CH().list[this.ci];
    if (!this.m || this.m.id !== id) this.m = h.mock(id, 'idle', 1);
    this.m.frameCount = this.t;
    this.m.colors = colorsFor(id);
    this.m.altColor = false;
    h.drawMock(ctx, this.m, W / 2, 900, 1.9, 1);
    T(ctx, `◀  ${CH()[id].name}  ▶`, W / 2, 180, { size: 50, color: CH()[id].look.nameColor });
    const opts = this.options(id);
    const cur = Save.data.costume[id] || 'default';
    opts.forEach((o, i) => {
      const on = o.id === cur;
      T(ctx, (on ? '▶ ' : '') + o.name, 1460, 320 + i * 52, { size: 28, font: FF.FONT_UI, weight: '800', align: 'left', color: on ? '#FFC531' : '#C9CEF5', lw: 5 });
    });
    const locked = PALETTES.length - opts.filter((o) => PALETTES.some((p) => p.id === o.id)).length;
    if (locked > 0) T(ctx, `${locked} paleta(s) à venda no Cofre`, 1460, 340 + opts.length * 52, { size: 22, font: FF.FONT_UI, weight: '700', align: 'left', color: '#8C93C9', lw: 4 });
    hint(ctx, '←/→ personagem · ↑/↓ paleta · Enter ou Esc volta (salva sozinho)');
  };

  return { PALETTES, OUTFITS, CHAPTERS, colorsFor, towerLadder, BOSS_COLORS };
})();
