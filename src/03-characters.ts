// ============================================================
// PERSONAGENS — atributos, dimensões, golpes (frame data) e falas
// Caixas de golpe: [x à frente, y (negativo = acima do pé), largura, altura]
// ============================================================
FF.Chars = (function () {
  const LV: Record<Nivel, NivelDef> = {
    light: { hitstun: 13, blockstun: 9, push: 9, hitstop: 6, stun: 5, sfx: 'L' },
    medium: { hitstun: 17, blockstun: 12, push: 11, hitstop: 8, stun: 8, sfx: 'M' },
    heavy: { hitstun: 21, blockstun: 15, push: 14, hitstop: 11, stun: 12, sfx: 'H' },
  };

  // golpe normal genérico
  function N(name: string, anim: string, startup: number, active: number, recovery: number, dmg: number, level: Nivel, box: Caixa, opt?: any): Move {
    const lv = LV[level];
    const isKick = /kick|sweep|poke/i.test(anim) || /k$/.test(opt && opt.btn ? opt.btn : '');
    const hit = Object.assign(
      {
        f0: startup, f1: startup + active - 1, box, dmg, level, height: 'mid',
        hitstun: lv.hitstun, blockstun: lv.blockstun, push: lv.push, hitstop: lv.hitstop, stun: lv.stun,
        sfx: (isKick ? 'kick' : 'punch') + lv.sfx,
      },
      (opt && opt.hit) || {}
    );
    return Object.assign(
      {
        name, anim, kind: 'normal', level, startup, total: startup + active + recovery,
        hits: [hit], cancel: level === 'heavy' ? 'special' : 'chain',
      },
      opt || {},
      { hit: undefined }
    );
  }

  // escala os normais de um personagem (alcance, altura e velocidade)
  function scaleMoves(moves: Record<string, Move>, sx: number, sy: number, slow: Partial<Record<Nivel, number>>): Record<string, Move> {
    const out: Record<string, Move> = {};
    for (const k in moves) {
      const m = JSON.parse(JSON.stringify(moves[k]));
      const add = slow[m.level] || 0;
      m.startup += add;
      m.total += add + Math.round(add * 0.6);
      m.hits.forEach((h) => {
        h.f0 += add;
        h.f1 += add;
        h.box = [Math.round(h.box[0] * sx), Math.round(h.box[1] * sy), Math.round(h.box[2] * sx), Math.round(h.box[3] * sy)];
      });
      out[k] = m;
    }
    return out;
  }

  // normais base (proporções do Andinho)
  const BASE: Record<string, Move> = {
    lp: N('Jab', 'jab', 3, 2, 7, 3, 'light', [28, -268, 98, 36]),
    mp: N('Direto', 'straight', 5, 3, 11, 5, 'medium', [32, -268, 120, 40]),
    hp: N('Gancho', 'hook', 8, 4, 18, 8, 'heavy', [30, -285, 128, 56]),
    lk: N('Chute curto', 'kickLow', 4, 3, 8, 3, 'light', [24, -132, 108, 44], { hit: { sfx: 'kickL' } }),
    mk: N('Chute médio', 'kickMid', 6, 3, 14, 6, 'medium', [28, -215, 136, 48], { hit: { sfx: 'kickM' } }),
    hk: N('Chute alto', 'kickHigh', 9, 4, 19, 9, 'heavy', [26, -300, 146, 64], { cancel: null, hit: { sfx: 'kickH', kbBig: true } }),
    clp: N('Jab baixo', 'cJab', 3, 2, 7, 3, 'light', [26, -186, 96, 32]),
    cmp: N('Soco baixo', 'cPunch', 5, 3, 11, 5, 'medium', [28, -192, 116, 38]),
    chp: N('Upper lançador', 'cUpper', 6, 4, 21, 8, 'heavy', [6, -340, 96, 160], { jumpCancel: true, hit: { launch: true } }),
    clk: N('Rasteira curta', 'cKickLow', 4, 2, 8, 3, 'light', [24, -52, 108, 42], { hit: { height: 'low', sfx: 'kickL' } }),
    cmk: N('Rasteira média', 'cPoke', 6, 3, 14, 5, 'medium', [28, -52, 142, 42], { cancel: 'special', hit: { height: 'low', sfx: 'kickM' } }),
    chk: N('Rasteira', 'sweep', 8, 3, 23, 8, 'heavy', [26, -46, 166, 44], { cancel: null, hit: { height: 'low', knockdown: true, sfx: 'kickH' } }),
    jlp: N('Soco aéreo', 'airPunch', 4, 7, 5, 3, 'light', [18, -235, 96, 76], { air: true, hit: { height: 'overhead' } }),
    jmp: N('Soco aéreo médio', 'airPunch', 6, 6, 8, 5, 'medium', [20, -230, 112, 84], { air: true, hit: { height: 'overhead' } }),
    jhp: N('Martelada aérea', 'airHammer', 8, 6, 10, 8, 'heavy', [10, -250, 128, 110], { air: true, cancel: null, hit: { height: 'overhead' } }),
    jlk: N('Chute aéreo', 'airKick', 4, 8, 5, 3, 'light', [14, -140, 104, 72], { air: true, hit: { height: 'overhead', sfx: 'kickL' } }),
    jmk: N('Chute aéreo médio', 'airKick', 6, 6, 8, 6, 'medium', [14, -140, 124, 82], { air: true, hit: { height: 'overhead', sfx: 'kickM' } }),
    jhk: N('Voadora', 'airKickH', 8, 7, 10, 9, 'heavy', [10, -160, 146, 94], { air: true, cancel: null, hit: { height: 'overhead', sfx: 'kickH' } }),
  };
  BASE.lp.chainable = true;
  BASE.lk.chainable = true;
  BASE.clp.chainable = true;
  BASE.clk.chainable = true;

  const THROW: Move = {
    name: 'Agarrão', anim: 'throwTry', kind: 'throw', level: 'heavy', startup: 4, total: 26,
    hits: [], range: 150, dmg: 10, cancel: null,
  };

  // ---------------- ANDINHO ----------------
  const andinho: CharacterDef = {
    id: 'andinho',
    name: 'ANDINHO',
    title: 'Dev full stack, movido a café e prompt',
    stats: { str: 65, spd: 95, def: 60, int: 100 },
    hp: 100,
    dims: { thigh: 72, shin: 70, torso: 108, upper: 56, fore: 54, head: 31, neck: 12, hipW: 28, chest: 80, waist: 58, limbW: [26, 22, 32, 27] },
    width: 82, height: 330,
    walkF: 7.4, walkB: 5.8, jumpV: -27.5, jumpX: 8.6, gravity: 1.38, jumpSquat: 3,
    dashF: { frames: 15, speed: 25 }, dashB: { frames: 19, speed: 21, invuln: 7 },
    buffer: 7, stunMax: 58,
    colors: { main: '#19A7A0', shade: '#0F6E6A', light: '#5FE0D2', pants: '#2D4372', pantsShade: '#1E2D52', skin: '#EDB48A', skinShade: '#C98B63', hair: '#2B1D16', accent: '#FFC531', shoe: '#F3F6FF', shoeAccent: '#E8323C' },
    alt: { main: '#7B5CFF', shade: '#4A33B5', light: '#B9A6FF', pants: '#3A3A44', pantsShade: '#26262E' },
    portraitTint: '#19A7A0',
    build: 'slim', sleeves: 'long', heavy: false,
    look: { trail: '#4DF3E8', glow: 'rgba(77,243,232,0.10)', meter: ['#4DF3E8', '#9B6BFF'], intro: 'introA', win: 'winA', nameColor: '#5FE0D2' },
    role: 'Dev full stack',
    ai: { superMaxDist: 1300, superMinHp: 0, superMaxHp: 100 },
    super: 'cladiio',
    superName: 'Cladiio AI',
    superDesc: 'Abre o notebook e invoca o Cladiio: 5 golpes de 6 de dano (30 no total). O último arremessa o rival.',
    secondaryName: 'Modo Debug (I+K)',
    voice: { pitch: 1.3, rate: 1.18 },
    lines: {
      intro: 'Vou resolver isso com inteligência artificial!',
      super: 'CLADIIO, EXECUTA!',
      ready: 'Já mandei o prompt!',
      hit: 'Isso aí é bug de produção!',
      win: 'Nem precisei fazer code review!',
    },
    specialList: [
      { id: 'stack', key: 'sp4', motion: [4, 1, 2, 3, 6], win: 26, btn: 'any', label: 'Meia-lua + ataque', name: 'Stack Overflow' },
      { id: 'hotfix', strong: true, key: 'sp2', motion: [6, 2, 3], win: 18, btn: 'p', label: 'Frente, baixo, diagonal + soco', name: 'Hotfix Uppercut' },
      { id: 'deploy', proj: true, key: 'sp1', motion: [2, 3, 6], win: 18, btn: 'p', label: '¼ lua p/ frente + soco', name: 'Deploy em Produção' },
      { id: 'refactor', key: 'sp3', motion: [2, 1, 4], win: 18, btn: 'k', label: '¼ lua p/ trás + chute', name: 'Refactor Slide' },
    ],
  };
  andinho.moves = Object.assign({}, JSON.parse(JSON.stringify(BASE)), { throw: Object.assign({}, THROW) });

  // ---------------- MARCELÃO ----------------
  const marcelao: CharacterDef = {
    id: 'marcelao',
    name: 'MARCELÃO',
    title: '50 anos, 100% shape, 0% paciência',
    stats: { str: 100, spd: 60, def: 90, int: 70 },
    hp: 100,
    dims: { thigh: 86, shin: 82, torso: 138, upper: 70, fore: 64, head: 34, neck: 14, hipW: 38, chest: 132, waist: 84, limbW: [44, 36, 46, 38] },
    width: 124, height: 392,
    walkF: 4.6, walkB: 3.9, jumpV: -24.5, jumpX: 6.6, gravity: 1.5, jumpSquat: 5,
    dashF: { frames: 20, speed: 19 }, dashB: { frames: 22, speed: 16, invuln: 5 },
    buffer: 6, stunMax: 72,
    colors: { main: '#D7263D', shade: '#8E1626', light: '#FF6A78', pants: '#23232F', pantsShade: '#15151D', skin: '#F4CDB2', skinShade: '#D9A588', hair: '#17171C', accent: '#FFC531', shoe: '#2A2A33', shoeAccent: '#F3F6FF' },
    alt: { main: '#2C9A4A', shade: '#1B6230', light: '#6FD98B', pants: '#2B2B3B', pantsShade: '#1A1A26' },
    portraitTint: '#D7263D',
    build: 'muscle', sleeves: 'none', heavy: true,
    look: { trail: '#FF6A78', glow: 'rgba(232,50,60,0.10)', meter: ['#FFC531', '#E8323C'], intro: 'introM', win: 'winM', nameColor: '#FF6A78' },
    role: 'Força bruta',
    ai: { superMaxDist: 1100, superMinHp: 0, superMaxHp: 100, lowHpAny: 45 },
    super: 'uber',
    superName: 'Chama o Uber',
    superDesc: 'Liga pro Vitor, os dois embarcam num Uber e passam por cima do rival 4 vezes (7 de dano cada, 28 no total). Pega a tela toda; quem estiver no alto do pulo escapa.',
    secondaryName: 'Soco Blindado (I+K)',
    voice: { pitch: 0.45, rate: 0.95 },
    lines: {
      intro: 'Aqui é força bruta!',
      super: 'VITOR, CHAMA O UBER!',
      ready: 'Já pedi o Uber.',
      hit: 'Respeita os cinquenta!',
      win: 'Nem inteligência artificial me derruba!',
    },
    specialList: [
      { id: 'abraco', key: 'sp4', motion: [4, 1, 2, 3, 6], win: 26, btn: 'any', label: 'Meia-lua + ataque', name: 'Abraço de Urso' },
      { id: 'upper', strong: true, key: 'sp2', motion: [6, 2, 3], win: 18, btn: 'p', label: 'Frente, baixo, diagonal + soco', name: 'Upper do Supino' },
      { id: 'wave', proj: true, key: 'sp1', motion: [2, 3, 6], win: 18, btn: 'p', label: '¼ lua p/ frente + soco', name: 'Onda do Supino' },
      { id: 'ombrada', key: 'sp3', motion: [2, 1, 4], win: 18, btn: 'k', label: '¼ lua p/ trás + chute', name: 'Ombrada Tanque' },
    ],
  };
  marcelao.moves = Object.assign(
    {},
    scaleMoves(BASE, 1.2, 1.17, { light: 2, medium: 2, heavy: 3 }),
    { throw: Object.assign({}, THROW, { range: 175, startup: 5, total: 30 }) }
  );
  marcelao.moves.hk.anim = 'kickHigh';
  marcelao.moves.hp.anim = 'hammer';

  // ---------------- JAILSON (QA) ----------------
  const jailson: CharacterDef = {
    id: 'jailson',
    name: 'JAILSON',
    title: 'QA de carteirinha, testa tudo (menos o sono)',
    role: 'QA',
    stats: { str: 55, spd: 90, def: 60, int: 85 },
    hp: 95,
    dims: { thigh: 60, shin: 58, torso: 92, upper: 47, fore: 45, head: 30, neck: 10, hipW: 28, chest: 74, waist: 68, limbW: [24, 21, 30, 25] },
    width: 74, height: 282,
    walkF: 7.1, walkB: 5.7, jumpV: -26, jumpX: 8.3, gravity: 1.36, jumpSquat: 3,
    dashF: { frames: 14, speed: 24 }, dashB: { frames: 18, speed: 21, invuln: 8 },
    buffer: 7, stunMax: 52,
    colors: { main: '#6DBE45', shade: '#437C26', light: '#C4F59E', pants: '#B89C6A', pantsShade: '#8A744E', skin: '#F8DCC9', skinShade: '#DDB29C', hair: '#5A3B26', accent: '#E8323C', shoe: '#3A3A44', shoeAccent: '#F3F6FF' },
    alt: { main: '#F08BB4', shade: '#B4567E', light: '#FFD1E3', pants: '#6E7A8A', pantsShade: '#4C5664' },
    portraitTint: '#6DBE45',
    build: 'slim', sleeves: 'short', heavy: false,
    look: { trail: '#C4F59E', glow: 'rgba(109,190,69,0.12)', meter: ['#C4F59E', '#2F9E5B'], intro: 'introJ', win: 'winJ', nameColor: '#A6E77E' },
    ai: { superMaxDist: 9999, superMinDist: 380, superMaxHp: 70 },
    super: 'tester',
    superName: 'Tester Culposo',
    superDesc: 'Vai abrir uma HU, pega no sono e recupera 25 de vida em 4 segundos. Apanha dormindo, mas não acorda.',
    secondaryName: 'Cenário de Teste (I+K)',
    voice: { pitch: 1.5, rate: 1.2 },
    lines: {
      intro: 'Vou abrir uma HU.',
      super: 'Tester Culposo!',
      ready: 'Só mais um teste...',
      hit: 'QA também sofre.',
      win: 'Dormir também faz parte do processo.',
    },
    specialList: [
      { id: 'bateria', key: 'sp4', motion: [4, 1, 2, 3, 6], win: 26, btn: 'any', label: 'Meia-lua + ataque', name: 'Bateria de Testes' },
      { id: 'regressao', strong: true, key: 'sp2', motion: [6, 2, 3], win: 18, btn: 'p', label: 'Frente, baixo, diagonal + soco', name: 'Teste de Regressão' },
      { id: 'bugreport', proj: true, key: 'sp1', motion: [2, 3, 6], win: 18, btn: 'p', label: '¼ lua p/ frente + soco', name: 'Bug Report' },
      { id: 'homolog', key: 'sp3', motion: [2, 1, 4], win: 18, btn: 'k', label: '¼ lua p/ trás + chute', name: 'Rasteira de Homologação' },
    ],
  };
  jailson.moves = Object.assign({}, scaleMoves(BASE, 0.86, 0.85, { light: 0, medium: 0, heavy: -1 }), { throw: Object.assign({}, THROW, { range: 135 }) });

  // ---------------- CIGARRÃO (PHP e fumaça) ----------------
  const cigarrao: CharacterDef = {
    id: 'cigarrao',
    name: 'CIGARRÃO',
    title: 'Um cigarro inteiro de pé: brasa na cabeça, filtro na cintura e PHP no coração',
    role: 'Dev PHP (fumante)',
    stats: { str: 78, spd: 72, def: 68, int: 88 },
    hp: 100,
    dims: { thigh: 72, shin: 70, torso: 110, upper: 57, fore: 54, head: 33, neck: 12, hipW: 32, chest: 98, waist: 92, limbW: [29, 25, 36, 30] },
    width: 96, height: 334,
    walkF: 6.0, walkB: 4.9, jumpV: -26.5, jumpX: 7.7, gravity: 1.42, jumpSquat: 4,
    dashF: { frames: 17, speed: 22 }, dashB: { frames: 20, speed: 19, invuln: 6 },
    buffer: 7, stunMax: 62,
    // main/shade/pants: papel; filter: filtro; skinShade: papel queimado; accent: brasa
    colors: { main: '#EFE8D8', shade: '#D8CDB6', light: '#FFF6E2', pants: '#E6DECB', pantsShade: '#CFC4AC', filter: '#D98A32', filterShade: '#A8601C', skin: '#EFE8D8', skinShade: '#4A2E1C', hair: '#3A302B', accent: '#FF6A1A', shoe: '#EFE8D8', shoeAccent: '#4A2E1C' },
    alt: { main: '#2B2B30', shade: '#1C1C21', light: '#55555E', pants: '#26262B', pantsShade: '#1A1A1E', filter: '#E9E4D6', filterShade: '#BDB6A4', accent: '#5CF2FF' },
    portraitTint: '#A8521C',
    build: 'cigarro', sleeves: 'short', heavy: false,
    look: { trail: '#FFB070', glow: 'rgba(255,106,26,0.16)', meter: ['#FFD36A', '#FF6A1A'], intro: 'introT', win: 'winT', nameColor: '#FFB070' },
    ai: { superMaxDist: 1000, superMinHp: 0, superMaxHp: 100 },
    super: 'fumada',
    superName: 'Gaiola de Fumaça',
    superDesc: 'Atiça a própria brasa e sopra uma nuvem no rival: ele fica 4 s preso numa gaiola de fumaça perdendo 30 de vida e, ao sair, perde mais 2 por segundo por 6 s.',
    secondaryName: 'Echo na Cara (I+K)',
    voice: { pitch: 0.75, rate: 0.92 },
    lines: {
      intro: 'Cigarrão na área. PHP e fumaça.',
      super: 'Hora da fumada',
      ready: 'Agora vai.',
      hit: 'Segura essa.',
      win: 'Isso aqui aumenta meu dano.',
    },
    specialList: [
      { id: 'trycatch', key: 'sp4', motion: [4, 1, 2, 3, 6], win: 26, btn: 'any', label: 'Meia-lua + ataque', name: 'Try/Catch' },
      { id: 'sextafeira', strong: true, key: 'sp2', motion: [6, 2, 3], win: 18, btn: 'p', label: 'Frente, baixo, diagonal + soco', name: 'Deploy de Sexta' },
      { id: 'baforada', proj: true, key: 'sp1', motion: [2, 3, 6], win: 18, btn: 'p', label: '¼ lua p/ frente + soco', name: 'Baforada' },
      { id: 'composer', key: 'sp3', motion: [2, 1, 4], win: 18, btn: 'k', label: '¼ lua p/ trás + chute', name: 'Composer Install' },
    ],
  };
  cigarrao.moves = Object.assign({}, scaleMoves(BASE, 1.04, 1.0, { light: 1, medium: 1, heavy: 1 }), { throw: Object.assign({}, THROW, { range: 155 }) });

  // ---------------- MARCUS (o Michelin) ----------------
  const marcus: CharacterDef = {
    id: 'marcus',
    name: 'MARCUS',
    title: 'Dev back-end, o Michelin: compila, carrega e sai rolando',
    role: 'Dev back-end',
    stats: { str: 80, spd: 68, def: 78, int: 74 },
    hp: 100,
    dims: { thigh: 72, shin: 70, torso: 112, upper: 56, fore: 54, head: 33, neck: 12, hipW: 34, chest: 104, waist: 112, limbW: [30, 26, 38, 31] },
    width: 104, height: 340,
    walkF: 5.4, walkB: 4.5, jumpV: -25.5, jumpX: 7.2, gravity: 1.46, jumpSquat: 4,
    dashF: { frames: 18, speed: 21 }, dashB: { frames: 20, speed: 18, invuln: 6 },
    buffer: 7, stunMax: 66,
    colors: { main: '#24252D', shade: '#15161C', light: '#5A5D6E', pants: '#4A72B8', pantsShade: '#2F4E85', skin: '#F6D5C0', skinShade: '#DDB39C', hair: '#6B4A33', accent: '#9EC1FF', shoe: '#3A2A22', shoeAccent: '#F3F6FF' },
    alt: { main: '#3B5B3A', shade: '#253A25', light: '#8FB88D', pants: '#6E6A5E', pantsShade: '#4E4B42' },
    portraitTint: '#3E6FB0',
    build: 'chubby', sleeves: 'short', heavy: false,
    look: { trail: '#9EC1FF', glow: 'rgba(110,150,220,0.14)', meter: ['#9EC1FF', '#3E6FB0'], intro: 'introK', win: 'winK', nameColor: '#9EC1FF' },
    ai: { superMaxDist: 1100, superMinHp: 0, superMaxHp: 100 },
    super: 'rolamento',
    superName: 'Rolamento',
    superDesc: 'Compila o build, vira bola e sai rolando em produção: 3 pancadas de 8 (24 no total), quicando nas paredes.',
    secondaryName: 'Code Review na Cara (I+K)',
    voice: { pitch: 0.8, rate: 1.05 },
    lines: {
      intro: 'Subindo o build... e rolando pra cima!',
      super: 'ROLAMENTO EM PRODUÇÃO!',
      ready: 'Build carregado, cem por cento!',
      hit: 'Isso aí é só um warning.',
      win: 'Deploy concluído. Sem rollback.',
    },
    specialList: [
      { id: 'barrigada', key: 'sp4', motion: [4, 1, 2, 3, 6], win: 26, btn: 'any', label: 'Meia-lua + ataque', name: 'Push --force' },
      { id: 'quebramolas', strong: true, key: 'sp2', motion: [6, 2, 3], win: 18, btn: 'p', label: 'Frente, baixo, diagonal + soco', name: 'Merge Forçado' },
      { id: 'pneu', proj: true, key: 'sp1', motion: [2, 3, 6], win: 18, btn: 'p', label: '¼ lua p/ frente + soco', name: 'Loop Infinito' },
      { id: 'minirolo', key: 'sp3', motion: [2, 1, 4], win: 18, btn: 'k', label: '¼ lua p/ trás + chute', name: 'Rolling Update' },
    ],
  };
  marcus.moves = Object.assign({}, scaleMoves(BASE, 1.08, 1.03, { light: 1, medium: 1, heavy: 2 }), { throw: Object.assign({}, THROW, { range: 165 }) });

  // ---------------- TOM (analista de TI) ----------------
  const tom: CharacterDef = {
    id: 'tom',
    name: 'TOM',
    title: 'Analista de TI: escreve HU, cobra prazo e não aceita "tá quase"',
    role: 'Analista de TI',
    stats: { str: 70, spd: 80, def: 65, int: 92 },
    hp: 100,
    dims: { thigh: 73, shin: 71, torso: 110, upper: 57, fore: 55, head: 32, neck: 12, hipW: 28, chest: 84, waist: 60, limbW: [26, 22, 32, 27] },
    width: 84, height: 336,
    walkF: 6.6, walkB: 5.3, jumpV: -26.8, jumpX: 8.0, gravity: 1.4, jumpSquat: 3,
    dashF: { frames: 16, speed: 23 }, dashB: { frames: 19, speed: 20, invuln: 7 },
    buffer: 7, stunMax: 58,
    colors: { main: '#3E7BD6', shade: '#2A57A0', light: '#A9C8F5', pants: '#2E3242', pantsShade: '#1F2230', skin: '#F0C3A2', skinShade: '#D29E7E', hair: '#3A2A1E', accent: '#7A5A3A', shoe: '#1C1C22', shoeAccent: '#8A8F9C' },
    alt: { main: '#E9E4D8', shade: '#BDB6A6', light: '#FFFFFF', pants: '#3B2F2A', pantsShade: '#2A211D' },
    eyeColor: '#2FA866',
    portraitTint: '#2F6BC4',
    build: 'slim', sleeves: 'long', heavy: false,
    look: { trail: '#A9C8F5', glow: 'rgba(62,123,214,0.14)', meter: ['#A9C8F5', '#2F6BC4'], intro: 'introTom', win: 'winTom', nameColor: '#A9C8F5' },
    ai: { superMaxDist: 520, superMinHp: 0, superMaxHp: 100 },
    super: 'chicote',
    superName: 'Chicote do Prazo',
    superDesc: 'Saca o chicote e grita "trabalha mais!": se pegar o rival, são 6 chicotadas de 4 (24 no total). Alcance longo, mas erra se estiver longe demais.',
    secondaryName: 'Mudança de Escopo (I+K)',
    voice: { pitch: 1.0, rate: 1.12 },
    lines: {
      intro: 'Bora, que a sprint não espera!',
      super: 'TRABALHA MAIS!',
      ready: 'Tem HU nova pra você!',
      hit: 'Isso não estava no escopo!',
      win: 'Entrega aprovada. Próxima sprint!',
    },
    specialList: [
      { id: 'backlog', key: 'sp4', motion: [4, 1, 2, 3, 6], win: 26, btn: 'any', label: 'Meia-lua + ataque', name: 'Backlog Infinito' },
      { id: 'reuniao', strong: true, key: 'sp2', motion: [6, 2, 3], win: 18, btn: 'p', label: 'Frente, baixo, diagonal + soco', name: 'Reunião de Alinhamento' },
      { id: 'hu', proj: true, key: 'sp1', motion: [2, 3, 6], win: 18, btn: 'p', label: '¼ lua p/ frente + soco', name: 'HU Urgente' },
      { id: 'daily', key: 'sp3', motion: [2, 1, 4], win: 18, btn: 'k', label: '¼ lua p/ trás + chute', name: 'Daily de 15 Minutos' },
    ],
  };
  tom.moves = Object.assign({}, scaleMoves(BASE, 1.0, 1.0, { light: 0, medium: 1, heavy: 1 }), { throw: Object.assign({}, THROW, { range: 150 }) });

  // ---------------- RODOLFO (dev e jogador de tamboréu) ----------------
  const rodolfo: CharacterDef = {
    id: 'rodolfo',
    name: 'RODOLFO',
    title: 'Dev full stack de dia, rei do tamboréu na praia à tarde',
    role: 'Dev full stack',
    stats: { str: 78, spd: 66, def: 76, int: 80 },
    hp: 100,
    dims: { thigh: 86, shin: 82, torso: 132, upper: 66, fore: 62, head: 34, neck: 13, hipW: 34, chest: 106, waist: 98, limbW: [31, 27, 38, 32] },
    width: 108, height: 392,
    walkF: 5.6, walkB: 4.6, jumpV: -26.5, jumpX: 7.4, gravity: 1.42, jumpSquat: 4,
    dashF: { frames: 18, speed: 21 }, dashB: { frames: 20, speed: 18, invuln: 6 },
    buffer: 7, stunMax: 66,
    colors: { main: '#1D1E26', shade: '#121319', light: '#D8F04A', pants: '#3A5583', pantsShade: '#273B5E', skin: '#B47A50', skinShade: '#8E5A36', hair: '#1E1612', accent: '#D8F04A', shoe: '#E9ECF2', shoeAccent: '#C4602E' },
    alt: { main: '#2E6B4F', shade: '#1F4A37', light: '#F3F6FF', pants: '#5B5142', pantsShade: '#40392E' },
    portraitTint: '#8A9A2E',
    build: 'chubby', sleeves: 'short', heavy: false,
    look: { trail: '#D8F04A', glow: 'rgba(216,240,74,0.13)', meter: ['#E3F27A', '#C4602E'], intro: 'introR', win: 'winR', nameColor: '#E3F27A' },
    ai: { superMaxDist: 1500, superMinHp: 0, superMaxHp: 100 },
    super: 'tamboreu',
    superName: 'Saque de Tamboréu',
    superDesc: 'Saca a raquete de tamboréu e dispara 8 bolinhas no rival: 3 de dano cada (24 no total). Alcança a tela toda: não adianta fugir para o canto.',
    secondaryName: 'Raquetada no Bug (I+K)',
    voice: { pitch: 0.85, rate: 1.0 },
    lines: {
      intro: 'Subo o deploy e depois tem tamboréu na praia!',
      super: 'SAQUE!',
      ready: 'Raquete na mão, código na main!',
      hit: 'Essa bola foi fora!',
      win: 'Ponto, set e merge!',
    },
    specialList: [
      { id: 'rally', key: 'sp4', motion: [4, 1, 2, 3, 6], win: 26, btn: 'any', label: 'Meia-lua + ataque', name: 'Rally de Commits' },
      { id: 'smash', strong: true, key: 'sp2', motion: [6, 2, 3], win: 18, btn: 'p', label: 'Frente, baixo, diagonal + soco', name: 'Smash em Produção' },
      { id: 'bolinha', proj: true, key: 'sp1', motion: [2, 3, 6], win: 18, btn: 'p', label: '¼ lua p/ frente + soco', name: 'Ping de Bolinha' },
      { id: 'deixadinha', key: 'sp3', motion: [2, 1, 4], win: 18, btn: 'k', label: '¼ lua p/ trás + chute', name: 'Deixadinha' },
    ],
  };
  rodolfo.moves = Object.assign({}, scaleMoves(BASE, 1.14, 1.16, { light: 1, medium: 2, heavy: 2 }), { throw: Object.assign({}, THROW, { range: 170 }) });

  // ---------------- ED "BISCOITO" (analista de TI) ----------------
  const ed: CharacterDef = {
    id: 'ed',
    name: 'ED',
    title: 'Analista de TI: abre chamado no GLPI com uma mão e come biscoito com a outra',
    role: 'Analista de TI',
    stats: { str: 74, spd: 72, def: 76, int: 86 },
    hp: 100,
    dims: { thigh: 79, shin: 76, torso: 122, upper: 62, fore: 58, head: 33, neck: 12, hipW: 32, chest: 98, waist: 86, limbW: [29, 25, 35, 30] },
    width: 96, height: 362,
    walkF: 6.0, walkB: 5.0, jumpV: -26.4, jumpX: 7.6, gravity: 1.4, jumpSquat: 3,
    dashF: { frames: 17, speed: 22 }, dashB: { frames: 19, speed: 19, invuln: 7 },
    buffer: 7, stunMax: 62,
    colors: { main: '#F3F6FF', shade: '#C3CADB', light: '#FFFFFF', pants: '#2E3242', pantsShade: '#1F2230', skin: '#7A4B2E', skinShade: '#55321D', hair: '#141012', accent: '#2F5BD6', shoe: '#1C1C22', shoeAccent: '#8A8F9C' },
    alt: { main: '#2F5BD6', shade: '#1F3F9A', light: '#9EB6FF', pants: '#3B2F2A', pantsShade: '#2A211D' },
    portraitTint: '#2F5BD6',
    build: 'slim', sleeves: 'long', heavy: false,
    look: { trail: '#9EB6FF', glow: 'rgba(47,91,214,0.15)', meter: ['#9EB6FF', '#2F5BD6'], intro: 'introEd', win: 'winEd', nameColor: '#9EB6FF' },
    ai: { superMaxDist: 900, superMinHp: 0, superMaxHp: 100 },
    super: 'glpi',
    superName: 'Chamado no GLPI',
    superDesc: 'Come uma bolacha recheada e invoca o robô GLPI: ele pega o Ed pelos pés e usa ele de espada, 4 golpes de 7 (28 no total). Quem estiver no alto do pulo escapa.',
    secondaryName: 'Pausa pro Biscoito (I+K)',
    voice: { pitch: 0.9, rate: 1.05 },
    lines: {
      intro: 'Pera, deixa eu só terminar o biscoito.',
      super: 'GLPI, ABRE CHAMADO!',
      ready: 'Chamado aberto, prioridade alta!',
      hit: 'Caiu farelo no teclado!',
      win: 'Chamado resolvido. Cadê meu biscoito?',
    },
    specialList: [
      { id: 'farelo', key: 'sp4', motion: [4, 1, 2, 3, 6], win: 26, btn: 'any', label: 'Meia-lua + ataque', name: 'Chuva de Farelo' },
      { id: 'escalona', strong: true, key: 'sp2', motion: [6, 2, 3], win: 18, btn: 'p', label: 'Frente, baixo, diagonal + soco', name: 'Escalonamento N2' },
      { id: 'biscoito', proj: true, key: 'sp1', motion: [2, 3, 6], win: 18, btn: 'p', label: '¼ lua p/ frente + soco', name: 'Biscoito Arremessado' },
      { id: 'chamado', key: 'sp3', motion: [2, 1, 4], win: 18, btn: 'k', label: '¼ lua p/ trás + chute', name: 'Chamado Rasteiro' },
    ],
  };
  ed.moves = Object.assign({}, scaleMoves(BASE, 1.06, 1.06, { light: 1, medium: 1, heavy: 2 }), { throw: Object.assign({}, THROW, { range: 155 }) });

  // ---------------- LUCAS (ADM): personagem secreto ----------------
  // só aparece na seleção depois do código (L U C no teclado, ◯ + △ / B + Y no controle)
  const lucas: CharacterDef = {
    id: 'lucas',
    name: 'LUCAS (ADM)',
    title: 'O DEV supremo: tem acesso de administrador em tudo, inclusive na luta',
    role: 'DEV supremo · ADM',
    secret: true,
    stats: { str: 88, spd: 90, def: 80, int: 100 },
    hp: 100,
    dims: { thigh: 76, shin: 74, torso: 114, upper: 60, fore: 56, head: 32, neck: 12, hipW: 30, chest: 92, waist: 70, limbW: [29, 25, 34, 29] },
    width: 88, height: 346,
    walkF: 7.2, walkB: 5.8, jumpV: -27.2, jumpX: 8.4, gravity: 1.38, jumpSquat: 3,
    dashF: { frames: 15, speed: 25 }, dashB: { frames: 19, speed: 21, invuln: 7 },
    buffer: 7, stunMax: 60,
    colors: { main: '#D3222B', shade: '#951820', light: '#FF6A6F', pants: '#17171C', pantsShade: '#0C0C10', skin: '#B07A52', skinShade: '#8A5C3A', hair: '#17110E', accent: '#1A1A20', shoe: '#F3F6FF', shoeAccent: '#17171C', chain: '#D7DBE3' },
    alt: { main: '#17171C', shade: '#0C0C10', light: '#5A5A66', pants: '#D3222B', pantsShade: '#951820' },
    portraitTint: '#D3222B',
    build: 'slim', sleeves: 'short', heavy: false,
    look: { trail: '#FF6A6F', glow: 'rgba(211,34,43,0.13)', meter: ['#FF6A6F', '#FFC531'], intro: 'introA', win: 'winA', nameColor: '#FF6A6F' },
    ai: { superMaxDist: 99999, superMinHp: 0, superMaxHp: 100 },
    super: 'adm',
    superName: 'Acesso de ADM',
    superDesc: 'Abre a cena de anime, humilha o rival em rede nacional e ele deita no chão chorando: perde a luta na hora. Não tem como escapar.',
    secondaryName: 'Sudo Debug (I+K)',
    voice: { pitch: 1.05, rate: 1.12 },
    lines: {
      intro: 'Relaxa, eu sou o ADM.',
      super: 'ACESSO DE ADM CONCEDIDO!',
      ready: 'Sudo liberado.',
      hit: 'Permissão negada!',
      win: 'Chorou? Abre um chamado.',
    },
    specialList: [
      { id: 'sudo', key: 'sp4', motion: [4, 1, 2, 3, 6], win: 26, btn: 'any', label: 'Meia-lua + ataque', name: 'Sudo Combo' },
      { id: 'root', strong: true, key: 'sp2', motion: [6, 2, 3], win: 18, btn: 'p', label: 'Frente, baixo, diagonal + soco', name: 'Uppercut de Root' },
      { id: 'push', proj: true, key: 'sp1', motion: [2, 3, 6], win: 18, btn: 'p', label: '¼ lua p/ frente + soco', name: 'Push na Main' },
      { id: 'rollback', key: 'sp3', motion: [2, 1, 4], win: 18, btn: 'k', label: '¼ lua p/ trás + chute', name: 'Rollback Rasteiro' },
    ],
  };
  lucas.moves = Object.assign({}, scaleMoves(BASE, 1.04, 1.04, { light: 0, medium: 1, heavy: 1 }), { throw: Object.assign({}, THROW, { range: 155 }) });
  // golpes do Lucas usam a mecânica do Andinho, com nome próprio
  const LUCAS_MAP: Record<string, string> = { sudo: 'stack', root: 'hotfix', push: 'deploy', rollback: 'refactor', secondary: 'secondary', counterStrike: 'counterStrike' };

  // multiplicadores de dano a partir dos atributos
  [andinho, marcelao, jailson, cigarrao, marcus, tom, rodolfo, ed, lucas].forEach((c) => {
    c.strMul = 0.75 + (c.stats.str / 100) * 0.45;
    c.defMul = 1.2 - (c.stats.def / 100) * 0.45;
  });

  // ---------------- ESPECIAIS (variações por força do botão) ----------------
  const S = <T,>(s: string, l: T, m: T, h: T): T => (s === 'l' ? l : s === 'm' ? m : h);

  function special(charId: string, id: string, s: string): Move | null {
    if (charId === 'lucas') {
      const m = LUCAS_MAP[id] ? special('andinho', LUCAS_MAP[id], s) : null;
      if (!m) return null;
      const it = lucas.specialList.find((x) => x.id === id);
      m.name = it ? it.name : 'Sudo Debug';
      return m;
    }
    if (charId === 'jailson') {
      switch (id) {
        case 'bugreport':
          return {
            name: 'Bug Report', anim: 'cast', kind: 'special', level: 'medium', startup: 11, total: 36, hits: [], cancel: null,
            spawn: { f: 11, type: 'bug', speed: S(s, 11, 14, 17), dmg: 6, level: 'medium', w: 90, h: 60, y: -215, x: 70 },
          };
        case 'regressao':
          return {
            name: 'Teste de Regressão', anim: 'rising', kind: 'special', level: 'heavy', startup: 4, total: 30, untilLand: true, landRec: 13, cancel: 'super',
            invuln: [0, S(s, 5, 7, 9)],
            vel: [{ f0: 3, f1: 3, vx: S(s, 3, 4, 5), vy: S(s, -18, -21, -24) }],
            hits: [{ f0: 4, f1: 12, box: [-6, -320, 96, 180], dmg: S(s, 9, 10, 11), level: 'heavy', height: 'mid', hitstun: 24, blockstun: 16, push: 6, hitstop: 10, stun: 10, launch: true, sfx: 'kickH' }],
          };
        case 'homolog':
          return {
            name: 'Rasteira de Homologação', anim: 'slide', kind: 'special', level: 'medium', startup: 7, total: 38, cancel: null,
            vel: [{ f0: 5, f1: 21, vx: S(s, 14, 17, 20) }],
            hits: [{ f0: 7, f1: 21, box: [6, -56, 136, 52], dmg: 6, level: 'medium', height: 'low', hitstun: 20, blockstun: 12, push: 10, hitstop: 8, stun: 8, knockdown: s === 'h', sfx: 'kickM' }],
          };
        case 'bateria': {
          const hits = [];
          for (let i = 0; i < 6; i++)
            hits.push({ f0: 7 + i * 4, f1: 8 + i * 4, box: [20, -250, 120, 100], dmg: S(s, 1.7, 1.9, 2.1), level: i === 5 ? 'heavy' : 'light', height: 'mid', hitstun: i === 5 ? 22 : 15, blockstun: 9, push: i === 5 ? 14 : 2, hitstop: i === 5 ? 9 : 4, stun: 3, sfx: 'kickL' });
          return { name: 'Bateria de Testes', anim: 'flurry', kind: 'special', level: 'medium', startup: 7, total: 50, hits, cancel: 'super' };
        }
        case 'secondary':
          return { name: 'Cenário de Teste', anim: 'counterStance', kind: 'special', level: 'medium', startup: 2, total: 40, hits: [], cancel: null, counterWindow: [2, 22] };
        case 'counterStrike':
          return { name: 'Reprovado!', anim: 'counterStrike', kind: 'special', level: 'heavy', startup: 2, total: 26, hits: [], cancel: null };
      }
      return null;
    }
    if (charId === 'rodolfo') {
      switch (id) {
        case 'bolinha':
          return {
            name: 'Ping de Bolinha', anim: 'cast', kind: 'special', level: 'medium', startup: 11, total: 36, hits: [], cancel: null, racket: true,
            spawn: { f: 11, type: 'tball', speed: S(s, 15, 18, 21), dmg: 6, level: 'medium', w: 64, h: 64, y: -300, x: 100 },
          };
        case 'smash':
          return {
            name: 'Smash em Produção', anim: 'rising', kind: 'special', level: 'heavy', startup: 5, total: 32, untilLand: true, landRec: 16, cancel: 'super', racket: true,
            invuln: [0, S(s, 4, 6, 7)],
            vel: [{ f0: 4, f1: 4, vx: S(s, 3, 4, 5), vy: S(s, -16, -19, -22) }],
            hits: [{ f0: 5, f1: 13, box: [-6, -420, 120, 230], dmg: S(s, 11, 12, 13), level: 'heavy', height: 'mid', hitstun: 24, blockstun: 16, push: 7, hitstop: 11, stun: 11, launch: true, sfx: 'punchH' }],
          };
        case 'deixadinha':
          return {
            name: 'Deixadinha', anim: 'slide', kind: 'special', level: 'medium', startup: 8, total: 40, cancel: null,
            vel: [{ f0: 6, f1: 22, vx: S(s, 13, 16, 19) }],
            hits: [{ f0: 8, f1: 22, box: [6, -70, 160, 64], dmg: 7, level: 'medium', height: 'low', hitstun: 20, blockstun: 12, push: 10, hitstop: 8, stun: 8, knockdown: s === 'h', sfx: 'kickM' }],
          };
        case 'rally': {
          const hits = [];
          for (let i = 0; i < 5; i++)
            hits.push({ f0: 8 + i * 4, f1: 9 + i * 4, box: [26, -330, 160, 130], dmg: S(s, 2, 2.2, 2.4), level: i === 4 ? 'heavy' : 'light', height: 'mid', hitstun: i === 4 ? 22 : 15, blockstun: 9, push: i === 4 ? 14 : 2, hitstop: i === 4 ? 9 : 4, stun: 3, sfx: 'punchL' });
          return { name: 'Rally de Commits', anim: 'flurry', kind: 'special', level: 'medium', startup: 8, total: 48, hits, cancel: 'super', racket: true };
        }
        case 'secondary':
          return {
            name: 'Raquetada no Bug', anim: 'armorPunch', kind: 'special', level: 'heavy', startup: 15, total: 42, cancel: 'super', racket: true,
            armor: [3, 14], armorHits: 1,
            hits: [{ f0: 15, f1: 18, box: [30, -350, 175, 90], dmg: 10, level: 'heavy', height: 'mid', hitstun: 24, blockstun: 17, push: 18, hitstop: 12, stun: 13, kbBig: true, sfx: 'punchH' }],
          };
      }
      return null;
    }
    if (charId === 'ed') {
      switch (id) {
        case 'biscoito':
          return {
            name: 'Biscoito Arremessado', anim: 'cast', kind: 'special', level: 'medium', startup: 11, total: 36, hits: [], cancel: null,
            spawn: { f: 11, type: 'cookie', speed: S(s, 13, 16, 19), dmg: 6, level: 'medium', w: 70, h: 70, y: -270, x: 90 },
          };
        case 'escalona':
          return {
            name: 'Escalonamento N2', anim: 'rising', kind: 'special', level: 'heavy', startup: 4, total: 30, untilLand: true, landRec: 14, cancel: 'super',
            invuln: [0, S(s, 4, 6, 8)],
            vel: [{ f0: 3, f1: 3, vx: S(s, 3, 4, 5), vy: S(s, -17, -20, -23) }],
            hits: [{ f0: 4, f1: 12, box: [-6, -370, 106, 195], dmg: S(s, 10, 11, 12), level: 'heavy', height: 'mid', hitstun: 24, blockstun: 16, push: 6, hitstop: 10, stun: 10, launch: true, sfx: 'punchH' }],
          };
        case 'chamado':
          return {
            name: 'Chamado Rasteiro', anim: 'slide', kind: 'special', level: 'medium', startup: 8, total: 40, cancel: null,
            vel: [{ f0: 6, f1: 22, vx: S(s, 13, 16, 19) }],
            hits: [{ f0: 8, f1: 22, box: [6, -66, 152, 60], dmg: 7, level: 'medium', height: 'low', hitstun: 20, blockstun: 12, push: 10, hitstop: 8, stun: 8, knockdown: s === 'h', sfx: 'kickM' }],
          };
        case 'farelo': {
          const hits = [];
          for (let i = 0; i < 5; i++)
            hits.push({ f0: 8 + i * 4, f1: 9 + i * 4, box: [26, -300, 140, 112], dmg: S(s, 2, 2.2, 2.4), level: i === 4 ? 'heavy' : 'light', height: 'mid', hitstun: i === 4 ? 22 : 15, blockstun: 9, push: i === 4 ? 14 : 2, hitstop: i === 4 ? 9 : 4, stun: 3, sfx: 'punchL' });
          return { name: 'Chuva de Farelo', anim: 'flurry', kind: 'special', level: 'medium', startup: 8, total: 48, hits, cancel: 'super' };
        }
        case 'secondary':
          return {
            name: 'Pausa pro Biscoito', anim: 'armorPunch', kind: 'special', level: 'heavy', startup: 15, total: 42, cancel: 'super',
            armor: [3, 14], armorHits: 1,
            hits: [{ f0: 15, f1: 18, box: [30, -320, 162, 82], dmg: 10, level: 'heavy', height: 'mid', hitstun: 24, blockstun: 17, push: 18, hitstop: 12, stun: 13, kbBig: true, sfx: 'punchH' }],
          };
      }
      return null;
    }
    if (charId === 'tom') {
      switch (id) {
        case 'hu':
          return {
            name: 'HU Urgente', anim: 'cast', kind: 'special', level: 'medium', startup: 11, total: 36, hits: [], cancel: null,
            spawn: { f: 11, type: 'hu', speed: S(s, 12, 15, 18), dmg: 6, level: 'medium', w: 96, h: 70, y: -262, x: 80 },
          };
        case 'reuniao':
          return {
            name: 'Reunião de Alinhamento', anim: 'rising', kind: 'special', level: 'heavy', startup: 4, total: 30, untilLand: true, landRec: 14, cancel: 'super',
            invuln: [0, S(s, 4, 6, 8)],
            vel: [{ f0: 3, f1: 3, vx: S(s, 3, 4, 5), vy: S(s, -17, -20, -23) }],
            hits: [{ f0: 4, f1: 12, box: [-6, -360, 104, 190], dmg: S(s, 10, 11, 12), level: 'heavy', height: 'mid', hitstun: 24, blockstun: 16, push: 6, hitstop: 10, stun: 10, launch: true, sfx: 'punchH' }],
          };
        case 'daily':
          return {
            name: 'Daily de 15 Minutos', anim: 'slide', kind: 'special', level: 'medium', startup: 8, total: 40, cancel: null,
            vel: [{ f0: 6, f1: 22, vx: S(s, 13, 16, 19) }],
            hits: [{ f0: 8, f1: 22, box: [6, -66, 150, 60], dmg: 7, level: 'medium', height: 'low', hitstun: 20, blockstun: 12, push: 10, hitstop: 8, stun: 8, knockdown: s === 'h', sfx: 'kickM' }],
          };
        case 'backlog': {
          const hits = [];
          for (let i = 0; i < 5; i++)
            hits.push({ f0: 8 + i * 4, f1: 9 + i * 4, box: [26, -290, 138, 110], dmg: S(s, 2, 2.2, 2.4), level: i === 4 ? 'heavy' : 'light', height: 'mid', hitstun: i === 4 ? 22 : 15, blockstun: 9, push: i === 4 ? 14 : 2, hitstop: i === 4 ? 9 : 4, stun: 3, sfx: 'punchL' });
          return { name: 'Backlog Infinito', anim: 'flurry', kind: 'special', level: 'medium', startup: 8, total: 48, hits, cancel: 'super' };
        }
        case 'secondary':
          return {
            name: 'Mudança de Escopo', anim: 'armorPunch', kind: 'special', level: 'heavy', startup: 15, total: 42, cancel: 'super',
            armor: [3, 14], armorHits: 1,
            hits: [{ f0: 15, f1: 18, box: [30, -310, 160, 80], dmg: 10, level: 'heavy', height: 'mid', hitstun: 24, blockstun: 17, push: 18, hitstop: 12, stun: 13, kbBig: true, sfx: 'punchH' }],
          };
      }
      return null;
    }
    if (charId === 'marcus') {
      switch (id) {
        case 'pneu':
          return {
            name: 'Loop Infinito', anim: 'cast', kind: 'special', level: 'medium', startup: 13, total: 40, hits: [], cancel: null,
            spawn: { f: 13, type: 'tire', speed: S(s, 10, 13, 16), dmg: 7, level: 'medium', w: 90, h: 90, y: -110, x: 80 },
          };
        case 'quebramolas':
          return {
            name: 'Merge Forçado', anim: 'rising', kind: 'special', level: 'heavy', startup: 5, total: 32, untilLand: true, landRec: 16, cancel: 'super',
            invuln: [0, S(s, 4, 5, 7)],
            vel: [{ f0: 4, f1: 4, vx: S(s, 3, 4, 5), vy: S(s, -15, -18, -21) }],
            hits: [{ f0: 5, f1: 13, box: [-6, -380, 116, 210], dmg: S(s, 11, 12, 13), level: 'heavy', height: 'mid', hitstun: 24, blockstun: 16, push: 7, hitstop: 11, stun: 11, launch: true, sfx: 'punchH' }],
          };
        case 'minirolo':
          return {
            name: 'Rolling Update', anim: 'slide', kind: 'special', level: 'medium', startup: 8, total: 40, cancel: null,
            ball: [3, 28],
            vel: [{ f0: 6, f1: 26, vx: S(s, 15, 18, 21) }],
            hits: [{ f0: 8, f1: 26, box: [-40, -150, 150, 150], dmg: 8, level: 'medium', height: 'mid', hitstun: 22, blockstun: 14, push: 14, hitstop: 9, stun: 9, knockdown: s === 'h', sfx: 'kickH' }],
          };
        case 'barrigada':
          return {
            name: 'Push --force', anim: 'shoulder', kind: 'special', level: 'heavy', startup: 10, total: 40, cancel: null,
            armor: [2, 18], armorHits: 1,
            vel: [{ f0: 8, f1: 18, vx: S(s, 9, 11, 13) }],
            hits: [{ f0: 10, f1: 18, box: [10, -250, 120, 140], dmg: 10, level: 'heavy', height: 'mid', hitstun: 22, blockstun: 15, push: 22, hitstop: 12, stun: 11, kbBig: true, knockdown: s === 'h', sfx: 'punchH' }],
          };
        case 'secondary':
          return {
            name: 'Code Review na Cara', anim: 'armorPunch', kind: 'special', level: 'heavy', startup: 15, total: 42, cancel: 'super',
            armor: [3, 14], armorHits: 1,
            hits: [{ f0: 15, f1: 18, box: [30, -310, 160, 80], dmg: 10, level: 'heavy', height: 'mid', hitstun: 24, blockstun: 17, push: 18, hitstop: 12, stun: 13, kbBig: true, sfx: 'punchH' }],
          };
      }
      return null;
    }
    if (charId === 'cigarrao') {
      switch (id) {
        case 'baforada':
          return {
            name: 'Baforada', anim: 'cast', kind: 'special', level: 'medium', startup: 14, total: 42, hits: [], cancel: null,
            spawn: { f: 14, type: 'smoke', speed: S(s, 8, 10, 12), dmg: 7, level: 'medium', w: 150, h: 120, y: -300, x: 90 },
          };
        case 'sextafeira':
          return {
            name: 'Deploy de Sexta', anim: 'rising', kind: 'special', level: 'heavy', startup: 5, total: 32, untilLand: true, landRec: 15, cancel: 'super',
            invuln: [0, S(s, 4, 6, 7)],
            vel: [{ f0: 4, f1: 4, vx: S(s, 3, 4, 5), vy: S(s, -16, -19, -22) }],
            hits: [{ f0: 5, f1: 13, box: [-6, -370, 108, 200], dmg: S(s, 11, 12, 13), level: 'heavy', height: 'mid', hitstun: 24, blockstun: 16, push: 7, hitstop: 11, stun: 11, launch: true, sfx: 'punchH' }],
          };
        case 'composer':
          return {
            name: 'Composer Install', anim: 'shoulder', kind: 'special', level: 'heavy', startup: 9, total: 40, cancel: null,
            armor: [2, 18], armorHits: 1,
            vel: [{ f0: 7, f1: 23, vx: S(s, 14, 17, 20) }],
            hits: [{ f0: 9, f1: 23, box: [14, -290, 104, 210], dmg: 10, level: 'heavy', height: 'mid', hitstun: 22, blockstun: 15, push: 16, hitstop: 11, stun: 11, kbBig: true, knockdown: s === 'h', sfx: 'punchH' }],
          };
        case 'trycatch':
          return { name: 'Try/Catch', anim: 'grabTry', kind: 'cmdgrab', level: 'heavy', startup: 6, total: 34, hits: [], cancel: null, range: 185, dmg: 13 };
        case 'secondary':
          return {
            name: 'Echo na Cara', anim: 'armorPunch', kind: 'special', level: 'heavy', startup: 14, total: 40, cancel: 'super',
            armor: [3, 13], armorHits: 1,
            hits: [{ f0: 14, f1: 17, box: [28, -300, 150, 76], dmg: 10, level: 'heavy', height: 'mid', hitstun: 24, blockstun: 17, push: 18, hitstop: 12, stun: 13, kbBig: true, sfx: 'punchH' }],
          };
      }
      return null;
    }
    if (charId === 'andinho') {
      switch (id) {
        case 'deploy':
          return {
            name: 'Deploy em Produção', anim: 'cast', kind: 'special', level: 'medium', startup: 12, total: 38, hits: [], cancel: null,
            spawn: { f: 12, type: 'code', speed: S(s, 12, 15, 18), dmg: 6, level: 'medium', w: 110, h: 64, y: -268, x: 80 },
          };
        case 'hotfix':
          return {
            name: 'Hotfix Uppercut', anim: 'rising', kind: 'special', level: 'heavy', startup: 4, total: 30, untilLand: true, landRec: 14, cancel: 'super',
            invuln: [0, S(s, 4, 6, 8)],
            vel: [{ f0: 3, f1: 3, vx: S(s, 3, 4, 5), vy: S(s, -17, -20, -23) }],
            hits: [{ f0: 4, f1: 12, box: [-6, -360, 104, 190], dmg: S(s, 10, 11, 12), level: 'heavy', height: 'mid', hitstun: 24, blockstun: 16, push: 6, hitstop: 10, stun: 10, launch: true, sfx: 'punchH' }],
          };
        case 'refactor':
          return {
            name: 'Refactor Slide', anim: 'slide', kind: 'special', level: 'medium', startup: 8, total: 40, cancel: null,
            vel: [{ f0: 6, f1: 22, vx: S(s, 13, 16, 19) }],
            hits: [{ f0: 8, f1: 22, box: [6, -66, 150, 60], dmg: 7, level: 'medium', height: 'low', hitstun: 20, blockstun: 12, push: 10, hitstop: 8, stun: 8, knockdown: s === 'h', sfx: 'kickM' }],
          };
        case 'stack': {
          const hits = [];
          for (let i = 0; i < 5; i++)
            hits.push({ f0: 8 + i * 4, f1: 9 + i * 4, box: [26, -290, 138, 110], dmg: S(s, 2, 2.2, 2.4), level: i === 4 ? 'heavy' : 'light', height: 'mid', hitstun: i === 4 ? 22 : 15, blockstun: 9, push: i === 4 ? 14 : 2, hitstop: i === 4 ? 9 : 4, stun: 3, sfx: 'punchL' });
          return { name: 'Stack Overflow', anim: 'flurry', kind: 'special', level: 'medium', startup: 8, total: 48, hits, cancel: 'super' };
        }
        case 'secondary':
          return {
            name: 'Modo Debug', anim: 'counterStance', kind: 'special', level: 'medium', startup: 2, total: 40, hits: [], cancel: null,
            counterWindow: [2, 24],
          };
        case 'counterStrike':
          return { name: 'Debugado!', anim: 'counterStrike', kind: 'special', level: 'heavy', startup: 2, total: 26, hits: [], cancel: null };
      }
    } else {
      switch (id) {
        case 'wave':
          return {
            name: 'Onda do Supino', anim: 'slam', kind: 'special', level: 'heavy', startup: 16, total: 46, hits: [], cancel: null,
            spawn: { f: 16, type: 'wave', speed: S(s, 10, 12, 14), dmg: 8, level: 'heavy', w: 120, h: 96, y: -96, x: 90, height: 'low' },
          };
        case 'upper':
          return {
            name: 'Upper do Supino', anim: 'rising', kind: 'special', level: 'heavy', startup: 5, total: 34, untilLand: true, landRec: 18, cancel: 'super',
            invuln: [0, S(s, 4, 5, 7)],
            vel: [{ f0: 4, f1: 4, vx: S(s, 2, 3, 4), vy: S(s, -14, -16, -18) }],
            hits: [{ f0: 5, f1: 13, box: [-4, -420, 124, 220], dmg: S(s, 12, 13, 14), level: 'heavy', height: 'mid', hitstun: 26, blockstun: 18, push: 8, hitstop: 12, stun: 12, launch: true, sfx: 'punchH' }],
          };
        case 'ombrada':
          return {
            name: 'Ombrada Tanque', anim: 'shoulder', kind: 'special', level: 'heavy', startup: 10, total: 42, cancel: null,
            armor: [2, 22], armorHits: 1,
            vel: [{ f0: 8, f1: 26, vx: S(s, 14, 17, 20) }],
            hits: [{ f0: 10, f1: 26, box: [16, -310, 112, 230], dmg: 11, level: 'heavy', height: 'mid', hitstun: 22, blockstun: 16, push: 18, hitstop: 12, stun: 12, kbBig: true, knockdown: s === 'h', sfx: 'punchH' }],
          };
        case 'abraco':
          return {
            name: 'Abraço de Urso', anim: 'grabTry', kind: 'cmdgrab', level: 'heavy', startup: 6, total: 36, hits: [], cancel: null,
            range: 200, dmg: 15,
          };
        case 'secondary':
          return {
            name: 'Soco Blindado', anim: 'armorPunch', kind: 'special', level: 'heavy', startup: 18, total: 44, cancel: 'super',
            armor: [3, 17], armorHits: 2,
            hits: [{ f0: 18, f1: 21, box: [30, -330, 170, 84], dmg: 11, level: 'heavy', height: 'mid', hitstun: 24, blockstun: 18, push: 20, hitstop: 13, stun: 14, kbBig: true, sfx: 'punchH' }],
          };
      }
    }
    return null;
  }

  // ---------------- VITOR (apoio do Marcelão, não é jogável) ----------------
  const vitor = Object.assign({}, tom, {
    id: 'vitor',
    name: 'VITOR',
    title: 'Motorista de confiança do Marcelão',
    npc: true,
    colors: { main: '#1F8A5B', shade: '#146140', light: '#7FE0B0', pants: '#2F4F86', pantsShade: '#21375E', skin: '#E3B48F', skinShade: '#C08E6C', hair: '#1E1612', accent: '#F3F6FF', shoe: '#F3F6FF', shoeAccent: '#1C1C22' },
    eyeColor: null,
    lines: { intro: 'Bora!', super: 'Bora!', ready: 'Bora!', hit: 'Ei!', win: 'Cinco estrelas!' },
  });

  // ---------------- GLPI (robô do especial do Ed, não é jogável) ----------------
  // usa o modelo 3D do robô (skin 'glpi-robo'); sem WebGL vira um boneco branco e azul
  const glpi = Object.assign({}, tom, {
    id: 'glpi',
    name: 'GLPI',
    title: 'Robô de chamados do suporte',
    npc: true,
    dims: { thigh: 98, shin: 100, torso: 172, upper: 66, fore: 52, head: 78, neck: 20, hipW: 86, chest: 150, waist: 112, limbW: [40, 36, 46, 42] },
    width: 170, height: 600,
    colors: { main: '#D4E8F7', shade: '#0D4FA3', light: '#14D9FF', pants: '#D4E8F7', pantsShade: '#0D4FA3', skin: '#D4E8F7', skinShade: '#0D4FA3', hair: '#0D4FA3', accent: '#14D9FF', shoe: '#F5FBFF', shoeAccent: '#0D4FA3', model3d: 'glpi-robo' },
    eyeColor: '#14D9FF',
    lines: { intro: 'Chamado recebido.', super: 'Chamado recebido.', ready: 'Chamado recebido.', hit: 'Erro 500!', win: 'Chamado resolvido.' },
  });

  return { andinho, marcelao, jailson, cigarrao, marcus, tom, rodolfo, ed, lucas, vitor, glpi, special, LV, list: ['andinho', 'marcelao', 'jailson', 'cigarrao', 'marcus', 'tom', 'rodolfo', 'ed'], secret: ['lucas'] };
})();
