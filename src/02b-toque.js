// ============================================================
// CONTROLES DE TOQUE (celular e tablet) — direcional e botões
// por cima da tela. Não criam um caminho novo de entrada: cada
// toque aperta e solta as mesmas teclas do Jogador 1 (as do
// FF.Settings, inclusive se forem remapeadas), então menus, luta,
// online e rollback continuam iguais.
// ============================================================
FF.Toque = (function () {
  const T = { ativo: false };
  // ação do jogador -> rótulo e lugar; "tecla:X" aperta um código fixo (menus)
  const LUTA = [
    { a: 'lp', r: 'Soco', l: 'F', c: 'soco' },
    { a: 'mp', r: 'Soco', l: 'M', c: 'soco' },
    { a: 'hp', r: 'Soco', l: 'FT', c: 'soco' },
    { a: 'lk', r: 'Chute', l: 'F', c: 'chute' },
    { a: 'mk', r: 'Chute', l: 'M', c: 'chute' },
    { a: 'hk', r: 'Chute', l: 'FT', c: 'chute' },
  ];
  const EXTRAS = [
    { a: 'grab', r: 'Agarrar', c: 'extra' },
    { a: 'sp1', r: 'Especial', c: 'extra' },
    { a: 'sup', r: 'Super', c: 'super' },
  ];
  let raiz, dpad, nub, botoesLuta, botoesMenu, girar, teclado, tela, pausa;
  const segurando = new Map(); // pointerId -> [códigos]
  let dirCodigos = []; // teclas do direcional apertadas agora
  let modo = '';

  function codigo(acao) {
    if (acao.indexOf('tecla:') === 0) return acao.slice(6);
    const b = FF.Settings.data.bindings.p1[acao];
    return b && b[0];
  }
  function aperta(cod) {
    if (!cod) return;
    if (!FF.Input.keys.has(cod)) FF.Input.injeta(cod, true);
  }
  function solta(cod) {
    if (cod) FF.Input.injeta(cod, false);
  }

  const css = `
#toque { position: fixed; inset: 0; pointer-events: none; z-index: 5; font-family: 'Chakra Petch', system-ui, sans-serif;
  -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
#toque * { box-sizing: border-box; }
#toque .bt { pointer-events: auto; touch-action: none; position: absolute; display: flex; flex-direction: column; align-items: center;
  justify-content: center; border-radius: 50%; color: #fff; font-weight: 700; line-height: 1; text-shadow: 0 1px 2px #000a;
  background: rgba(20, 24, 60, 0.42); border: 2px solid rgba(255, 255, 255, 0.35);
  transition: transform 90ms ease-out, background 90ms ease-out; }
#toque .bt small { font-size: 10px; opacity: 0.85; font-weight: 600; letter-spacing: 0.02em; }
#toque .bt b { font-size: 15px; }
#toque .bt.on { transform: scale(0.92); background: rgba(255, 255, 255, 0.32); }
#toque .soco { border-color: rgba(255, 196, 80, 0.75); }
#toque .chute { border-color: rgba(90, 220, 255, 0.75); }
#toque .extra { border-color: rgba(200, 160, 255, 0.75); }
#toque .super { border-color: rgba(255, 110, 60, 0.9); background: rgba(120, 30, 10, 0.45); }
#toque .dpad { pointer-events: auto; touch-action: none; position: absolute; border-radius: 50%;
  background: radial-gradient(circle, rgba(255,255,255,0.08) 0 30%, rgba(20,24,60,0.38) 31% 100%); border: 2px solid rgba(255,255,255,0.3); }
#toque .nub { position: absolute; left: 50%; top: 50%; width: 42%; height: 42%; margin: -21% 0 0 -21%; border-radius: 50%;
  background: rgba(255,255,255,0.35); border: 2px solid rgba(255,255,255,0.6); transition: transform 60ms linear; }
#toque .topo { pointer-events: auto; touch-action: manipulation; position: absolute; top: calc(max(6px, env(safe-area-inset-top)) + 15vh);
  padding: 6px 10px; border-radius: 10px; color: #fff; font-size: 12px; font-weight: 700; background: rgba(20,24,60,0.55);
  border: 1px solid rgba(255,255,255,0.35); }
#toque .topo.on { background: rgba(255,255,255,0.3); }
#toque .girar { position: fixed; inset: 0; display: none; align-items: center; justify-content: center; flex-direction: column; gap: 12px;
  background: #0A0C24f2; color: #fff; font-size: 18px; text-align: center; padding: 24px; pointer-events: auto; }
#toque .girar span { font-size: 48px; }
#toque .teclado { position: absolute; left: 50%; bottom: max(10px, env(safe-area-inset-bottom)); transform: translateX(-50%);
  display: none; grid-template-columns: repeat(6, 52px); gap: 8px; pointer-events: auto; }
#toque .teclado .bt { position: static; border-radius: 12px; height: 46px; }
@media (orientation: portrait) { #toque.ligado .girar { display: flex; } }
`;

  function botao(cls, html, acao) {
    const el = document.createElement('div');
    el.className = 'bt ' + cls;
    el.innerHTML = html;
    el.setAttribute('role', 'button');
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
      const cod = typeof acao === 'function' ? acao() : codigo(acao);
      aperta(cod);
      segurando.set(e.pointerId, [cod]);
      el.classList.add('on');
      if (navigator.vibrate) try { navigator.vibrate(8); } catch (err) { /* sem vibração */ }
    });
    const fim = (e) => {
      const cods = segurando.get(e.pointerId) || [];
      cods.forEach(solta);
      segurando.delete(e.pointerId);
      el.classList.remove('on');
    };
    el.addEventListener('pointerup', fim);
    el.addEventListener('pointercancel', fim);
    el.addEventListener('lostpointercapture', fim);
    return el;
  }

  // direcional analógico de 8 direções: o dedo pode deslizar sem levantar
  function montaDpad() {
    dpad = document.createElement('div');
    dpad.className = 'dpad';
    nub = document.createElement('div');
    nub.className = 'nub';
    dpad.appendChild(nub);
    let dono = null;
    // código secreto no toque: uma volta inteira no analógico, sem soltar, na seleção libera o Lucas
    // (o mesmo que L U C no teclado ou ◯ + △ no controle)
    let giro = 0, angAnt = null;
    const confereGiro = (ang) => {
      if (angAnt != null) {
        let d = ang - angAnt;
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        giro += d;
      }
      angAnt = ang;
      if (Math.abs(giro) < Math.PI * 2) return;
      giro = 0;
      const cena = FF.Scenes && FF.Scenes.current && FF.Scenes.current();
      if (cena && FF.Scenes.Select && cena instanceof FF.Scenes.Select && cena.revealSecret) cena.revealSecret();
    };
    const mover = (e) => {
      const r = dpad.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      nub.style.transform = `translate(${dx * 70}%, ${dy * 70}%)`;
      const quer = [];
      if (len > 0.28) {
        const ang = Math.atan2(dy, dx); // 0 = direita, +y = baixo
        confereGiro(ang);
        const s = Math.round(ang / (Math.PI / 4)); // 8 setores
        const set = { 0: ['right'], 1: ['right', 'down'], 2: ['down'], 3: ['left', 'down'], 4: ['left'], '-4': ['left'], '-3': ['left', 'up'], '-2': ['up'], '-1': ['right', 'up'] }[s] || [];
        for (const a of set) quer.push(codigo(a));
      } else angAnt = null; // passou pelo centro: não conta como giro
      for (const c of dirCodigos) if (!quer.includes(c)) solta(c);
      for (const c of quer) if (!dirCodigos.includes(c)) aperta(c);
      dirCodigos = quer;
    };
    const larga = () => {
      for (const c of dirCodigos) solta(c);
      dirCodigos = [];
      dono = null;
      giro = 0;
      angAnt = null;
      nub.style.transform = '';
    };
    dpad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dono = e.pointerId;
      dpad.setPointerCapture && dpad.setPointerCapture(e.pointerId);
      mover(e);
    });
    dpad.addEventListener('pointermove', (e) => { if (e.pointerId === dono) mover(e); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) dpad.addEventListener(ev, (e) => { if (e.pointerId === dono) larga(); });
    T.largaDpad = larga;
    return dpad;
  }

  function topo(texto, lado, acao) {
    const el = document.createElement('div');
    el.className = 'topo';
    el.textContent = texto;
    el.style[lado] = `max(10px, env(safe-area-inset-${lado}))`;
    // a ação vai no click (soltar o dedo): só ele vale como gesto do usuário para tela cheia
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.classList.add('on');
    });
    el.addEventListener('click', acao);
    const fim = () => el.classList.remove('on');
    el.addEventListener('pointerup', fim);
    el.addEventListener('pointercancel', fim);
    return el;
  }
  function toca(cod) {
    // aperta e solta no quadro seguinte (o menu lê a fila; a luta precisa ver a tecla descer)
    aperta(cod);
    setTimeout(() => solta(cod), 90);
  }

  function monta() {
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
    raiz = document.createElement('div');
    raiz.id = 'toque';
    raiz.setAttribute('aria-hidden', 'true');
    raiz.appendChild(montaDpad());

    botoesLuta = document.createElement('div');
    for (const b of LUTA) botoesLuta.appendChild(botao(b.c, `<small>${b.r}</small><b>${b.l}</b>`, b.a));
    for (const b of EXTRAS) botoesLuta.appendChild(botao(b.c, `<small>${b.r}</small>`, b.a));
    raiz.appendChild(botoesLuta);

    botoesMenu = document.createElement('div');
    botoesMenu.appendChild(botao('soco', '<b>OK</b>', 'tecla:Enter'));
    botoesMenu.appendChild(botao('chute', '<small>Voltar</small>', 'tecla:Escape'));
    raiz.appendChild(botoesMenu);

    pausa = topo('❚❚ Pausa', 'right', () => toca('Escape'));
    raiz.appendChild(pausa);
    if (document.fullscreenEnabled) {
      tela = topo('Tela cheia', 'left', () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else
          document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => {
            if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
          }).catch(() => {});
      });
      raiz.appendChild(tela);
    }

    // código da sala do online: teclado numérico próprio (o do sistema cobriria a tela)
    teclado = document.createElement('div');
    teclado.className = 'teclado';
    for (let d = 1; d <= 9; d++) teclado.appendChild(botao('extra', `<b>${d}</b>`, 'tecla:Digit' + d));
    teclado.appendChild(botao('extra', '<b>0</b>', 'tecla:Digit0'));
    teclado.appendChild(botao('chute', '<small>Apagar</small>', 'tecla:Backspace'));
    teclado.appendChild(botao('soco', '<b>OK</b>', 'tecla:Enter'));
    raiz.appendChild(teclado);

    girar = document.createElement('div');
    girar.className = 'girar';
    girar.innerHTML = '<span>↻</span>Gire o celular para jogar deitado.';
    raiz.appendChild(girar);
    document.body.appendChild(raiz);
    posiciona();
    window.addEventListener('resize', posiciona);
    // largar tudo se a página perder o foco (ligação, troca de app)
    const largaTudo = () => {
      for (const cods of segurando.values()) cods.forEach(solta);
      segurando.clear();
      if (T.largaDpad) T.largaDpad();
      raiz.querySelectorAll('.on').forEach((e) => e.classList.remove('on'));
    };
    window.addEventListener('blur', largaTudo);
    // o áudio só destrava ao soltar o dedo (pointerdown não conta como gesto no celular)
    const destrava = () => FF.Audio.init();
    window.addEventListener('pointerup', destrava, { passive: true });
    window.addEventListener('touchend', destrava, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) largaTudo(); });
    requestAnimationFrame(atualiza);
  }

  // tamanhos pela menor dimensão da tela (celular deitado ~360–430 px de altura)
  function posiciona() {
    const h = Math.min(window.innerHeight, window.innerWidth);
    const u = Math.max(44, Math.min(78, h * 0.15)); // botão
    const m = Math.max(10, h * 0.03);
    const seg = (lado) => `max(${m}px, env(safe-area-inset-${lado}))`;
    const d = Math.min(u * 2.6, h * 0.46);
    Object.assign(dpad.style, { width: d + 'px', height: d + 'px', left: seg('left'), bottom: seg('bottom') });
    // grade 3 colunas: socos em cima, chutes embaixo, extras à esquerda dos socos
    const bs = botoesLuta.children;
    const pos = [
      [2, 1], [1, 1], [0, 1], // lp mp hp (da direita para a esquerda)
      [2, 0], [1, 0], [0, 0], // lk mk hk
      [3, 0.5], [3, 1.6], [2, 2.3], // agarrar, especial, super
    ];
    for (let i = 0; i < bs.length; i++) {
      const [c, l] = pos[i];
      Object.assign(bs[i].style, {
        width: u + 'px', height: u + 'px',
        right: `calc(${seg('right')} + ${c * (u + 6)}px)`,
        bottom: `calc(${seg('bottom')} + ${l * (u + 6)}px)`,
      });
    }
    const ms = botoesMenu.children;
    for (let i = 0; i < ms.length; i++)
      Object.assign(ms[i].style, { width: u + 'px', height: u + 'px', right: `calc(${seg('right')} + ${(1 - i) * (u + 10)}px)`, bottom: `calc(${seg('bottom')} + ${i * (u * 0.6)}px)` });
  }

  function atualiza() {
    const cena = FF.Scenes && FF.Scenes.current && FF.Scenes.current();
    const luta = !!(cena && cena.battle && !cena.battle.paused);
    const digitando = !!(cena && cena.digitando);
    const novo = digitando ? 'codigo' : luta ? 'luta' : 'menu';
    if (novo !== modo) {
      modo = novo;
      FF.Input.mouse.click = false; // toque perdido na tela durante a luta não vira clique no menu seguinte
      botoesLuta.style.display = modo === 'luta' ? '' : 'none';
      botoesMenu.style.display = modo === 'menu' ? '' : 'none';
      dpad.style.display = modo === 'codigo' ? 'none' : '';
      teclado.style.display = modo === 'codigo' ? 'grid' : 'none';
      pausa.style.display = modo === 'luta' ? '' : 'none';
    }
    requestAnimationFrame(atualiza);
  }

  T.ligar = function () {
    if (T.ativo) return;
    T.ativo = true;
    if (!raiz) monta();
    raiz.classList.add('ligado');
    raiz.style.display = '';
  };
  T.desligar = function () {
    if (!raiz) return;
    T.ativo = false;
    raiz.classList.remove('ligado');
    raiz.style.display = 'none';
  };

  // liga sozinho em tela de toque (pela capacidade, não pelo aparelho) ou no primeiro toque;
  // some se a pessoa usar teclado ou controle
  T.init = function () {
    if (typeof window === 'undefined' || !window.matchMedia || !document.body) return;
    const grosso = window.matchMedia('(pointer: coarse)').matches;
    if (FF.Settings.data.toque === 'nunca') return;
    if (grosso || FF.Settings.data.toque === 'sempre') T.ligar();
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && FF.Settings.data.toque !== 'nunca') T.ligar();
    }, { capture: true, passive: true });
    window.addEventListener('keydown', (e) => {
      if (T.ativo && e.isTrusted && FF.Settings.data.toque !== 'sempre') T.desligar();
    });
  };
  return T;
})();
