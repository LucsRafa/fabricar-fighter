// ============================================================
// TELAS DO MODO ONLINE (v1)
// Menu → Online → Criar sala (código + copiar) / Entrar com código
// → sala (espera, ping) → seleção simultânea → luta em lockstep.
// O anfitrião é o P1 e escolhe arena e rounds; a semente e o atraso
// de entrada vão juntos no "start", antes do FIGHT.
// ============================================================
(function () {
  const S = FF.Scenes;
  const U = FF.U;
  const W = FF.W, H = FF.H;
  const T = FF.text;
  const { backdrop, menuList, mouseSel } = S.ui;
  const C = () => FF.Theme.C;

  // configurações do online guardadas junto das outras (atraso de entrada e TURN)
  const cfg = () => {
    const d = FF.Settings.data;
    if (d.netDelay == null) d.netDelay = FF.Net.ATRASO;
    return d;
  };
  function voltarMenu() {
    FF.Audio.hush();
    S.go(new S.Online());
  }
  function aviso(ctx, titulo, texto, cor) {
    ctx.fillStyle = 'rgba(8,6,20,0.82)';
    ctx.fillRect(0, 0, W, H);
    FF.Theme.panel(ctx, W / 2 - 560, H / 2 - 170, 1120, 340);
    FF.Theme.metalText(ctx, titulo, W / 2, H / 2 - 70, 60, { metal: cor || 'fire', spacing: 6 });
    linhas(ctx, texto, W / 2, H / 2 + 10, 980, 28, '#F3F6FF');
    T(ctx, 'Enter ou Esc para voltar ao menu', W / 2, H / 2 + 130, { size: 20, font: FF.FONT_T, weight: '700', color: C().ash, lw: 4 });
  }
  // texto quebrado em linhas
  function linhas(ctx, txt, x, y, maxW, size, color) {
    ctx.save();
    ctx.font = `700 ${size}px ${FF.FONT_UI}`;
    const out = [];
    let cur = '';
    for (const w of String(txt).split(' ')) {
      const t = cur ? cur + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && cur) {
        out.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) out.push(cur);
    ctx.restore();
    out.forEach((l, i) => T(ctx, l, x, y + i * (size + 10), { size, font: FF.FONT_UI, weight: '700', color, lw: 5 }));
  }
  function cantoRede(ctx, sala, extra) {
    const txt = `${sala.codigo}  ·  ping ${sala.ping || '—'} ms  ·  atraso ${sala.lock ? sala.lock.delay : cfg().netDelay}${extra || ''}`;
    ctx.save();
    ctx.font = `700 18px ${FF.FONT_UI}`;
    const w = ctx.measureText(txt).width + 24;
    ctx.fillStyle = 'rgba(10,8,28,0.7)';
    ctx.fillRect(W - w - 16, H - 44, w, 32);
    ctx.restore();
    T(ctx, txt, W - 28, H - 27, { size: 18, font: FF.FONT_UI, weight: '700', align: 'right', color: sala.ping > 150 ? '#FFC531' : '#9BE7E0', lw: 0 });
  }

  // =========================================================
  // MENU ONLINE: criar sala, entrar com código, atraso, TURN
  // =========================================================
  S.Online = function () {
    this.sel = 0;
    this.rects = [];
    this.t = 0;
    this.digitando = false;
    this.codigo = '';
    this.onPaste = null;
  };
  S.Online.prototype.items = function () {
    const d = cfg();
    const turn = d.turn && d.turn.url ? 'configurado' : 'nenhum';
    return [
      { label: 'Criar sala', act: 'criar' },
      { label: 'Entrar com código', act: 'entrar' },
      { label: `◀  Atraso de entrada: ${d.netDelay} quadros  ▶`, act: 'atraso', size: 26, color: '#4DF3E8' },
      { label: `Servidor TURN: ${turn}`, act: 'turn', size: 26 },
      { label: 'Voltar', act: 'back' },
    ];
  };
  S.Online.prototype.update = function (ev) {
    this.t++;
    if (this.digitando) return this.updateCodigo(ev);
    const items = this.items();
    const ms = mouseSel(this.rects);
    if (ms >= 0 && FF.Input.mouse.moved) {
      this.sel = ms;
      FF.Input.mouse.moved = false;
    }
    let act = null;
    for (const e of ev) {
      if (e.type === 'up') { this.sel = (this.sel + items.length - 1) % items.length; FF.Audio.sfx('ui'); }
      if (e.type === 'down') { this.sel = (this.sel + 1) % items.length; FF.Audio.sfx('ui'); }
      if ((e.type === 'left' || e.type === 'right') && items[this.sel].act === 'atraso') this.atraso(e.type === 'left' ? -1 : 1);
      if (e.type === 'ok') act = items[this.sel].act;
      if (e.type === 'back') act = 'back';
    }
    if (FF.Input.consumeClick() && ms >= 0) act = items[ms].act;
    if (!act) return;
    FF.Audio.sfx(act === 'back' ? 'back' : 'ok');
    switch (act) {
      case 'criar': {
        const sala = new FF.Net.Sala();
        sala.criar();
        S.go(new S.OnlineSala(sala));
        break;
      }
      case 'entrar':
        this.digitando = true;
        this.codigo = '';
        // colar (Ctrl+V) o código copiado pelo amigo
        this.onPaste = (e) => {
          const txt = (e.clipboardData && e.clipboardData.getData('text')) || '';
          const d = txt.replace(/\D/g, '').slice(0, 4);
          if (d) this.codigo = d;
        };
        window.addEventListener('paste', this.onPaste);
        break;
      case 'atraso': this.atraso(1); break;
      case 'turn': this.turn(); break;
      case 'back': {
        const tt = new S.Title();
        tt.started = true;
        tt.sub = 'play';
        S.go(tt);
        break;
      }
    }
  };
  S.Online.prototype.atraso = function (d) {
    const s = cfg();
    s.netDelay = U.clamp(s.netDelay + d, 1, 8);
    FF.Settings.save();
    FF.Audio.sfx('ui');
  };
  // TURN: só para redes que bloqueiam a ligação direta (ver docs/online.md)
  S.Online.prototype.turn = function () {
    const s = cfg();
    const atual = s.turn || {};
    const url = window.prompt('Servidor TURN (ex.: turn:meu.servidor.com:3478). Deixe vazio para não usar.', atual.url || '');
    if (url === null) return;
    if (!url.trim()) s.turn = null;
    else {
      const user = window.prompt('Usuário do TURN', atual.user || '') || '';
      const pass = window.prompt('Senha do TURN', atual.pass || '') || '';
      s.turn = { url: url.trim(), user, pass };
    }
    FF.Settings.save();
  };
  S.Online.prototype.updateCodigo = function (ev) {
    for (const e of ev) {
      if (e.type === 'key') {
        const m = /^(Digit|Numpad)(\d)$/.exec(e.code || '');
        if (m && this.codigo.length < 4) { this.codigo += m[2]; FF.Audio.sfx('ui'); }
        if (e.code === 'Backspace') this.codigo = this.codigo.slice(0, -1);
      }
      // Backspace apaga um dígito; só fecha quando já não há o que apagar
      if ((e.type === 'back' && !(e.code === 'Backspace' && this.codigo.length)) || (e.type === 'key' && e.code === 'Escape')) return this.fecharCodigo();
      if (e.type === 'ok' && this.codigo.length === 4) {
        FF.Audio.sfx('ok');
        const sala = new FF.Net.Sala();
        sala.entrar(this.codigo);
        this.fecharCodigo();
        return S.go(new S.OnlineSala(sala));
      }
    }
  };
  S.Online.prototype.fecharCodigo = function () {
    this.digitando = false;
    if (this.onPaste) window.removeEventListener('paste', this.onPaste);
    this.onPaste = null;
  };
  S.Online.prototype.render = function (ctx) {
    backdrop(ctx, this.t, 0.6);
    FF.Theme.metalText(ctx, 'ONLINE', W / 2, 170, 90, { metal: 'bronze', spacing: 14 });
    T(ctx, 'Dois PCs, cada um no seu teclado ou controle. Quem cria a sala é o jogador 1.', W / 2, 250, { size: 24, font: FF.FONT_UI, weight: '700', color: C().ash, lw: 4 });
    menuList(ctx, this.items(), this.sel, W / 2 - 330, 320, 660, 70, 16, this.rects);
    if (this.digitando) {
      ctx.fillStyle = 'rgba(8,6,20,0.8)';
      ctx.fillRect(0, 0, W, H);
      FF.Theme.panel(ctx, W / 2 - 460, H / 2 - 190, 920, 380);
      FF.Theme.metalText(ctx, 'CÓDIGO DA SALA', W / 2, H / 2 - 100, 48, { metal: 'steel', spacing: 8 });
      const d = this.codigo.padEnd(4, '_');
      const cursor = Math.floor(this.t / 30) % 2 === 0 && this.codigo.length < 4;
      FF.Theme.metalText(ctx, `FAB-${d.split('').join(' ')}`, W / 2, H / 2 + 10, 84, { metal: 'fire', spacing: 6 });
      if (cursor) T(ctx, '▲', W / 2 + 40 + (this.codigo.length - 1.5) * 76, H / 2 + 80, { size: 22, color: C().ember, lw: 0 });
      T(ctx, 'Digite os 4 números (ou Ctrl+V)  ·  Enter conecta  ·  Esc volta', W / 2, H / 2 + 140, { size: 22, font: FF.FONT_T, weight: '700', color: C().ash, lw: 4 });
    }
    T(ctx, 'Setas navegam  ·  ◀ ▶ mudam o atraso  ·  Enter confirma  ·  Esc volta', W / 2, H - 30, { size: 18, font: FF.FONT_T, weight: '700', color: C().ash, lw: 4 });
  };

  // =========================================================
  // SALA: código para o amigo, espera e ping
  // =========================================================
  S.OnlineSala = function (sala) {
    this.sala = sala;
    this.t = 0;
    this.prontoT = 0;
    this.copiado = 0;
    this.rects = [];
  };
  S.OnlineSala.prototype.update = function (ev) {
    this.t++;
    const sala = this.sala;
    const click = FF.Input.consumeClick();
    if (sala.estado === 'erro' || sala.estado === 'caiu') {
      if (ev.some((e) => e.type === 'ok' || e.type === 'back') || click) voltarMenu();
      return;
    }
    // anfitrião: alguém entrou com o código; aceita ou recusa (sem aceite, ninguém joga na sua sala)
    if (sala.estado === 'pedido') {
      if (!this.pedidoT) FF.Audio.sfx('ok');
      this.pedidoT = (this.pedidoT || 0) + 1;
      for (const e of ev) {
        if (e.type === 'left' || e.type === 'right' || e.type === 'up' || e.type === 'down') this.pedSel = 1 - (this.pedSel || 0);
        if (e.type === 'ok') {
          if (this.pedSel === 1) sala.recusar();
          else sala.aceitar();
          this.pedidoT = 0;
          return;
        }
        if (e.type === 'back') {
          sala.recusar();
          this.pedidoT = 0;
          return;
        }
      }
      if (click && this.rects.length) {
        const m = FF.Input.mouse, r = this.rects.find((q) => FF.UI.inside(m.x, m.y, q.x, q.y, q.w, q.h));
        const i = r ? r.i : -1;
        if (i === 0) sala.aceitar();
        if (i === 1) sala.recusar();
        if (i >= 0) this.pedidoT = 0;
      }
      return;
    }
    for (const e of ev) {
      if (e.type === 'back') {
        sala.fechar();
        return voltarMenu();
      }
      if (e.type === 'ok' && sala.codigo && sala.anfitriao) this.copiar();
    }
    if (click && this.btn && FF.UI.inside(FF.Input.mouse.x, FF.Input.mouse.y, this.btn.x, this.btn.y, this.btn.w, this.btn.h)) this.copiar();
    if (this.copiado > 0) this.copiado--;
    // conectou: mostra o ping um instante e vai para a seleção (os dois PCs)
    if (sala.estado === 'conectado' && ++this.prontoT > 50) S.go(new S.OnlineSelect(sala));
  };
  S.OnlineSala.prototype.copiar = function () {
    const cod = this.sala.codigo;
    try {
      if (navigator.clipboard) navigator.clipboard.writeText(cod);
    } catch (e) {
      /* sem área de transferência: o código continua na tela */
    }
    this.copiado = 90;
    FF.Audio.sfx('ok');
  };
  S.OnlineSala.prototype.render = function (ctx) {
    const sala = this.sala;
    backdrop(ctx, this.t, 0.65);
    FF.Theme.metalText(ctx, sala.anfitriao ? 'SUA SALA' : 'ENTRANDO NA SALA', W / 2, 190, 70, { metal: 'bronze', spacing: 10 });
    FF.Theme.panel(ctx, W / 2 - 520, 280, 1040, 520);
    if (sala.estado === 'erro' || sala.estado === 'caiu') {
      FF.Theme.metalText(ctx, sala.estado === 'caiu' ? 'CONEXÃO CAIU' : 'NÃO DEU', W / 2, 400, 56, { metal: 'fire', spacing: 6 });
      linhas(ctx, sala.erro, W / 2, 490, 900, 28, '#F3F6FF');
      T(ctx, 'Enter ou Esc para voltar', W / 2, 740, { size: 22, font: FF.FONT_T, weight: '700', color: C().ash, lw: 4 });
      return;
    }
    const pontos = '.'.repeat(1 + (Math.floor(this.t / 20) % 3));
    if (!sala.codigo || sala.estado === 'abrindo') {
      T(ctx, 'Abrindo a sala' + pontos, W / 2, 520, { size: 36, font: FF.FONT_UI, weight: '700', color: '#F3F6FF', lw: 6 });
      return;
    }
    FF.Theme.metalText(ctx, sala.codigo, W / 2, 420, 120, { metal: 'fire', spacing: 14 });
    if (sala.anfitriao) {
      const bw = 380, bh = 64, bx = W / 2 - bw / 2, by = 500;
      this.btn = { x: bx, y: by, w: bw, h: bh };
      FF.Theme.plate(ctx, bx, by, bw, bh, { focus: 1, t: this.t, label: this.copiado ? 'Copiado!' : 'Copiar código (Enter)', size: 26 });
      T(ctx, 'Mande o código para o outro jogador: ele entra em Online → Entrar com código.', W / 2, 610, { size: 22, font: FF.FONT_UI, weight: '700', color: C().ash, lw: 4 });
    }
    if (sala.estado === 'pedido') {
      ctx.fillStyle = 'rgba(8,6,20,0.82)';
      ctx.fillRect(W / 2 - 520, 280, 1040, 520);
      FF.Theme.metalText(ctx, 'ALGUÉM QUER ENTRAR', W / 2, 400, 56, { metal: 'fire', spacing: 6 });
      T(ctx, `Um jogador entrou com o código ${sala.codigo} (ping ${sala.ping || '…'} ms). Deixar jogar?`, W / 2, 470, { size: 24, font: FF.FONT_UI, weight: '700', color: '#F3F6FF', lw: 4 });
      this.rects = [];
      menuList(ctx, [{ label: 'Aceitar', act: 'a' }, { label: 'Recusar', act: 'r' }], this.pedSel || 0, W / 2 - 220, 530, 440, 66, 16, this.rects);
      return;
    }
    const st =
      sala.estado === 'conectado'
        ? `Conectado!  ping ${sala.ping || '…'} ms`
        : sala.estado === 'aguardando'
          ? 'Esperando o anfitrião aceitar' + pontos
          : sala.anfitriao
            ? 'Aguardando o outro jogador' + pontos
            : 'Conectando' + pontos;
    T(ctx, st, W / 2, 700, { size: 32, font: FF.FONT_UI, weight: '700', color: sala.estado === 'conectado' ? '#7CFF8A' : '#F3F6FF', lw: 6 });
    T(ctx, 'Esc cancela', W / 2, H - 30, { size: 18, font: FF.FONT_T, weight: '700', color: C().ash, lw: 4 });
  };

  // =========================================================
  // SELEÇÃO SIMULTÂNEA: cada um mexe só no seu cursor
  // =========================================================
  const RODADAS = [1, 2, 3]; // vitórias para levar a partida
  // lista fixa no online (o secreto desbloqueado num PC só deixaria as grades diferentes)
  const lista = () => FF.Chars.list.slice();
  // o que vem do outro PC não é confiável: só passa o que existe no jogo
  const idOk = (id) => typeof id === 'string' && lista().indexOf(id) >= 0;
  function coresOk(c) {
    if (!c || typeof c !== 'object') return null;
    const out = {};
    for (const k of Object.keys(c)) if (/^[a-zA-Z0-9]{1,20}$/.test(k) && typeof c[k] === 'string' && c[k].length < 40) out[k] = c[k];
    return out;
  }
  function startOk(d) {
    if (!idOk(d.p1) || !idOk(d.p2) || FF.Arena.LIST.indexOf(d.arena) < 0) return null;
    const n = (v, a, b, pad) => (Number.isInteger(v) && v >= a && v <= b ? v : pad);
    return {
      p1: d.p1,
      p2: d.p2,
      colors1: coresOk(d.colors1),
      colors2: coresOk(d.colors2),
      arena: d.arena,
      winsNeeded: n(d.winsNeeded, 1, 3, 2),
      seed: n(d.seed, 0, 4294967295, 1),
      delay: n(d.delay, 1, 8, FF.Net.ATRASO),
      v: d.v,
    };
  }
  S.OnlineSelect = function (sala) {
    this.sala = sala;
    this.eu = sala.anfitriao ? 0 : 1;
    this.lista = lista();
    this.cur = [0, Math.min(1, this.lista.length - 1)]; // índice local; o do outro chega por id
    this.outroId = this.lista[this.cur[1 - this.eu]];
    this.pick = [null, null]; // { id, colors } quando confirmado
    this.foco = 'grade'; // anfitrião, depois de escolher: 'arena' | 'rodadas' | 'comecar'
    this.arena = 0;
    this.rodadas = 1; // índice em RODADAS (melhor de 3)
    this.t = 0;
    this.rects = [];
    this.fim = null;
    sala.lock = null;
    sala.ouvir((d) => this.msg(d));
    this.enviarCursor();
    if (this.eu === 0) sala.send({ t: 'cfg', arena: this.arena, rodadas: this.rodadas });
  };
  S.OnlineSelect.prototype.enter = function () {
    FF.Audio.playMusic('menu');
  };
  S.OnlineSelect.prototype.enviarCursor = function () {
    this.sala.send({ t: 'cur', id: this.lista[this.cur[this.eu]] });
  };
  S.OnlineSelect.prototype.msg = function (d) {
    const outro = 1 - this.eu;
    if (d.t === 'cur' && idOk(d.id)) this.outroId = d.id;
    if (d.t === 'pick') this.pick[outro] = idOk(d.id) ? { id: d.id, colors: coresOk(d.colors) } : null;
    if (d.t === 'cfg' && Number.isInteger(d.arena) && FF.Arena.LIST[d.arena] && Number.isInteger(d.rodadas) && RODADAS[d.rodadas]) {
      this.arena = d.arena;
      this.rodadas = d.rodadas;
    }
    if (d.t === 'start' && !this.sala.anfitriao) this.comecar(d);
  };
  S.OnlineSelect.prototype.update = function (ev) {
    this.t++;
    const sala = this.sala;
    if (sala.estado !== 'conectado') {
      if (ev.some((e) => e.type === 'ok' || e.type === 'back') || FF.Input.consumeClick()) voltarMenu();
      return;
    }
    const cols = this.lista.length > 8 ? 5 : 4;
    const n = this.lista.length;
    const meu = this.pick[this.eu];
    for (const e of ev) {
      if (e.type === 'back') {
        if (this.foco !== 'grade') this.foco = 'grade';
        if (meu) {
          this.pick[this.eu] = null;
          sala.send({ t: 'pick', id: null });
          FF.Audio.sfx('back');
        } else {
          sala.fechar();
          return voltarMenu();
        }
        continue;
      }
      if (!meu) {
        let c = this.cur[this.eu];
        if (e.type === 'left') c = (c + n - 1) % n;
        if (e.type === 'right') c = (c + 1) % n;
        if (e.type === 'up') c = (c + n - cols) % n;
        if (e.type === 'down') c = (c + cols) % n;
        if (c !== this.cur[this.eu]) {
          this.cur[this.eu] = c;
          FF.Audio.sfx('ui');
          this.enviarCursor();
        }
        if (e.type === 'ok') {
          const id = this.lista[c];
          const colors = FF.Modes.colorsFor(id); // traje escolhido no Visual deste PC
          this.pick[this.eu] = { id, colors };
          sala.send({ t: 'pick', id, colors });
          FF.Audio.sfx('ok');
          if (this.eu === 0) this.foco = 'arena';
        }
      } else if (this.eu === 0) {
        // anfitrião: arena, rounds e começar
        const ordem = ['arena', 'rodadas', 'comecar'];
        if (e.type === 'up') this.foco = ordem[(ordem.indexOf(this.foco) + 2) % 3];
        if (e.type === 'down') this.foco = ordem[(ordem.indexOf(this.foco) + 1) % 3];
        const d = e.type === 'left' ? -1 : e.type === 'right' ? 1 : 0;
        if (d && this.foco === 'arena') this.arena = (this.arena + d + FF.Arena.LIST.length) % FF.Arena.LIST.length;
        if (d && this.foco === 'rodadas') this.rodadas = U.clamp(this.rodadas + d, 0, RODADAS.length - 1);
        if (d) {
          FF.Audio.sfx('ui');
          sala.send({ t: 'cfg', arena: this.arena, rodadas: this.rodadas });
        }
        if (e.type === 'ok' && this.foco === 'comecar' && this.pick[1]) this.iniciar();
      }
    }
  };
  // anfitrião: manda tudo que a partida precisa (os dois PCs criam a luta com os mesmos dados)
  S.OnlineSelect.prototype.iniciar = function () {
    const [a, b] = this.pick;
    const mirror = a.id === b.id;
    const d = {
      t: 'start',
      p1: a.id,
      p2: b.id,
      colors1: a.colors,
      colors2: mirror ? null : b.colors, // espelho: o P2 usa a cor alternativa para dar para diferenciar
      arena: FF.Arena.LIST[this.arena],
      winsNeeded: RODADAS[this.rodadas],
      seed: (Math.random() * 4294967296) >>> 0,
      delay: cfg().netDelay,
      v: FF.Net.versao(),
    };
    this.sala.send(d);
    this.comecar(d);
  };
  // revanche direta: mesma partida com outra semente (o anfitrião manda; os dois entram juntos)
  FF.Net.revanche = function (sala) {
    const d = Object.assign({}, sala.ultimoStart, { t: 'start', seed: (Math.random() * 4294967296) >>> 0, v: FF.Net.versao() });
    sala.send(d);
    return d;
  };
  S.OnlineSelect.prototype.comecar = function (bruto) {
    const d = startOk(bruto);
    if (!d) return this.sala.falhar('O outro PC mandou uma partida inválida.');
    if (d.v && d.v !== FF.Net.versao()) return this.sala.falhar('Versões diferentes do jogo. Recarregue a página nos dois PCs.');
    try {
      FF.Audio.sfx('superStart');
      this.sala.ultimoStart = d;
      S.go(new S.OnlineFight(d, this.sala));
    } catch (e) {
      console.error(e);
      this.sala.falhar('Não deu para começar a partida: ' + e.message);
    }
  };
  S.OnlineSelect.prototype.render = function (ctx) {
    const t = this.t, sala = this.sala, Th = FF.Theme;
    backdrop(ctx, t, 0.62);
    Th.metalText(ctx, 'ESCOLHA SEU LUTADOR', W / 2, 110, 64, { metal: 'bronze', spacing: 8 });
    T(ctx, (this.eu === 0 ? 'Você é o JOGADOR 1 (anfitrião)' : 'Você é o JOGADOR 2') + (sala.placar[0] + sala.placar[1] ? `   ·   série ${sala.placar[0]} x ${sala.placar[1]}` : ''), W / 2, 168, { size: 24, font: FF.FONT_UI, weight: '700', color: this.eu === 0 ? C().flame : C().p2, lw: 4 });
    const n = this.lista.length;
    const cols = n > 8 ? 5 : 4;
    const tw = 190, th = 230, gap = 18;
    const gx0 = W / 2 - (cols * tw + (cols - 1) * gap) / 2, gy0 = 210;
    const curId = [this.eu === 0 ? this.lista[this.cur[0]] : this.outroId, this.eu === 1 ? this.lista[this.cur[1]] : this.outroId];
    this.lista.forEach((id, i) => {
      const x = gx0 + (i % cols) * (tw + gap), y = gy0 + Math.floor(i / cols) * (th + gap);
      const d = FF.Chars[id];
      const on = [curId[0] === id, curId[1] === id];
      ctx.save();
      const pg = ctx.createLinearGradient(0, y, 0, y + th);
      pg.addColorStop(0, d.portraitTint || '#2A2140');
      pg.addColorStop(0.55, '#1A1216');
      pg.addColorStop(1, '#0B080A');
      ctx.fillStyle = pg;
      ctx.fillRect(x, y, tw, th);
      ctx.beginPath();
      ctx.rect(x, y, tw, th);
      ctx.clip();
      ctx.globalAlpha = on[0] || on[1] ? 1 : 0.7;
      FF.Anim.drawPortrait(ctx, id, x + tw / 2, y + th * 0.49, 1.22, 1, on[0] || on[1] ? 'smug' : 'normal');
      ctx.restore();
      T(ctx, d.name, x + tw / 2, y + th - 18, { size: d.name.length > 9 ? 16 : 20, font: FF.FONT_T, weight: '900', color: on[0] || on[1] ? C().bone : C().ash, lw: 4 });
      Th.frame(ctx, x, y, tw, th, { lw: 4, corner: 10 });
      for (const s of [0, 1]) {
        if (!on[s]) continue;
        const ok = this.pick[s] && this.pick[s].id === id;
        const inset = on[0] && on[1] && s === 1 ? 7 : 0;
        ctx.save();
        ctx.lineWidth = 6;
        ctx.strokeStyle = s === 0 ? C().flame : C().p2;
        ctx.shadowColor = s === 0 ? C().ember : C().p2;
        ctx.shadowBlur = 18;
        ctx.strokeRect(x - 3 + inset, y - 3 + inset, tw + 6 - inset * 2, th + 6 - inset * 2);
        ctx.restore();
        const lbl = (s === 0 ? '1P' : '2P') + (ok ? ' ✔' : '') + (s === this.eu ? '' : ' (online)');
        T(ctx, lbl, s === 0 ? x + 8 : x + tw - 8, y - 14, { size: 16, font: FF.FONT_T, weight: '900', align: s === 0 ? 'left' : 'right', color: s === 0 ? C().flame : C().p2, lw: 4 });
      }
    });
    // painel de baixo: escolhas, arena e rounds (o anfitrião decide)
    const py = gy0 + Math.ceil(n / cols) * (th + gap) + 10;
    Th.panel(ctx, W / 2 - 640, py, 1280, 250);
    const nomes = [0, 1].map((s) => (this.pick[s] ? FF.Chars[this.pick[s].id].name : 'escolhendo…'));
    T(ctx, `1P: ${nomes[0]}`, W / 2 - 600, py + 44, { size: 28, font: FF.FONT_UI, weight: '700', align: 'left', color: C().flame, lw: 5 });
    T(ctx, `2P: ${nomes[1]}`, W / 2 + 600, py + 44, { size: 28, font: FF.FONT_UI, weight: '700', align: 'right', color: C().p2, lw: 5 });
    const host = this.eu === 0 && this.pick[0];
    const linha = (k, txt, y, on) => {
      if (on) Th.plate(ctx, W / 2 - 300, y - 26, 600, 52, { focus: 1, t, label: txt, size: 24 });
      else T(ctx, txt, W / 2, y, { size: 24, font: FF.FONT_UI, weight: '700', color: '#E6E9F2', lw: 4 });
    };
    const ar = FF.Arena.DEFS[FF.Arena.LIST[this.arena]].name;
    const rd = RODADAS[this.rodadas];
    linha('arena', `◀  Arena: ${ar}  ▶`, py + 100, host && this.foco === 'arena');
    linha('rodadas', `◀  ${rd === 1 ? '1 round' : `Melhor de ${rd * 2 - 1}`}  ▶`, py + 152, host && this.foco === 'rodadas');
    if (this.eu === 0) {
      const pode = this.pick[0] && this.pick[1];
      linha('comecar', pode ? 'COMEÇAR LUTA' : 'Esperando o 2P escolher…', py + 206, host && this.foco === 'comecar' && pode);
    } else T(ctx, this.pick[1] ? 'Pronto! Esperando o anfitrião começar…' : 'O anfitrião escolhe a arena e os rounds', W / 2, py + 206, { size: 22, font: FF.FONT_UI, weight: '700', color: C().ash, lw: 4 });
    cantoRede(ctx, sala);
    T(ctx, 'Setas movem  ·  Enter confirma  ·  Esc desfaz / sai da sala', W / 2, H - 30, { size: 18, font: FF.FONT_T, weight: '700', color: C().ash, lw: 4 });
    if (sala.estado !== 'conectado') aviso(ctx, 'CONEXÃO CAIU', sala.erro || 'O outro jogador saiu.');
  };

  // =========================================================
  // LUTA ONLINE: lockstep, sem pausa (Esc só oferece sair)
  // =========================================================
  S.OnlineFight = function (d, sala) {
    this.sala = sala;
    this.eu = sala.anfitriao ? 0 : 1;
    const opts = {
      mode: 'vs',
      p1: d.p1,
      p2: d.p2,
      colors1: d.colors1 || null,
      colors2: d.colors2 || null,
      arena: d.arena,
      seed: d.seed,
      lockstep: true,
      rules: { winsNeeded: d.winsNeeded || 2 },
      difficulty: 'normal',
    };
    S.Fight.call(this, opts);
    const B = this.battle;
    for (const inp of B.inputs) inp.virtual = { out: {} }; // os dois lados vêm do lockstep (o local também, com o atraso)
    // rollback: a luta anda com um palpite da tecla do outro e corrige quando a de verdade chega
    sala.lock = new FF.Net.Rollback({ slot: this.eu, delay: d.delay, send: (o) => sala.send(o) });
    sala.ouvir(null); // mensagens de menu ficam na fila para a seleção seguinte (o outro PC pode voltar antes)
    sala.emPartida = true; // a conexão pisca: volta para esta partida em vez de encerrar
    this.wProv = null; // fim visto num quadro que ainda pode ser palpite
    this.fimSel = 0;
    this.voto = [null, null]; // 'revanche' | 'trocar', de cada PC
    this.sair = false;
    this.sairSel = 0;
    this.fimT = 0;
    this.vencedor = -1;
    this.saiu = false;
  };
  S.OnlineFight.prototype = Object.create(S.Fight.prototype);
  S.OnlineFight.prototype.constructor = S.OnlineFight;
  // a Battle acabou; no rollback esse quadro pode ainda ser palpite (e ser desfeito).
  // Só vale quando tudo até ali usou a tecla de verdade do outro (fechar(), no update).
  S.OnlineFight.prototype.finish = function (w) {
    const L = this.sala.lock;
    this.wProv = { w, f: L && L.simulando != null ? L.simulando : L ? L.frame : 0 };
  };
  S.OnlineFight.prototype.fechar = function () {
    const sala = this.sala, L = sala.lock, w = this.wProv.w;
    this.vencedor = w;
    this.fimT = 1;
    // confere o estado final antes de valer o resultado (o quadro do fim é o mesmo nos dois PCs)
    L.check(this.wProv.f, FF.Sync.hash(this.battle), true);
    if (w === 0 || w === 1) sala.placar[w]++;
    this.contar();
    // escuta o menu do fim (revanche / trocar); o resto fica na fila para a próxima tela
    sala.ouvir((d) => this.msgFim(d));
  };
  S.OnlineFight.prototype.msgFim = function (d) {
    const sala = this.sala;
    if (d.t === 'fim' && (d.op === 'revanche' || d.op === 'trocar')) {
      if (this.voto[1 - this.eu] === d.op) return; // reenvio
      this.voto[1 - this.eu] = d.op;
      this.decidir();
    } else if (d.t === 'start' && !sala.anfitriao && this.voto[this.eu] === 'revanche') {
      this.revanche(d);
    } else sala.fila.push(d);
  };
  S.OnlineFight.prototype.votar = function (op) {
    if (this.voto[this.eu]) return;
    this.voto[this.eu] = op;
    this.sala.send({ t: 'fim', op });
    FF.Audio.sfx('ok');
    this.decidir();
  };
  S.OnlineFight.prototype.decidir = function () {
    const [a, b] = this.voto, sala = this.sala;
    if (a === 'trocar' || b === 'trocar') {
      // um dos dois quer trocar: os dois vão para a seleção
      if (this.voto[this.eu] !== 'trocar' && !this.voto[this.eu]) sala.send({ t: 'fim', op: 'trocar' });
      this.voto[this.eu] = 'trocar';
      sala.lock = null;
      sala.emPartida = false;
      return S.go(new S.OnlineSelect(sala));
    }
    if (a === 'revanche' && b === 'revanche' && sala.anfitriao && sala.ultimoStart) this.revanche(FF.Net.revanche(sala));
  };
  S.OnlineFight.prototype.revanche = function (bruto) {
    const sel = Object.create(S.OnlineSelect.prototype);
    sel.sala = this.sala;
    sel.comecar(bruto);
  };
  S.OnlineFight.prototype.contar = function () {
    if (this.contado) return;
    this.contado = true;
    const sv = FF.Save;
    sv.data.stats.fights++;
    if (this.vencedor === this.eu) sv.data.stats.wins++;
    sv.addCoins(10);
    // Fechamento de quem ganhou (a lógica não grava nada no online)
    const fr = this.battle.finishResult;
    if (fr && this.vencedor === this.eu && (fr.chain || fr.sig)) {
      sv.data.stats.finishers++;
      sv.data.stats.bestChain = Math.max(sv.data.stats.bestChain, fr.chain || 0);
      sv.addCoins(fr.coins || 0);
    }
    sv.save();
  };
  S.OnlineFight.prototype.update = function (ev) {
    const sala = this.sala, L = sala.lock, B = this.battle;
    FF.Input.consumeClick();
    // conexão piscou: espera voltar (a sala tenta por 20 s); dá para desistir com Esc
    if (sala.estado === 'reconectando') {
      if (ev.some((e) => e.type === 'back' || (e.type === 'key' && e.code === 'Escape'))) {
        sala.fechar();
        return voltarMenu();
      }
      return;
    }
    // conexão caiu ou dessincronizou: aviso e volta ao menu
    if (sala.estado !== 'conectado' || !L || L.desync >= 0) {
      if (L && L.desync >= 0 && sala.estado === 'conectado') {
        console.warn('[online] dessincronizou no quadro', L.desync);
        sala.send({ t: 'tchau' });
        sala.falhar(`As duas partidas ficaram diferentes (quadro ${L.desync}). A luta foi encerrada.`);
        this.dessinc = true;
      }
      if (ev.some((e) => e.type === 'ok' || e.type === 'back' || (e.type === 'key' && e.code === 'Escape'))) voltarMenu();
      return;
    }
    if (this.fimT > 0) {
      // fim: revanche direta (os dois querem), trocar de lutador (um quer) ou sair
      this.fimT++;
      if (this.voto[this.eu] && this.fimT % 90 === 0) sala.send({ t: 'fim', op: this.voto[this.eu] });
      if (this.fimT < 60 || this.voto[this.eu]) return;
      for (const e of ev) {
        if (e.type === 'up' || e.type === 'down') this.fimSel = (this.fimSel + (e.type === 'down' ? 1 : 2)) % 3;
        if (e.type === 'ok') {
          if (this.fimSel === 0) this.votar('revanche');
          else if (this.fimSel === 1) this.votar('trocar');
          else {
            sala.fechar();
            return voltarMenu();
          }
          return;
        }
      }
      return;
    }
    // sem pausa no online: Esc abre "sair da partida?" e a luta continua
    for (const e of ev) {
      if ((e.type === 'key' && e.code === 'Escape') || e.type === 'pause') {
        this.sair = !this.sair;
        this.sairSel = 0;
        FF.Audio.sfx(this.sair ? 'ok' : 'back');
      } else if (this.sair) {
        if (e.type === 'up' || e.type === 'down') this.sairSel = 1 - this.sairSel;
        if (e.type === 'ok') {
          if (this.sairSel === 1) {
            sala.fechar();
            return voltarMenu();
          }
          this.sair = false;
        }
      }
    }
    // a conexão responde (ping), mas a luta do outro não anda há 10 s: encerra em vez de esperar para sempre
    if (L.waiting > 600) return sala.cair('A partida do outro PC parou de andar.');
    const mask = this.sair ? 0 : FF.Net.mascaraLocal(); // com o menu de sair aberto, o lutador fica parado
    FF.Net.passo(B, L, mask);
    // ficou para trás (o outro PC já mandou mais quadros): alcança com um quadro a mais
    if (L.behind() > L.delay + 2) FF.Net.passo(B, L, mask);
    // acabou de verdade: o quadro do fim e tudo antes dele já usaram a tecla certa do outro
    if (this.wProv && B.done && (!L.confirmado || L.confirmado(this.wProv.f)) && L.desync < 0) this.fechar();
    else if (this.wProv && !B.done) this.wProv = null; // o fim era palpite e foi desfeito
  };
  S.OnlineFight.prototype.render = function (ctx) {
    const B = this.battle, sala = this.sala, L = sala.lock;
    B.render(ctx);
    cantoRede(ctx, sala);
    if (sala.estado === 'reconectando') {
      ctx.fillStyle = 'rgba(8,6,20,0.6)';
      ctx.fillRect(0, H / 2 - 80, W, 160);
      T(ctx, 'A conexão piscou: reconectando' + '.'.repeat(1 + (Math.floor(Date.now() / 330) % 3)), W / 2, H / 2 - 12, { size: 44, font: FF.FONT_UI, weight: '700', color: '#FFC531', lw: 7 });
      T(ctx, 'A luta continua de onde parou quando voltar.  Esc desiste.', W / 2, H / 2 + 44, { size: 22, font: FF.FONT_UI, weight: '700', color: '#E6E9F2', lw: 4 });
    } else if (L && L.waiting > 30 && sala.estado === 'conectado') {
      // ~0,5 s sem a entrada do outro PC
      ctx.fillStyle = 'rgba(8,6,20,0.55)';
      ctx.fillRect(0, H / 2 - 60, W, 120);
      T(ctx, 'Aguardando conexão' + '.'.repeat(1 + (Math.floor(L.waiting / 20) % 3)), W / 2, H / 2, { size: 44, font: FF.FONT_UI, weight: '700', color: '#FFC531', lw: 7 });
    }
    if (this.fimT > 0) {
      const ganhou = this.vencedor === this.eu;
      const pl = sala.placar;
      ctx.fillStyle = 'rgba(8,6,20,0.62)';
      ctx.fillRect(0, H - 430, W, 330);
      FF.Theme.metalText(ctx, this.vencedor < 0 ? 'EMPATE' : ganhou ? 'VOCÊ VENCEU!' : 'VOCÊ PERDEU', W / 2, H - 375, 64, { metal: ganhou ? 'fire' : 'steel', spacing: 8 });
      T(ctx, `Série: JOGADOR 1  ${pl[0]} x ${pl[1]}  JOGADOR 2`, W / 2, H - 315, { size: 30, font: FF.FONT_UI, weight: '700', color: '#FFC531', lw: 5 });
      if (this.fimT >= 60) {
        const outro = this.voto[1 - this.eu];
        if (this.voto[this.eu]) {
          T(ctx, this.voto[this.eu] === 'revanche' ? (outro ? 'Começando…' : 'Revanche pedida: esperando o outro jogador…') : 'Indo para a seleção…', W / 2, H - 230, { size: 26, font: FF.FONT_UI, weight: '700', color: '#E6E9F2', lw: 4 });
        } else {
          this.rects = [];
          menuList(ctx, [{ label: outro === 'revanche' ? 'Revanche (o outro já topou!)' : 'Revanche', act: 'r' }, { label: 'Trocar de lutador', act: 't' }, { label: 'Sair', act: 's' }], this.fimSel, W / 2 - 250, H - 285, 500, 52, 10, this.rects);
        }
      }
    }
    if (this.sair) {
      ctx.fillStyle = 'rgba(8,6,20,0.6)';
      ctx.fillRect(0, 0, W, H);
      FF.Theme.metalText(ctx, 'SAIR DA PARTIDA?', W / 2, 330, 64, { metal: 'bronze', spacing: 8 });
      T(ctx, 'No online não tem pausa: a luta continua enquanto este menu está aberto.', W / 2, 400, { size: 22, font: FF.FONT_UI, weight: '700', color: C().ash, lw: 4 });
      menuList(ctx, [{ label: 'Continuar lutando', act: 'c' }, { label: 'Sair da partida', act: 's' }], this.sairSel, W / 2 - 260, 460, 520, 66, 16, this.rects);
    }
    if (sala.estado !== 'conectado') {
      if (sala.estado === 'reconectando') {
        /* aviso próprio, acima */
      } else if (this.dessinc) aviso(ctx, 'DESSINCRONIZOU', sala.erro, 'steel');
      else aviso(ctx, 'CONEXÃO CAIU', sala.erro || 'O outro jogador saiu.');
    }
  };
})();
