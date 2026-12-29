// ============================================================
// REDE (online v1) — entradas pela rede em lockstep com atraso
// A tecla do quadro N vale no quadro N+atraso nos dois PCs; cada
// pacote leva as últimas entradas (perda de pacote não trava a
// partida). Sem a entrada do outro, a lógica espera.
//
// "Fonte de entradas" (o que a luta usa, pronto para o rollback da v2):
//   poll(mascaraLocal)  grava a entrada local deste quadro e manda o pacote
//   ready()             a entrada dos dois lados para o próximo quadro já chegou?
//   take()              [mascaraP1, mascaraP2] do próximo quadro (e avança)
//   receive(pacote)     entrada do outro PC
// A v2 (rollback) troca o Lockstep por uma fonte que prevê a entrada
// que falta em vez de esperar (ver docs/online.md).
// ============================================================
FF.Net = (function () {
  const ATRASO = 3; // quadros de atraso de entrada (padrão)
  const REDUNDANCIA = 8; // entradas repetidas em cada pacote
  const HASH_CADA = 60; // troca o resumo do estado a cada 60 quadros (1 s)

  // ---- versão: resumo do código e dos dados da lógica (PCs diferentes recusam a partida) ----
  let versaoCache = null;
  function versao() {
    if (versaoCache) return versaoCache;
    let h = 0x811c9dc5;
    const add = (s) => {
      for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
    };
    const fonte = (o, d) => {
      if (!o || d > 2) return;
      for (const k of Object.keys(o).sort()) {
        const v = o[k];
        if (typeof v === 'function') add(k + String(v));
        else if (v && typeof v === 'object' && !Array.isArray(v) && d < 2) fonte(v, d + 1);
      }
    };
    // dados dos personagens (golpes, quadros, dano) e o código da lógica
    add(JSON.stringify(FF.Chars, (k, v) => (typeof v === 'function' ? String(v) : v)));
    for (const ns of ['Fighter', 'Battle', 'Combat', 'Specials', 'AI', 'Rounds', 'Finisher', 'Cenas', 'Arena', 'RNG', 'Sync']) {
      const o = FF[ns];
      if (typeof o === 'function') add(ns + String(o));
      else fonte(o, 0);
    }
    versaoCache = 'v1-' + (h >>> 0).toString(36);
    return versaoCache;
  }

  // ---- entrada local: teclado com os botões do P1 + qualquer controle ----
  function mascaraLocal() {
    const I = FF.Input;
    const b = FF.Settings.data.bindings.p1;
    const pad = I.anyPadState ? I.anyPadState() : null;
    const r = {};
    for (const a of I.ACTIONS) r[a] = (b[a] || []).some((c) => I.keys.has(c)) || !!(pad && pad[a]);
    return FF.Sync.mask(r);
  }

  // ---- Lockstep: a fonte de entradas da v1 ----
  class Lockstep {
    // slot: 0 = anfitrião (P1), 1 = convidado (P2); send(obj) manda ao outro PC
    constructor(opts) {
      this.slot = opts.slot;
      const d = Math.round(Number(opts.delay));
      this.delay = Number.isFinite(d) ? Math.max(1, Math.min(8, d)) : ATRASO; // vem do outro PC: limita
      this.send = opts.send;
      this.frame = 0; // próximo quadro a simular
      this.mine = [];
      this.theirs = [];
      // os primeiros quadros (antes do atraso) não têm tecla nenhuma, nos dois PCs
      for (let i = 0; i < this.delay; i++) {
        this.mine[i] = 0;
        this.theirs[i] = 0;
      }
      this.myTop = this.delay - 1; // último quadro com entrada local gravada
      this.theirTop = this.delay - 1; // último quadro contínuo com entrada do outro
      this.hashes = new Map();
      this.theirHashes = new Map();
      this.desync = -1; // quadro em que os resumos divergiram
      this.ackOutro = -1; // última entrada minha que o outro confirmou ter recebido
      this.waiting = 0; // quadros seguidos esperando o outro
      this.sentAt = -1;
    }
    poll(mask) {
      const alvo = this.frame + this.delay;
      if (alvo > this.myTop) {
        this.mine[alvo] = mask | 0;
        this.myTop = alvo;
        this.flush();
      } else if (this.waiting % 6 === 5) this.flush(); // parado esperando: reenvia de vez em quando
    }
    // manda as entradas desde a última que o outro confirmou (no mínimo as últimas 8),
    // assim um buraco de pacotes perdidos sempre se fecha
    flush() {
      const from = Math.max(0, Math.min(this.myTop - REDUNDANCIA + 1, this.ackOutro + 1), this.myTop - 60);
      const p = { t: 'in', f: this.myTop, m: this.mine.slice(from, this.myTop + 1), k: this.theirTop };
      if (this.vantagem) p.a = this.vantagem(); // rollback: quanto este PC está à frente (sincronia de tempo)
      this.send(p);
    }
    receive(p) {
      if (!p || !Array.isArray(p.m) || p.m.length > 64 || !Number.isInteger(p.f)) return;
      if (p.f > this.myTop + 200 || p.f < this.theirTop - 200) return; // fora de qualquer janela possível
      if (typeof p.a === 'number' && isFinite(p.a)) this.vantagemOutro = Math.max(-30, Math.min(30, p.a));
      if (Number.isInteger(p.k) && p.k > this.ackOutro && p.k <= this.myTop) this.ackOutro = p.k; // até onde o outro já tem as minhas
      if (!(p.f <= this.theirMax)) this.theirMax = p.f; // quadro mais novo que o outro já mandou (com buraco ou não)
      const start = p.f - p.m.length + 1;
      for (let i = 0; i < p.m.length; i++) {
        const fr = start + i;
        if (fr >= 0 && this.theirs[fr] === undefined) this.theirs[fr] = p.m[i] | 0;
      }
      while (this.theirs[this.theirTop + 1] !== undefined) this.theirTop++;
    }
    ready() {
      const ok = this.frame <= this.theirTop && this.frame <= this.myTop;
      this.waiting = ok ? 0 : this.waiting + 1;
      return ok;
    }
    // quadros que o outro PC já tem à frente deste (para alcançar quem ficou para trás)
    behind() {
      return this.theirTop - this.myTop;
    }
    take() {
      const f = this.frame++;
      const a = this.mine[f], b = this.theirs[f];
      // libera o que já passou (as últimas entradas continuam para os reenvios)
      if (f > 96) {
        delete this.mine[f - 96];
        delete this.theirs[f - 96];
      }
      return this.slot === 0 ? [a, b] : [b, a];
    }
    // resumo do estado depois de simular o quadro `frame`
    check(frame, h, sempre) {
      if (frame % HASH_CADA !== 0 && !sempre) return;
      this.hashes.set(frame, h);
      this.send({ t: 'h', f: frame, h });
      this.compare(frame);
    }
    onHash(p) {
      if (!Number.isInteger(p.f) || typeof p.h !== 'number' || this.theirHashes.size > 64) return;
      this.theirHashes.set(p.f, p.h);
      this.compare(p.f);
    }
    compare(f) {
      if (!this.hashes.has(f) || !this.theirHashes.has(f)) return;
      if (this.hashes.get(f) !== this.theirHashes.get(f) && this.desync < 0) this.desync = f;
      this.hashes.delete(f);
      this.theirHashes.delete(f);
    }
    // pacote do outro PC (entradas ou resumo)
    onMessage(p) {
      if (p.t === 'in') this.receive(p);
      else if (p.t === 'h') this.onHash(p);
    }
  }

  // ============================================================
  // ROLLBACK (v2): não espera a tecla do outro. Simula com um palpite (a última tecla
  // que chegou dele), guarda a foto de cada quadro e, quando a tecla de verdade chega
  // diferente do palpite, volta à foto daquele quadro e refaz até o atual, em silêncio
  // (sem som, sem efeito repetido). Só espera se passar de PALPITE_MAX quadros no escuro.
  // Mesma interface do Lockstep para a luta: passo(), waiting, desync, frame, delay.
  // ============================================================
  const PALPITE_MAX = 8;
  const noop = () => {};
  const MUDO = typeof Proxy === 'function' ? new Proxy({}, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => ((t[k] = v), true) }) : null;
  // roda fn sem som nem efeito (resimulação de quadros que já foram mostrados)
  function silencio(B, fn) {
    const A = FF.Audio;
    const salvo = { fx: B.fx, sfx: A.sfx, speak: A.speak, music: A.playMusic, announce: A.announce };
    if (MUDO) B.fx = MUDO;
    A.sfx = noop;
    A.speak = () => null;
    A.playMusic = noop;
    A.announce = noop;
    try {
      fn();
    } finally {
      B.fx = salvo.fx;
      A.sfx = salvo.sfx;
      A.speak = salvo.speak;
      A.playMusic = salvo.music;
      A.announce = salvo.announce;
    }
  }
  class Rollback extends Lockstep {
    constructor(opts) {
      super(Object.assign({}, opts, { delay: opts.delay == null ? 2 : opts.delay }));
      this.usado = []; // tecla do outro usada em cada quadro (palpite ou de verdade)
      this.fotos = []; // estado ANTES de simular cada quadro (os últimos PALPITE_MAX+2)
      this.resumos = []; // resumo do estado depois de cada quadro múltiplo de HASH_CADA
      this.verificado = this.delay - 1; // até aqui o que foi simulado usou a tecla certa do outro
      this.voltas = 0; // quantas vezes voltou no tempo (para o teste e o canto da tela)
      this.refeitos = 0;
      this.proxResumo = HASH_CADA;
      this.vantagemOutro = 0;
      this.segurou = -99;
      this.adiantado = 0; // média de quantos quadros este PC está à frente do outro
    }
    // quadros à frente da tecla mais nova que chegou do outro (pacote perdido não conta como atraso)
    vantagem() {
      return this.frame - (this.theirMax == null ? this.theirTop : this.theirMax);
    }
    palpite() {
      return this.theirs[this.theirTop] | 0;
    }
    simular(B, f) {
      this.simulando = f; // a tela usa para saber em que quadro a luta acabou
      this.fotos[f] = FF.Snap.salvar(B);
      delete this.fotos[f - PALPITE_MAX - 3];
      delete this.usado[f - 120];
      delete this.mine[f - 120];
      if (f - 120 < this.verificado) delete this.theirs[f - 120];
      const outro = this.theirs[f] !== undefined ? this.theirs[f] : this.palpite();
      this.usado[f] = outro;
      const mine = this.mine[f] | 0;
      const [a, b] = this.slot === 0 ? [mine, outro] : [outro, mine];
      B.inputs[0].virtual.out = FF.Sync.unmask(a);
      B.inputs[1].virtual.out = FF.Sync.unmask(b);
      B.update();
      if ((f + 1) % HASH_CADA === 0) this.resumos[f + 1] = FF.Sync.hash(B);
    }
    // confere os palpites com o que chegou; se errou, volta e refaz em silêncio
    corrigir(B) {
      let errou = -1;
      while (this.verificado + 1 < this.frame && this.theirs[this.verificado + 1] !== undefined) {
        const f = this.verificado + 1;
        if (this.theirs[f] !== this.usado[f]) {
          errou = f;
          break;
        }
        this.verificado = f;
      }
      if (errou >= 0) {
        const foto = this.fotos[errou];
        if (!foto) {
          this.desync = errou; // não deveria acontecer: sem foto não dá para corrigir
          return;
        }
        FF.Snap.restaurar(foto);
        this.voltas++;
        silencio(B, () => {
          for (let f = errou; f < this.frame; f++) {
            this.simular(B, f);
            this.refeitos++;
          }
        });
        while (this.verificado + 1 < this.frame && this.theirs[this.verificado + 1] !== undefined) this.verificado++;
      }
      // resumos dos quadros já confirmados vão para o outro PC
      while (this.proxResumo <= this.verificado + 1 && this.resumos[this.proxResumo] !== undefined) {
        this.check(this.proxResumo, this.resumos[this.proxResumo]);
        delete this.resumos[this.proxResumo];
        this.proxResumo += HASH_CADA;
      }
    }
    passo(B, mask) {
      this.poll(mask);
      this.corrigir(B);
      if (this.desync >= 0) return false;
      // não passa de PALPITE_MAX quadros no escuro. E, se este PC estiver mesmo à frente do outro
      // (comparando as vantagens que cada um vê: a latência entra igual nos dois lados e se
      // cancela), segura um quadro de vez em quando para os dois andarem juntos. A média longa
      // ignora a variação normal da rede: se os dois segurassem por engano, a luta ficaria lenta.
      this.adiantado += ((this.vantagem() - (this.vantagemOutro || 0)) / 2 - this.adiantado) * 0.04;
      const escuro = this.frame - this.theirTop > PALPITE_MAX;
      const segura = escuro || (this.adiantado >= 1.5 && this.frame - this.segurou >= 20);
      if (segura && !escuro) {
        this.segurou = this.frame;
        this.adiantado -= 1; // o efeito da pausa só aparece na medida depois de um ping
      }
      if (segura) {
        this.waiting++;
        if (this.waiting % 6 === 5) this.flush();
        return false;
      }
      this.waiting = 0;
      this.simular(B, this.frame);
      this.frame++;
      return true;
    }
    // tudo que já foi simulado usou a tecla de verdade do outro?
    // até o quadro "ate" (padrão: o último simulado)
    confirmado(ate) {
      return this.verificado >= (ate == null ? this.frame - 1 : ate);
    }
    behind() {
      return 0;
    }
  }

  // um quadro da luta online: grava a tecla local, espera a do outro e simula
  // (devolve false se ficou esperando)
  function passo(B, lock, mask) {
    if (lock.passo) return lock.passo(B, mask);
    lock.poll(mask);
    if (!lock.ready()) return false;
    const [a, b] = lock.take();
    B.inputs[0].virtual.out = FF.Sync.unmask(a); // objeto novo a cada quadro: o sample() compara com o anterior
    B.inputs[1].virtual.out = FF.Sync.unmask(b);
    B.update();
    lock.check(lock.frame, FF.Sync.hash(B));
    return true;
  }

  // ============================================================
  // CONEXÃO: WebRTC DataChannel P2P com PeerJS (sinalização pública e gratuita
  // do PeerJS só para os dois PCs se acharem; a partida vai direto de PC para PC)
  // ============================================================
  const PREFIXO = 'fabricar-fighter-'; // id no servidor público do PeerJS
  // senha da partida (para reconectar): aleatória de verdade quando o navegador tem crypto
  function senha() {
    const c = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto : null;
    if (c) return Array.from(c.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('');
    return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  }
  const STUN = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];

  // PeerJS vem embutido como texto no build e só roda aqui, quando alguém abre o Online
  function carregarPeer() {
    if (window.Peer) return window.Peer;
    const src = window.FF_PEERJS;
    if (!src) throw new Error('PeerJS não veio no build');
    const s = document.createElement('script');
    s.textContent = src;
    document.head.appendChild(s);
    if (!window.Peer) throw new Error('PeerJS não carregou');
    return window.Peer;
  }
  // STUN público + TURN opcional (Configurações: FF.Settings.data.turn = { url, user, pass })
  function ice() {
    const servers = STUN.slice();
    const t = FF.Settings.data.turn;
    if (t && t.url) servers.push({ urls: t.url, username: t.user || '', credential: t.pass || '' });
    return { iceServers: servers };
  }
  // "FAB-4821", "fab4821" ou "4821" → "FAB-4821"
  function normalizar(txt) {
    const d = String(txt || '').replace(/\D/g, '').slice(0, 4);
    return d.length === 4 ? 'FAB-' + d : '';
  }
  const agora = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()); // só para ping/queda, nunca na lógica

  class Sala {
    constructor() {
      this.estado = 'nada'; // abrindo | esperando | conectando | pedido | aguardando | conectado | reconectando | caiu | erro | fechada
      this.erro = '';
      this.codigo = '';
      this.anfitriao = false;
      this.ping = 0;
      this.lock = null; // Lockstep da partida em andamento
      this.handler = null; // a tela atual recebe as mensagens de menu
      this.fila = [];
      this.ultimo = 0;
      this.peer = null;
      this.conn = null;
      this.timer = null;
      this.sessao = ''; // senha da partida, dada pelo anfitrião ao aceitar (para reconectar)
      this.emPartida = false; // durante a luta, cair vira "reconectando"
      this.saiuDeVez = false;
      this.timerVolta = null;
      this.placar = [0, 0]; // série: vitórias do P1 e do P2 nesta sala
      this.ultimoStart = null; // para a revanche direta
    }
    // ---- anfitrião: cria a sala e espera o convidado ----
    async criar() {
      this.anfitriao = true;
      this.estado = 'abrindo';
      this.prazo(20000, 'O servidor de salas do PeerJS não respondeu em 20 s. Tente de novo.');
      let Peer;
      try {
        Peer = carregarPeer();
      } catch (e) {
        return this.falhar('Não deu para carregar a rede: ' + e.message);
      }
      for (let tent = 0; tent < 6 && this.estado === 'abrindo'; tent++) {
        const cod = 'FAB-' + String(1000 + Math.floor(Math.random() * 9000));
        const ok = await this.abrir(Peer, PREFIXO + cod.slice(4));
        if (ok === true) {
          this.codigo = cod;
          this.estado = 'esperando';
          this.peer.on('connection', (c) => {
            if (this.estado === 'reconectando') return this.candidata(c); // só entra quem tiver a senha da partida
            if (this.conn) return void c.close(); // sala cheia
            this.ligar(c);
          });
          return;
        }
        if (ok !== 'unavailable-id') return this.falhar(this.msgErro(ok));
      }
      if (this.estado === 'abrindo') this.falhar('Não achei um código livre. Tente de novo.');
    }
    // ---- convidado: entra pelo código ----
    async entrar(txt) {
      this.anfitriao = false;
      const cod = normalizar(txt);
      if (!cod) return this.falhar('Código inválido: são 4 números (ex.: FAB-4821).');
      this.codigo = cod;
      this.estado = 'conectando';
      this.prazo(20000, 'Não conectou em 20 s. A sala existe? Se sim, a rede bloqueou a ligação direta (veja "TURN" no docs/online.md).');
      let Peer;
      try {
        Peer = carregarPeer();
      } catch (e) {
        return this.falhar('Não deu para carregar a rede: ' + e.message);
      }
      const ok = await this.abrir(Peer, undefined);
      if (ok !== true) return this.falhar(this.msgErro(ok));
      this.ligar(this.peer.connect(PREFIXO + cod.slice(4), { reliable: true, serialization: 'json' }));
    }
    abrir(Peer, id) {
      return new Promise((res) => {
        const p = (this.peer = new Peer(id, { config: ice(), debug: 1 }));
        p.on('open', () => res(true));
        p.on('error', (e) => {
          if (this.estado === 'reconectando' || this.estado === 'fechada') return; // as tentativas de voltar falham até o outro lado aparecer
          if (this.estado === 'abrindo' || (this.estado === 'conectando' && !this.conn)) res(e.type || 'erro');
          else if (e.type === 'peer-unavailable') this.falhar('Sala não encontrada. Confira o código.');
          else if (this.estado !== 'conectado' && this.estado !== 'caiu') this.falhar(this.msgErro(e.type));
          if (id !== undefined && e.type === 'unavailable-id') p.destroy();
        });
        p.on('disconnected', () => {
          // perdeu só o servidor de sinalização: a partida em andamento continua (é direta)
          if (['esperando', 'conectado', 'reconectando', 'pedido'].indexOf(this.estado) >= 0 && !p.destroyed) p.reconnect();
        });
      });
    }
    msgErro(t) {
      return (
        {
          network: 'Sem conexão com o servidor de salas (internet?).',
          'server-error': 'O servidor de salas do PeerJS não respondeu. Tente de novo.',
          'browser-incompatible': 'Este navegador não tem WebRTC.',
          'peer-unavailable': 'Sala não encontrada. Confira o código.',
          'socket-error': 'Caiu a ligação com o servidor de salas.',
          'webrtc': 'Falha no WebRTC.',
        }[t] || 'Erro de rede: ' + t
      );
    }
    ligar(c) {
      this.conn = c;
      c.on('open', () => {
        if (this.conn !== c) return c.close();
        // só o convidado manda a senha (para voltar à partida); o anfitrião nunca a envia
        this.send({ t: 'oi', v: versao(), s: !this.anfitriao && this.estado === 'reconectando' ? this.sessao : undefined });
        this.prender(c);
      });
      // eventos de uma conexão antiga (antes de reconectar) não valem mais
      c.on('data', (d) => this.conn === c && this.recv(d));
      c.on('close', () => this.conn === c && this.cair('O outro jogador saiu.'));
      c.on('error', (e) => this.conn === c && this.cair('Erro na conexão: ' + (e && e.message ? e.message : e)));
    }
    prender(c) {
      this.ultimo = agora();
      if (this.timer) clearInterval(this.timer);
      this.timer = typeof setInterval === 'function' ? setInterval(() => this.vigiar(), 500) : null;
      const pc = c.peerConnection;
      if (pc)
        pc.addEventListener('iceconnectionstatechange', () => {
          if (this.conn !== c) return;
          if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') this.cair('A conexão com o outro jogador caiu.');
        });
    }
    // anfitrião reconectando: a conexão nova só vale depois do "oi" com a senha da partida.
    // Até lá não substitui nada e tudo que ela manda é ignorado; sem senha em 6 s, é fechada.
    candidata(c) {
      const fora = () => {
        try {
          c.close();
        } catch (e) {
          /* já fechada */
        }
      };
      const prazo = typeof setTimeout === 'function' ? setTimeout(() => this.conn !== c && fora(), 6000) : null;
      c.on('data', (d) => {
        if (this.conn === c) return this.recv(d);
        if (!d || d.t !== 'oi' || this.estado !== 'reconectando') return;
        if (d.v !== versao() || typeof d.s !== 'string' || !this.sessao || d.s !== this.sessao) return fora();
        if (prazo) clearTimeout(prazo);
        const velha = this.conn;
        this.conn = c;
        if (velha)
          try {
            velha.close();
          } catch (e) {
            /* já fechada */
          }
        this.prender(c);
        this.send({ t: 'aceito', volta: 1 });
        this.voltou();
      });
      c.on('close', () => this.conn === c && this.cair('O outro jogador saiu.'));
      c.on('error', (e) => this.conn === c && this.cair('Erro na conexão: ' + (e && e.message ? e.message : e)));
    }
    vigiar() {
      if (!this.conn || !this.conn.open) return;
      this.send({ t: 'ping', at: agora() });
      if (this.estado === 'conectado' && agora() - this.ultimo > 8000) this.cair('O outro jogador parou de responder.');
    }
    recv(d) {
      if (!d || typeof d !== 'object') return;
      this.ultimo = agora();
      if (d.t === 'ping') return this.send({ t: 'pong', at: d.at });
      if (d.t === 'pong') {
        const rtt = agora() - d.at;
        this.ping = this.ping ? Math.round(this.ping * 0.7 + rtt * 0.3) : Math.round(rtt);
        return;
      }
      if (d.t === 'oi') {
        if (d.v !== versao()) {
          this.send({ t: 'recusa', v: versao() });
          return this.falhar(`Versões diferentes do jogo (${versao()} aqui, ${d.v} lá). Recarregue a página nos dois PCs.`);
        }
        if (this.estado === 'reconectando') return; // a volta é aceita em candidata() (anfitrião) ou pelo "aceito" (convidado)
        // o anfitrião decide se aceita quem entrou; o convidado espera a resposta
        this.estado = this.anfitriao ? 'pedido' : 'aguardando';
        return this.entregar(d);
      }
      if (d.t === 'aceito' && !this.anfitriao) {
        if (d.volta) return this.voltou();
        if (this.estado !== 'aguardando') return;
        this.sessao = typeof d.s === 'string' ? d.s.slice(0, 40) : '';
        this.estado = 'conectado';
        return;
      }
      if (d.t === 'recusado' && !this.anfitriao) return this.falhar('O anfitrião não aceitou a entrada na sala.');
      if (d.t === 'recusa') return this.falhar(`Versões diferentes do jogo (${versao()} aqui, ${d.v} lá). Recarregue a página nos dois PCs.`);
      if (d.t === 'tchau') {
        this.saiuDeVez = true;
        return this.cair('O outro jogador saiu da partida.');
      }
      if (d.t === 'in' || d.t === 'h') return this.lock && this.lock.onMessage(d); // sem partida: descarta (o reenvio cobre)
      this.entregar(d);
    }
    entregar(d) {
      if (this.handler) this.handler(d);
      else this.fila.push(d);
    }
    // a tela nova pega as mensagens que chegaram enquanto trocava de tela
    ouvir(fn) {
      this.handler = fn;
      const f = this.fila.splice(0);
      // pelo handler atual: uma mensagem do lote pode trocar de tela (ex.: "start")
      for (let i = 0; i < f.length; i++) {
        if (this.handler) this.handler(f[i]);
        else {
          this.fila.push(...f.slice(i));
          break;
        }
      }
    }
    // sem resposta do servidor de salas: não fica preso em "Abrindo"/"Conectando"
    prazo(ms, msg) {
      if (typeof setTimeout !== 'function') return;
      const est = this.estado;
      setTimeout(() => {
        if (this.estado === est) this.falhar(msg);
      }, ms);
    }
    send(o) {
      if (this.conn && this.conn.open) {
        try {
          this.conn.send(o);
        } catch (e) {
          this.cair('Erro ao enviar: ' + e.message);
        }
      }
    }
    // ---- anfitrião: aceita ou recusa quem entrou ----
    aceitar() {
      if (this.estado !== 'pedido') return;
      this.sessao = senha();
      this.send({ t: 'aceito', s: this.sessao });
      this.estado = 'conectado';
    }
    recusar() {
      if (this.estado !== 'pedido') return;
      this.send({ t: 'recusado' });
      const c = this.conn;
      this.conn = null;
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      this.estado = 'esperando';
      if (typeof setTimeout === 'function') setTimeout(() => c && c.close(), 300);
    }
    // ---- reconexão: a conexão caiu no meio da partida (sem "tchau") ----
    reconectar(msg) {
      this.estado = 'reconectando';
      this.erro = msg;
      const velha = this.conn;
      this.conn = null;
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      try {
        if (velha) velha.close();
      } catch (e) {
        /* já fechada */
      }
      const ate = agora() + 20000;
      if (this.timerVolta) clearInterval(this.timerVolta);
      const tentar = () => {
        if (this.estado !== 'reconectando') return clearInterval(this.timerVolta);
        if (agora() > ate) {
          clearInterval(this.timerVolta);
          this.estado = 'conectado'; // para o cair() abaixo valer como final
          this.saiuDeVez = true;
          return this.cair('Não deu para reconectar em 20 s.');
        }
        const p = this.peer;
        if (!p || p.destroyed) return;
        if (p.disconnected) p.reconnect();
        // o convidado liga de novo para o anfitrião (fechando a tentativa anterior); o anfitrião só espera
        else if (!this.anfitriao) {
          const ant = this.conn;
          this.conn = null;
          if (ant)
            try {
              ant.close();
            } catch (e) {
              /* já fechada */
            }
          this.ligar(p.connect(PREFIXO + this.codigo.slice(4), { reliable: true, serialization: 'json' }));
        }
      };
      if (typeof setInterval === 'function') {
        this.timerVolta = setInterval(tentar, 2500);
        setTimeout(() => this.estado === 'reconectando' && tentar(), 300);
      }
    }
    voltou() {
      if (this.timerVolta) clearInterval(this.timerVolta);
      this.timerVolta = null;
      this.estado = 'conectado';
      this.erro = '';
      this.ultimo = agora();
      if (this.lock) this.lock.flush(); // reenvia as entradas desde a última confirmada
    }
    cair(msg) {
      if (this.estado === 'caiu' || this.estado === 'erro' || this.estado === 'fechada') return;
      if (this.estado === 'reconectando') return; // já está tentando voltar
      if (this.emPartida && this.sessao && this.estado === 'conectado' && !this.saiuDeVez) return this.reconectar(msg);
      this.estado = 'caiu';
      this.erro = msg;
      this.limpar();
    }
    falhar(msg) {
      if (this.estado === 'fechada') return;
      this.estado = 'erro';
      this.erro = msg;
      this.limpar();
    }
    // sair por vontade própria: avisa o outro lado
    fechar() {
      if (this.estado === 'conectado' || this.estado === 'pedido' || this.estado === 'aguardando') this.send({ t: 'tchau' });
      this.estado = 'fechada';
      if (typeof setTimeout === 'function') setTimeout(() => this.limpar(), 200);
      else this.limpar();
    }
    limpar() {
      if (this.timer) clearInterval(this.timer);
      if (this.timerVolta) clearInterval(this.timerVolta);
      this.timer = null;
      this.timerVolta = null;
      try {
        if (this.conn) this.conn.close();
      } catch (e) {
        /* já fechada */
      }
      try {
        if (this.peer && !this.peer.destroyed) this.peer.destroy();
      } catch (e) {
        /* já destruído */
      }
    }
  }

  return { ATRASO, REDUNDANCIA, HASH_CADA, PALPITE_MAX, Lockstep, Rollback, silencio, versao, mascaraLocal, passo, Sala, normalizar, ice };
})();
