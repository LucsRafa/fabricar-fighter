// ============================================================
// ARENA 3D — a luta acontece num EIXO entre os dois lutadores.
// O eixo vive num mundo 3D (chão XZ, Y para cima) e gira quando
// alguém dá o passo lateral: a câmera fica sempre perpendicular
// ao eixo, então golpes, colisão e IA continuam em (x, y) e a
// arena gira em volta da dupla. Cada lutador ganha um "z" (desvio
// em profundidade) que some aos poucos enquanto o eixo se realinha.
// ============================================================
FF.Arena = (function () {
  const U = FF.U;
  const R = FF.STAGE_W / 2; // raio do ringue (o eixo cabe inteiro no diâmetro)
  const WALL = R - 70; // onde o lutador encosta
  const CAM_D = 1500; // distância da câmera ao plano da luta
  const CAM_H = 300; // altura da câmera (horizonte em GY - zoom*CAM_H)

  // ---------------- arenas ----------------
  // perigos: arco do muro (graus, sentido anti-horário a partir de +X)
  const DEFS = {
    fabrica: {
      name: 'Escritório da Fábrica',
      desc: 'Open space, café e um rack de servidor que ninguém deveria encostar.',
      clear: '#151938',
      floor: ['#2C3160', '#353B70'],
      hazards: [
        { a0: 62, a1: 104, id: 'rack', name: 'RACK DE SERVIDOR', text: 'TOMOU CHOQUE NO RACK!', dmg: 20, color: '#4DF3E8', fx: 'shock' },
        { a0: 236, a1: 272, id: 'cafe', name: 'CAFETEIRA INDUSTRIAL', text: 'QUEIMOU NO CAFÉ!', dmg: 14, color: '#C8743A', fx: 'steam' },
      ],
      build: buildFabrica,
      look3d: { env: ['#3A4280', '#1A1F3A', '#4DF3E8'], envK: 0.32, refl: 0.16, beams: [] },
    },
    servidor: {
      name: 'Sala do Servidor',
      desc: 'Frio, barulhento e cheio de cabos. O exaustor puxa quem chega perto.',
      clear: '#070B1C',
      floor: ['#10172E', '#141C38'],
      hazards: [
        { a0: 152, a1: 202, id: 'exaustor', name: 'EXAUSTOR INDUSTRIAL', text: 'SUGADO PELO EXAUSTOR!', dmg: 22, color: '#7FD8FF', fx: 'wind' },
        { a0: 330, a1: 372, id: 'cabo', name: 'CABO DE ALTA TENSÃO', text: 'CURTO-CIRCUITO!', dmg: 20, color: '#FFC531', fx: 'shock' },
      ],
      build: buildServidor,
      unlock: 'arena-servidor',
      look3d: { env: ['#1A2A50', '#070B1C', '#3FA9F5'], envK: 0.32, refl: 0.3, reflArena: true, beams: [] },
    },
    praia: {
      name: 'Praia do Tamboréu',
      desc: 'Areia, rede e o mar logo ali. Cuidado com a churrasqueira.',
      clear: '#7FC8F0',
      floor: ['#E6C68A', '#DDBA7A'],
      hazards: [
        { a0: 330, a1: 390, id: 'mar', name: 'O MAR', text: 'CAIU NO MAR!', dmg: 18, color: '#3FA9F5', fx: 'splash', open: true },
        { a0: 160, a1: 196, id: 'grill', name: 'CHURRASQUEIRA', text: 'VIROU ESPETINHO!', dmg: 16, color: '#FF7A3C', fx: 'steam' },
      ],
      build: buildPraia, // liberada desde o início
      look3d: { env: ['#BFE6FF', '#E6C68A', '#FFE7A3'], envK: 0.3, refl: 0, dust: true, beams: [], grama: { tufos: 70, r0: R + 40, r1: R + 520, cor: '#7F9A3E', fora: [330, 390] } },
    },
    chuva: {
      name: 'Telhado na Tempestade',
      desc: 'O terraço da Fábrica numa noite de chuva forte. Chão molhado, antena e caixa d\'água.',
      clear: '#0A1020',
      floor: ['#1C2230', '#232A3A'],
      hazards: [
        { a0: 70, a1: 110, id: 'antena', name: 'ANTENA DE RÁDIO', text: 'PEGOU O RAIO DA ANTENA!', dmg: 20, color: '#9FD8FF', fx: 'shock' },
        { a0: 240, a1: 276, id: 'caixa', name: 'CAIXA D\'ÁGUA', text: 'LEVOU UMA CACHOEIRA!', dmg: 16, color: '#3FA9F5', fx: 'splash' },
      ],
      build: buildChuva,
      // só o Three.js lê: reflexo do chão molhado, chuva, poças e relâmpagos (no motor clássico a arena é a mesma, sem isso)
      look3d: { env: ['#2A3A5C', '#0C0F18', '#7FB8FF'], envK: 0.42, refl: 0.6, reflArena: true, puddles: true, rain: true, lightning: true, nevoa: { k: 0.3, cor: '#8FA6C8' }, beams: [{ deg: 130, r: R + 420, h: 1100, rad: 260, col: '#9FC8FF', k: 0.45 }, { deg: 300, r: R + 520, h: 1100, rad: 240, col: '#FFC98A', k: 0.4 }] },
    },
    fim: {
      name: 'Fim do Mundo das IA',
      desc: 'O último data center de pé, depois que as IA brigaram entre si. O núcleo ainda pulsa.',
      clear: '#16060C',
      floor: ['#1E1216', '#26161B'],
      hazards: [
        { a0: 160, a1: 200, id: 'nucleo', name: 'NÚCLEO INSTÁVEL', text: 'SOBRECARGA NO NÚCLEO!', dmg: 22, color: '#FF4A2E', fx: 'shock' },
        { a0: 330, a1: 366, id: 'fenda', name: 'FENDA DE DADOS', text: 'CAIU NA FENDA DE DADOS!', dmg: 18, color: '#FF9A3D', fx: 'steam' },
      ],
      build: buildFim,
      look3d: { env: ['#5A1A14', '#120608', '#FF6A2E'], envK: 0.42, refl: 0.32, reflArena: true, embers: true, holo: true, nevoa: { k: 0.4, cor: '#FF6A2E' }, fogo: [{ deg: 70, r: R + 260, h: 380 }, { deg: 96, r: R + 420, h: 520 }, { deg: 120, r: R + 300, h: 420 }], beams: [{ deg: 60, r: R + 700, h: 1800, rad: 300, col: '#FF5A3A', k: 0.5, sweep: 0.35 }, { deg: 250, r: R + 700, h: 1800, rad: 300, col: '#FF8A3D', k: 0.45, sweep: -0.3 }, { deg: 180, r: R + 1500, h: 2600, rad: 520, col: '#FF3A20', k: 0.35 }] },
    },
  };
  // novas arenas entram sempre no FIM: o online manda o índice da arena
  const LIST = ['fabrica', 'servidor', 'praia', 'chuva', 'fim'];

  // ---------------- construtores de cenário ----------------
  // cada item: { mesh, pos:[x,y,z], size:[sx,sy,sz], rot (rad, em Y), col, emit, shine, a, blink }
  function ringPos(r, deg) {
    const a = deg * U.D2R;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }
  function inArc(deg, h) {
    let d = ((deg % 360) + 360) % 360;
    const a0 = h.a0, a1 = h.a1;
    if (d < a0) d += 360;
    return d >= a0 && d <= a1;
  }
  function floorTiles(add, cols, step, reach) {
    for (let x = -reach; x <= reach; x += step)
      for (let z = -reach; z <= reach; z += step) {
        if (Math.hypot(x, z) > reach) continue;
        const k = (Math.round(x / step) + Math.round(z / step)) & 1;
        add({ mesh: 'box', pos: [x, -10, z], size: [step, 20, step], col: cols[k], shine: 1 });
      }
  }
  function wallRing(add, def, h, col, top) {
    const n = 40;
    for (let i = 0; i < n; i++) {
      const deg = (i + 0.5) * (360 / n);
      const hz = def.hazards.find((q) => inArc(deg, q));
      if (hz && hz.open) continue;
      const [x, z] = ringPos(R + 40, deg);
      const len = ((2 * Math.PI * (R + 40)) / n) * 1.02;
      add({ mesh: 'box', pos: [x, h / 2, z], size: [len, h, 30], rot: -(deg + 90) * U.D2R, col: hz ? '#2A2A2A' : col, shine: 8 });
      add({ mesh: 'box', pos: [x, h + 4, z], size: [len, 8, 34], rot: -(deg + 90) * U.D2R, col: hz ? hz.color : top, emit: 0.85 });
      if (hz) {
        // faixas de aviso no chão na frente do perigo
        const [fx, fz] = ringPos(R - 40, deg);
        add({ mesh: 'box', pos: [fx, 2, fz], size: [len * 0.9, 4, 60], rot: -(deg + 90) * U.D2R, col: i % 2 ? '#FFC531' : '#1A1033', emit: 0.3 });
      }
    }
  }
  function backWalls(add, r, h, col, n) {
    for (let i = 0; i < n; i++) {
      const deg = (i + 0.5) * (360 / n);
      const [x, z] = ringPos(r, deg);
      const len = ((2 * Math.PI * r) / n) * 1.04;
      add({ mesh: 'box', pos: [x, h / 2, z], size: [len, h, 40], rot: -(deg + 90) * U.D2R, col, shine: 1 });
    }
  }
  function at(deg, r) {
    return ringPos(r, deg);
  }

  function buildFabrica(add, def) {
    floorTiles(add, def.floor, 260, R + 1100);
    wallRing(add, def, 110, '#1E2348', '#4DF3E8');
    backWalls(add, R + 1250, 2600, '#1A1F44', 24);
    // janelas noturnas na parede do fundo
    for (let i = 0; i < 24; i++) {
      const deg = (i + 0.5) * 15;
      const [x, z] = at(deg, R + 1220);
      for (let row = 0; row < 3; row++)
        add({ mesh: 'box', pos: [x, 700 + row * 420, z], size: [300, 280, 10], rot: -(deg + 90) * U.D2R, col: row === 1 ? '#3A4A9A' : '#2B3570', emit: 0.7 });
    }
    // ilhas de mesas com monitores
    for (let i = 0; i < 9; i++) {
      const deg = i * 40 + 20;
      if (def.hazards.some((h) => inArc(deg, h))) continue;
      const [x, z] = at(deg, R + 380);
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, 110, z], size: [360, 16, 150], rot, col: '#C9CEDB', shine: 12 });
      add({ mesh: 'box', pos: [x, 55, z], size: [340, 110, 20], rot, col: '#3A3F66' });
      for (const off of [-90, 90]) {
        const ox = x + Math.cos(rot) * off, oz = z - Math.sin(rot) * off;
        add({ mesh: 'box', pos: [ox, 190, oz], size: [130, 80, 10], rot, col: i % 2 ? '#4DF3E8' : '#9B6BFF', emit: 0.9 });
        add({ mesh: 'box', pos: [ox, 140, oz], size: [14, 30, 14], rot, col: '#1A1033' });
      }
      const [cx, cz] = at(deg + 6, R + 560);
      add({ mesh: 'cyl', pos: [cx, 45, cz], size: [70, 90, 70], col: '#E8323C', shine: 6 });
    }
    // quadro kanban
    {
      const deg = 180;
      const [x, z] = at(deg, R + 900);
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, 520, z], size: [900, 420, 14], rot, col: '#F3F6FF', emit: 0.25 });
      const cols = ['#FFC531', '#7CFF8A', '#FF6A78', '#7FD8FF'];
      for (let c = 0; c < 4; c++)
        for (let k = 0; k < 4; k++) {
          const off = -330 + c * 220;
          const ox = x + Math.cos(rot) * off, oz = z - Math.sin(rot) * off;
          add({ mesh: 'box', pos: [ox, 640 - k * 80, oz], size: [90, 60, 16], rot, col: cols[(c + k) % 4], emit: 0.4 });
        }
    }
    // plantas
    for (const deg of [10, 130, 205, 300]) {
      const [x, z] = at(deg, R + 220);
      add({ mesh: 'cyl', pos: [x, 40, z], size: [60, 80, 60], col: '#6A4A3A' });
      add({ mesh: 'sphere', pos: [x, 140, z], size: [90, 110, 90], col: '#3FAF5E' });
    }
    // perigo: rack de servidor (luzes piscando)
    hazardRack(add, 83, '#4DF3E8');
    // perigo: cafeteira industrial
    {
      const deg = 254;
      const [x, z] = at(deg, R + 170);
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, 160, z], size: [260, 320, 160], rot, col: '#2E2E36', shine: 20 });
      add({ mesh: 'box', pos: [x, 330, z], size: [200, 30, 140], rot, col: '#C8743A', emit: 0.5 });
      add({ mesh: 'cyl', pos: [x, 380, z], size: [90, 80, 90], col: '#B9BECF', shine: 30 });
      add({ mesh: 'box', pos: [x, 240, z], size: [60, 30, 170], rot, col: '#E8323C', emit: 1, blink: 30 });
    }
    // luminárias no teto
    for (let i = 0; i < 12; i++) {
      const [x, z] = at(i * 30, R + 300);
      add({ mesh: 'box', pos: [x, 1500, z], size: [420, 20, 90], rot: -(i * 30 + 90) * U.D2R, col: '#FFF6D8', emit: 1 });
    }
  }

  function hazardRack(add, degC, led) {
    for (let k = -1; k <= 1; k++) {
      const deg = degC + k * 11;
      const [x, z] = at(deg, R + 170);
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, 300, z], size: [200, 600, 160], rot, col: '#14141C', shine: 16 });
      for (let r = 0; r < 9; r++)
        add({ mesh: 'box', pos: [x, 80 + r * 60, z], size: [150, 10, 170], rot, col: r % 3 === 0 ? '#E8323C' : led, emit: 1, blink: 8 + ((r * 7 + k * 5) % 13) });
    }
  }

  function buildServidor(add, def) {
    floorTiles(add, def.floor, 200, R + 1100);
    // grade luminosa no piso
    for (let i = -6; i <= 6; i++) {
      add({ mesh: 'box', pos: [i * 400, 1, 0], size: [8, 2, 4400], col: '#1E6F9A', emit: 0.8 });
      add({ mesh: 'box', pos: [0, 1, i * 400], size: [4400, 2, 8], col: '#1E6F9A', emit: 0.8 });
    }
    wallRing(add, def, 90, '#0E1430', '#3FA9F5');
    backWalls(add, R + 1300, 2600, '#0B1026', 24);
    // fileiras de racks
    for (let i = 0; i < 18; i++) {
      const deg = i * 20 + 10;
      if (def.hazards.some((h) => inArc(deg, h))) continue;
      for (const r of [R + 360, R + 800]) {
        const [x, z] = at(deg, r);
        const rot = -(deg + 90) * U.D2R;
        add({ mesh: 'box', pos: [x, 380, z], size: [260, 760, 180], rot, col: '#10131C', shine: 20 });
        for (let k = 0; k < 10; k++)
          add({ mesh: 'box', pos: [x, 90 + k * 64, z], size: [200, 8, 190], rot, col: k % 4 === 0 ? '#7CFF8A' : '#3FA9F5', emit: 1, blink: 6 + ((i * 3 + k) % 11) });
      }
    }
    // calhas de cabos no alto
    for (let i = 0; i < 12; i++) {
      const [x, z] = at(i * 30, R + 600);
      add({ mesh: 'box', pos: [x, 1100, z], size: [520, 30, 60], rot: -(i * 30 + 90) * U.D2R, col: '#FFC531', shine: 4 });
    }
    // perigo: exaustor gigante
    {
      const deg = 177;
      const [x, z] = at(deg, R + 140);
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, 330, z], size: [620, 660, 60], rot, col: '#2A3350', shine: 10 });
      add({ mesh: 'cyl', pos: [x, 330, z], size: [520, 70, 520], rot, tilt: true, col: '#0B0F1A' });
      add({ mesh: 'box', pos: [x, 330, z], size: [480, 40, 80], rot, spin: true, col: '#7FD8FF', emit: 0.5 });
    }
    // perigo: cabo de alta tensão
    {
      const deg = 351;
      for (let k = 0; k < 5; k++) {
        const [x, z] = at(deg - 16 + k * 8, R + 120);
        add({ mesh: 'cyl', pos: [x, 60 + (k % 2) * 30, z], size: [26, 220, 26], col: '#1A1A1A' });
        add({ mesh: 'sphere', pos: [x, 190, z], size: [40, 40, 40], col: '#FFC531', emit: 1, blink: 5 + k });
      }
    }
  }

  function buildPraia(add, def) {
    floorTiles(add, def.floor, 300, R + 700);
    // mar: plano azul que vai até o horizonte no lado do perigo
    for (let i = 0; i < 9; i++) {
      const deg = 330 + i * 8;
      for (const r of [R + 500, R + 1300, R + 2300, R + 3600]) {
        const [x, z] = at(deg, r);
        add({ mesh: 'box', pos: [x, -14, z], size: [r * 0.16, 8, 900], rot: -(deg + 90) * U.D2R, col: r > R + 2000 ? '#2F86D6' : '#3FA9F5', emit: 0.35, shine: 40 });
      }
    }
    // areia além do ringue
    for (let i = 0; i < 20; i++) {
      const deg = i * 18 + 9;
      if (inArc(deg, def.hazards[0])) continue;
      const [x, z] = at(deg, R + 1500);
      add({ mesh: 'box', pos: [x, -12, z], size: [900, 10, 1600], rot: -(deg + 90) * U.D2R, col: '#E2C080' });
    }
    // céu: paredão claro bem longe + sol
    backWalls(add, R + 4200, 5200, '#8FD2F4', 28);
    {
      const [x, z] = at(350, R + 4000);
      add({ mesh: 'sphere', pos: [x, 1300, z], size: [420, 420, 60], col: '#FFE7A3', emit: 1 });
    }
    // corda do ringue
    const n = 36;
    for (let i = 0; i < n; i++) {
      const deg = (i + 0.5) * 10;
      if (def.hazards.some((h) => inArc(deg, h))) continue;
      const [x, z] = at(deg, R + 40);
      add({ mesh: 'box', pos: [x, 90, z], size: [250, 10, 10], rot: -(deg + 90) * U.D2R, col: '#F3F6FF' });
      if (i % 3 === 0) add({ mesh: 'cyl', pos: [x, 55, z], size: [18, 110, 18], col: '#8B5E3C' });
    }
    // coqueiros
    for (const deg of [30, 75, 120, 215, 260, 300]) {
      const [x, z] = at(deg, R + 500 + (deg % 3) * 120);
      add({ mesh: 'cyl', pos: [x, 380, z], size: [50, 760, 50], col: '#8B5E3C' });
      for (let k = 0; k < 5; k++) {
        const a = k * 1.256;
        add({ mesh: 'box', pos: [x + Math.cos(a) * 130, 760, z + Math.sin(a) * 130], size: [280, 18, 70], rot: -a, col: '#2F9E5B' });
      }
      add({ mesh: 'sphere', pos: [x, 740, z], size: [60, 60, 60], col: '#6A4A2A' });
    }
    // rede de tamboréu e guarda-sóis
    {
      const deg = 245;
      const [x, z] = at(deg, R + 300);
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, 130, z], size: [520, 140, 6], rot, col: '#F3F6FF', a: 0.55 });
      for (const off of [-270, 270]) add({ mesh: 'cyl', pos: [x + Math.cos(rot) * off, 110, z - Math.sin(rot) * off], size: [16, 220, 16], col: '#3A2A1A' });
    }
    for (const deg of [100, 140, 285]) {
      const [x, z] = at(deg, R + 260);
      add({ mesh: 'cyl', pos: [x, 130, z], size: [14, 260, 14], col: '#F3F6FF' });
      add({ mesh: 'half', pos: [x, 250, z], size: [200, 70, 200], col: deg === 140 ? '#E8323C' : '#FFC531', shine: 4 });
    }
    // perigo: churrasqueira
    {
      const deg = 178;
      const [x, z] = at(deg, R + 160);
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, 90, z], size: [360, 180, 140], rot, col: '#3A3A44', shine: 10 });
      add({ mesh: 'box', pos: [x, 186, z], size: [320, 10, 120], rot, col: '#FF7A3C', emit: 1, blink: 9 });
    }
  }

  // ---------------- Telhado na Tempestade ----------------
  function buildChuva(add, def) {
    floorTiles(add, def.floor, 220, R + 1000);
    // ralos e faixas de drenagem no piso
    for (let i = -5; i <= 5; i++) add({ mesh: 'box', pos: [i * 440, 1, 0], size: [10, 2, 4000], col: '#11151F', shine: 30 });
    // mureta baixa (parapeito) com luz de obra
    wallRing(add, def, 100, '#2B3140', '#FFB347');
    // cidade lá embaixo: prédios escuros com janelas acesas
    for (let i = 0; i < 30; i++) {
      const deg = i * 12 + 4;
      const r = R + 1700 + (i % 4) * 520;
      const [x, z] = at(deg, r);
      const h = 900 + ((i * 53) % 7) * 260;
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, h / 2 - 600, z], size: [420, h, 300], rot, col: '#0E1322', shine: 6 });
      for (let k = 0; k < 6; k++) {
        if ((i * 7 + k * 3) % 5 === 0) continue;
        const ox = x + Math.cos(rot) * ((k % 3) - 1) * 110, oz = z - Math.sin(rot) * ((k % 3) - 1) * 110;
        add({ mesh: 'box', pos: [ox, h - 700 - Math.floor(k / 3) * 180, oz], size: [60, 80, 310], rot, col: (i + k) % 3 ? '#FFD38A' : '#8FC8FF', emit: 0.9, blink: (i + k) % 9 === 0 ? 40 : 0 });
      }
    }
    // céu de tempestade
    backWalls(add, R + 4300, 5200, '#121A2E', 28);
    // casa de máquinas e porta da escada
    {
      const deg = 200;
      const [x, z] = at(deg, R + 520);
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, 230, z], size: [560, 460, 320], rot, col: '#3A4152', shine: 8 });
      add({ mesh: 'box', pos: [x, 470, z], size: [600, 24, 360], rot, col: '#2A2F3C' });
      add({ mesh: 'box', pos: [x, 150, z], size: [150, 300, 330], rot, col: '#1B1F2A', shine: 14 });
      add({ mesh: 'box', pos: [x, 330, z], size: [120, 26, 340], rot, col: '#7CFF8A', emit: 1 }); // placa de saída
    }
    // letreiro FABRICAR no alto (luz de neon)
    {
      const deg = 150;
      const [x, z] = at(deg, R + 1100);
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, 540, z], size: [1100, 30, 40], rot, col: '#2A2F3C' });
      for (const off of [-480, 480]) add({ mesh: 'box', pos: [x + Math.cos(rot) * off, 270, z - Math.sin(rot) * off], size: [26, 540, 26], col: '#2A2F3C' });
      for (let k = 0; k < 8; k++) {
        const off = -420 + k * 120;
        add({ mesh: 'box', pos: [x + Math.cos(rot) * off, 680, z - Math.sin(rot) * off], size: [90, 200, 20], rot, col: k % 2 ? '#FF3FA4' : '#4DF3E8', emit: 1, blink: k === 5 ? 23 : 0 });
      }
    }
    // condensadoras de ar e canos
    for (const deg of [20, 45, 315, 290]) {
      const [x, z] = at(deg, R + 330);
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, 90, z], size: [220, 180, 160], rot, col: '#8A93A6', shine: 18 });
      add({ mesh: 'cyl', pos: [x, 120, z], size: [130, 20, 130], rot, tilt: true, col: '#2A2F3C' });
      add({ mesh: 'box', pos: [x, 120, z], size: [120, 10, 30], rot, spin: true, col: '#4A5266' });
    }
    // perigo: antena de rádio (descargas)
    {
      const deg = 90;
      const [x, z] = at(deg, R + 220);
      add({ mesh: 'box', pos: [x, 60, z], size: [260, 120, 260], col: '#2A2F3C', shine: 10 });
      for (let k = 0; k < 9; k++) add({ mesh: 'cyl', pos: [x, 160 + k * 150, z], size: [60 - k * 5, 150, 60 - k * 5], col: k % 2 ? '#E8323C' : '#DADFEA', shine: 12 });
      add({ mesh: 'sphere', pos: [x, 1540, z], size: [60, 60, 60], col: '#FF4A4A', emit: 1, blink: 20 });
      for (let k = 0; k < 4; k++) add({ mesh: 'sphere', pos: [x + (k - 1.5) * 50, 240 + k * 330, z], size: [36, 36, 36], col: '#9FD8FF', emit: 1, blink: 4 + k });
    }
    // perigo: caixa d'água transbordando
    {
      const deg = 258;
      const [x, z] = at(deg, R + 240);
      for (const [ox, oz] of [[-110, -110], [110, -110], [-110, 110], [110, 110]]) add({ mesh: 'cyl', pos: [x + ox, 110, z + oz], size: [24, 220, 24], col: '#3A4152' });
      add({ mesh: 'cyl', pos: [x, 380, z], size: [360, 320, 360], col: '#5A8FB8', shine: 24 });
      add({ mesh: 'half', pos: [x, 540, z], size: [370, 120, 370], col: '#4A7AA0', shine: 24 });
      add({ mesh: 'box', pos: [x, 260, z], size: [40, 300, 40], col: '#3FA9F5', a: 0.6, emit: 0.4 }); // água vazando
    }
  }

  // ---------------- Fim do Mundo das IA ----------------
  function buildFim(add, def) {
    floorTiles(add, def.floor, 240, R + 1100);
    // rachaduras incandescentes no piso
    for (let i = 0; i < 14; i++) {
      const a = i * 0.9 + 0.3;
      const r = 300 + ((i * 97) % 5) * 260;
      add({ mesh: 'box', pos: [Math.cos(a) * r, 1, Math.sin(a) * r], size: [180 + (i % 3) * 90, 2, 10], rot: a * 1.7, col: '#FF6A2E', emit: 1, blink: i % 4 === 0 ? 17 : 0 });
    }
    wallRing(add, def, 80, '#2A1A1E', '#FF4A2E');
    // céu vermelho e paredão distante
    backWalls(add, R + 4400, 5600, '#3A0E10', 28);
    // racks gigantes tombados e quebrados (monólitos)
    for (let i = 0; i < 16; i++) {
      const deg = i * 22.5 + 8;
      if (def.hazards.some((h) => inArc(deg, h))) continue;
      const r = R + 600 + (i % 3) * 380;
      const [x, z] = at(deg, r);
      const h = 900 + ((i * 37) % 5) * 300;
      const rot = -(deg + 90) * U.D2R + ((i % 4) - 1.5) * 0.12;
      add({ mesh: 'box', pos: [x, h / 2 - 80, z], size: [300, h, 220], rot, col: '#17121A', shine: 14 });
      for (let k = 0; k < 7; k++) if ((i + k) % 3) add({ mesh: 'box', pos: [x, 120 + k * (h / 8), z], size: [230, 10, 230], rot, col: (i + k) % 4 ? '#FF4A2E' : '#FFB347', emit: 1, blink: (i * 5 + k * 3) % 4 === 0 ? 7 + (k % 5) : 0 });
    }
    // braços robóticos parados (cabos e juntas)
    for (const deg of [35, 125, 230, 300]) {
      const [x, z] = at(deg, R + 380);
      add({ mesh: 'cyl', pos: [x, 80, z], size: [140, 160, 140], col: '#3A2A2E', shine: 16 });
      add({ mesh: 'sphere', pos: [x, 180, z], size: [110, 110, 110], col: '#4A3A3E', shine: 20 });
      add({ mesh: 'box', pos: [x + 120, 300, z], size: [320, 50, 60], rot: -0.6, col: '#5A4A4E', shine: 16 });
      add({ mesh: 'sphere', pos: [x + 250, 400, z], size: [60, 60, 60], col: '#FF6A2E', emit: 1, blink: 13 });
    }
    // anéis do núcleo flutuando no céu (o núcleo de verdade é o perigo)
    {
      const [x, z] = at(180, R + 2600);
      add({ mesh: 'sphere', pos: [x, 1700, z], size: [700, 700, 700], col: '#FF5A2A', emit: 1 });
      add({ mesh: 'box', pos: [x, 1700, z], size: [1600, 20, 1600], spin: true, col: '#FFB347', emit: 0.8, a: 0.5 });
    }
    // perigo: núcleo instável (energia exposta)
    {
      const deg = 180;
      const [x, z] = at(deg, R + 200);
      const rot = -(deg + 90) * U.D2R;
      add({ mesh: 'box', pos: [x, 60, z], size: [420, 120, 300], rot, col: '#241418', shine: 10 });
      add({ mesh: 'sphere', pos: [x, 300, z], size: [260, 260, 260], col: '#FF4A2E', emit: 1, blink: 6 });
      add({ mesh: 'cyl', pos: [x, 300, z], size: [420, 30, 420], rot, tilt: true, col: '#FFB347', emit: 0.8 });
      for (const off of [-170, 170]) add({ mesh: 'box', pos: [x + Math.cos(rot) * off, 260, z - Math.sin(rot) * off], size: [40, 520, 40], rot, col: '#3A2A2E', shine: 14 });
    }
    // perigo: fenda de dados (chão aberto com vapor)
    {
      const deg = 348;
      for (let k = 0; k < 6; k++) {
        const [x, z] = at(deg - 15 + k * 6, R + 130);
        add({ mesh: 'box', pos: [x, 0, z], size: [80, 6, 160], rot: -(deg + 90) * U.D2R, col: '#FF9A3D', emit: 1, blink: 9 + k });
      }
    }
  }

  // ---------------- itens prontos para o GL (matrizes no mundo) ----------------
  const built = {};
  function hex(h) {
    const n = parseInt(h.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  function build(id) {
    if (built[id]) return built[id];
    const M = FF.GL.M;
    const def = DEFS[id];
    const items = [];
    def.build((it) => {
      const s = it.size;
      let m = M.T(it.pos[0], it.pos[1], it.pos[2]);
      if (it.rot) m = M.mul(m, M.Ry(it.rot));
      if (it.tilt) m = M.mul(m, M.Rx(Math.PI / 2));
      const sc = M.S(s[0] / (it.mesh === 'box' ? 1 : 2), s[1] / (it.mesh === 'box' || it.mesh === 'cyl' ? 1 : 2), s[2] / (it.mesh === 'box' ? 1 : 2));
      items.push({ mesh: it.mesh, base: M.mul(m, sc), pre: it.spin ? m : null, sc: it.spin ? sc : null, col: hex(it.col), a: it.a || 1, shine: it.shine || 1, emit: it.emit || 0, blink: it.blink || 0, pos: it.pos, r: Math.hypot(...(it.size || [100, 100, 100])) / 2 });
    }, def);
    built[id] = items;
    return items;
  }

  // ---------------- estado do eixo numa partida ----------------
  class State {
    constructor(id) {
      this.id = DEFS[id] ? id : 'fabrica';
      this.def = DEFS[this.id];
      this.reset(0);
    }
    reset(theta) {
      this.theta = theta || 0;
      this.dir();
      // x = STAGE_W/2 fica no centro da arena
      this.P = [-this.d[0] * R, -this.d[1] * R];
      this.chord();
    }
    dir() {
      this.d = [Math.cos(this.theta), Math.sin(this.theta)];
      this.n = [-this.d[1], this.d[0]];
    }
    world(x, z) {
      return [this.P[0] + x * this.d[0] + z * this.n[0], this.P[1] + x * this.d[1] + z * this.n[1]];
    }
    local(w) {
      const rx = w[0] - this.P[0], rz = w[1] - this.P[1];
      return [rx * this.d[0] + rz * this.d[1], rx * this.n[0] + rz * this.n[1]];
    }
    // limites do eixo dentro do círculo do ringue
    chord() {
      const pd = this.P[0] * this.d[0] + this.P[1] * this.d[1];
      const pp = this.P[0] * this.P[0] + this.P[1] * this.P[1];
      const disc = pd * pd - pp + WALL * WALL;
      if (disc <= 0) {
        this.lo = 70;
        this.hi = FF.STAGE_W - 70;
        return;
      }
      const sq = Math.sqrt(disc);
      this.lo = -pd - sq;
      this.hi = -pd + sq;
    }
    // gira o eixo aos poucos até passar pelos dois lutadores de novo
    realign(B) {
      const [a, b] = B.f;
      if (a.state === 'step' || b.state === 'step' || a.state === 'thrown' || b.state === 'thrown') return;
      if (Math.abs(a.z) < 0.4 && Math.abs(b.z) < 0.4) return;
      const wa = this.world(a.x, a.z), wb = this.world(b.x, b.z);
      const dx = wb[0] - wa[0], dz = wb[1] - wa[1];
      const dist = Math.hypot(dx, dz);
      if (dist < 30) return;
      // o eixo é uma reta: usa o sentido mais próximo (trocar de lado não gira 180°)
      const phi = Math.atan2(dz, dx);
      let dt = phi - this.theta;
      while (dt > Math.PI) dt -= Math.PI * 2;
      while (dt < -Math.PI) dt += Math.PI * 2;
      if (dt > Math.PI / 2) dt -= Math.PI;
      else if (dt < -Math.PI / 2) dt += Math.PI;
      // guarda posições no mundo de tudo que vive no eixo
      const keep = [];
      for (const f of B.f) keep.push([f, this.world(f.x, f.z), this.world(f.prevX, f.z)]);
      const pk = B.projectiles.map((p) => [p, this.world(p.x, p.z || 0)]);
      const sk = B.stands.map((s) => [s, this.world(s.x, 0)]);
      const xm = (a.x + b.x) / 2;
      const mid = [(wa[0] + wb[0]) / 2, (wa[1] + wb[1]) / 2];
      this.theta += Math.abs(dt) < 0.002 ? dt : dt * 0.2;
      this.theta = ((this.theta % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      this.dir();
      this.P = [mid[0] - xm * this.d[0], mid[1] - xm * this.d[1]];
      for (const [f, w, wp] of keep) {
        const l = this.local(w);
        f.x = l[0];
        f.z = Math.abs(l[1]) < 0.4 ? 0 : l[1];
        f.prevX = this.local(wp)[0];
      }
      for (const [p, w] of pk) {
        const l = this.local(w);
        p.x = l[0];
        p.z = l[1];
      }
      for (const [s, w] of sk) s.x = this.local(w)[0];
      this.chord();
    }
    // ângulo (graus) do ponto do muro onde o lutador encostou
    wallAngle(f) {
      const w = this.world(f.x, f.z);
      return Math.atan2(w[1], w[0]) / U.D2R;
    }
    hazardAt(f) {
      const deg = this.wallAngle(f);
      return this.def.hazards.find((h) => inArc(deg, h)) || null;
    }
    // ---------------- câmera (para o GL) ----------------
    // view: câmera atrás do plano da luta, olhando para dentro da tela
    view(cam) {
      const c = this.world(cam.x, 0);
      const C = [c[0] - this.n[0] * CAM_D, c[1] - this.n[1] * CAM_D];
      const d = this.d, n = this.n;
      const r0 = [d[0], 0, d[1], -(d[0] * C[0] + d[1] * C[1])];
      const r1 = [0, 1, 0, -CAM_H];
      const r2 = [-n[0], 0, -n[1], n[0] * C[0] + n[1] * C[1]];
      return new Float32Array([r0[0], r1[0], r2[0], 0, r0[1], r1[1], r2[1], 0, r0[2], r1[2], r2[2], 0, r0[3], r1[3], r2[3], 1]);
    }
    proj(cam, sx, sy) {
      const W = FF.W, H = FF.H;
      const f = cam.zoom * CAM_D;
      const cy = FF.GROUND_Y - cam.zoom * CAM_H;
      const A = (2 * f) / W, Ay = (2 * f) / H;
      const Bx = (2 * sx) / W;
      const By = 1 - (2 * (cy + sy)) / H;
      const near = 60, far = 12000;
      const a = (far + near) / (far - near), b = (-2 * far * near) / (far - near);
      return new Float32Array([A, 0, 0, 0, 0, Ay, 0, 0, -Bx, -By, -a, -1, 0, 0, b, 0]);
    }
    items() {
      return build(this.id);
    }
  }

  // escala e deslocamento de quem está fora do plano da luta (z ≠ 0)
  function depth(z) {
    const k = CAM_D / (CAM_D + z);
    return { k, oy: -CAM_H * (1 - k) };
  }

  return { DEFS, LIST, State, depth, R, CAM_D, CAM_H, build };
})();
