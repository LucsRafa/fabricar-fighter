// ============================================================
// CENAS DOS FECHAMENTOS — a cutscene de cada personagem quando o
// fechamento termina com o especial definitivo.
// Toda cena segue o mesmo roteiro: tarjas de cinema e um cartão com
// o nome do golpe → ação na arena → inserto em tela cheia (2D, igual
// nos três motores) → volta à arena e o carimbo bate.
// A câmera só usa zoom e tremida (a vista 3D é fixa). Os lutadores
// ficam dentro da arena e no plano da luta (z = 0).
// Tudo cômico: ninguém se machuca de verdade, só perde o emprego.
// ============================================================
FF.Cenas = (function () {
  const U = FF.U;
  const W = FF.W, H = FF.H;
  const DUR = 250; // duração da cena, em quadros de 60 Hz
  const INS = [112, 196]; // inserto em tela cheia (do quadro, até o quadro)
  const CARIMBO = 205; // o carimbo bate aqui
  const BARRA = 90; // altura das tarjas de cinema
  const MONO = 'ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace';
  const cl = (v) => U.clamp(v, 0, 1);
  const T = (ctx, s, x, y, o) => FF.text(ctx, s, x, y, o);

  // aleatório com semente: o mesmo céu estrelado em todo quadro
  function semente(n) {
    let s = n;
    return () => ((s = (s * 16807) % 2147483647) / 2147483647);
  }
  // 'MARCELÃO' → 'Marcelão'
  function nome(f) {
    return f.def.name.replace(/\s*\(.*\)\s*/, '').toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
  }
  function retrato(ctx, f, x, y, sc, facing, face) {
    FF.Anim.drawPortrait(ctx, f.id, x, y, sc, facing, face, f.colors);
  }
  // brilho de 4 pontas
  function brilho(ctx, x, y, r, cor, a) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a || 0);
    ctx.fillStyle = cor;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const rr = i % 2 ? r * 0.22 : r;
      ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // janela de programa (barra de título + corpo)
  function janela(ctx, x, y, w, h, titulo, o) {
    o = o || {};
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x + 14, y + 16, w, h);
    ctx.fillStyle = o.fundo || '#0B1020';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = o.barra || '#1A2340';
    ctx.fillRect(x, y, w, 56);
    ctx.strokeStyle = o.borda || '#4DF3E8';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, h);
    ['#FF5F57', '#FEBC2E', '#28C840'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x + 32 + i * 30, y + 28, 9, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
    T(ctx, titulo, x + w / 2, y + 29, { size: 26, font: o.fonte || MONO, weight: '700', color: o.corTitulo || '#C9CEF5', lw: 0 });
  }
  // linhas digitadas aos poucos: n = caracteres já à mostra
  function digita(ctx, linhas, n, x, y, lh, size) {
    let resto = Math.floor(n);
    let cursor = null;
    linhas.forEach((ln, i) => {
      if (resto <= 0) return;
      const parte = ln.s.slice(0, resto);
      resto -= ln.s.length + 6; // pausa curta entre as linhas
      T(ctx, parte, x, y + i * lh, { size, font: MONO, weight: '700', align: 'left', color: ln.c || '#E6F3FF', lw: 0 });
      if (resto <= 0) cursor = { i, parte };
    });
    if (cursor && Math.floor(n / 4) % 2 === 0) {
      ctx.save();
      ctx.font = `700 ${size}px ${MONO}`;
      const cw = ctx.measureText(cursor.parte).width;
      ctx.fillStyle = '#E6F3FF';
      ctx.fillRect(x + cw + 6, y + cursor.i * lh - size * 0.45, size * 0.55, size * 0.9);
      ctx.restore();
    }
  }
  // fundo de inserto: degradê radial e linhas de velocidade (como a cena do Lucas)
  function fundo(ctx, c1, c2) {
    const g = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.7);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  function estrelas(ctx, t, n, s) {
    const r = semente(s || 11);
    ctx.save();
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = r() * H, z = r();
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.08 + i));
      ctx.fillStyle = z > 0.85 ? '#FFE9A8' : '#FFFFFF';
      ctx.fillRect(x, y, 2 + z * 3, 2 + z * 3);
    }
    ctx.restore();
  }
  // folha de papel com o rosto impresso (Marcus)
  function folha(ctx, f, x, y, rot, sc, deitada) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(sc, sc * (deitada ? 0.22 : 1));
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-96, -122, 200, 260);
    ctx.fillStyle = '#FBFBF6';
    ctx.strokeStyle = '#1A1033';
    ctx.lineWidth = 4;
    ctx.fillRect(-100, -130, 200, 260);
    ctx.strokeRect(-100, -130, 200, 260);
    // canto dobrado
    ctx.fillStyle = '#DAD9CF';
    ctx.beginPath();
    ctx.moveTo(60, -130);
    ctx.lineTo(100, -90);
    ctx.lineTo(60, -90);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.globalAlpha = 0.85;
    if ('filter' in ctx) ctx.filter = 'grayscale(1) contrast(1.2)';
    ctx.beginPath();
    ctx.rect(-90, -120, 180, 160);
    ctx.clip();
    retrato(ctx, f, 0, -20, 1.0, 1, 'shock');
    ctx.restore();
    ctx.fillStyle = '#8C93C9';
    for (let i = 0; i < 4; i++) ctx.fillRect(-70, 50 + i * 16, i === 3 ? 80 : 140, 6);
    ctx.restore();
  }
  // cartão da HU (Tom)
  function cartaoHU(ctx, x, y, rot, sc) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(sc, sc);
    ctx.fillStyle = '#F3F6FF';
    ctx.strokeStyle = '#1A1033';
    ctx.lineWidth = 8;
    ctx.fillRect(-220, -150, 440, 300);
    ctx.strokeRect(-220, -150, 440, 300);
    ctx.fillStyle = '#E8323C';
    ctx.fillRect(-220, -150, 440, 56);
    T(ctx, 'HU-0001', -200, -122, { size: 26, align: 'left', color: '#F3F6FF', lw: 0 });
    T(ctx, 'Desligar colaborador', 0, -40, { size: 30, font: FF.FONT_UI, weight: '700', color: '#1A1033', lw: 0 });
    T(ctx, 'Prioridade: AGORA', 0, 10, { size: 26, font: FF.FONT_UI, weight: '700', color: '#E8323C', lw: 0 });
    T(ctx, 'Pontos: 1', 0, 60, { size: 24, font: FF.FONT_UI, weight: '700', color: '#5A6190', lw: 0 });
    ctx.restore();
  }
  // caixa de papelão com a plantinha (Tom)
  function caixa(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#3E8E3A';
    for (const [a, l] of [[-0.6, 70], [-0.2, 90], [0.3, 80]]) {
      ctx.save();
      ctx.translate(40, -40);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, -l / 2, 14, l / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#F3F6FF';
    ctx.fillRect(-70, -70, 46, 50);
    T(ctx, '#1 DEV', -47, -45, { size: 12, font: FF.FONT_UI, weight: '700', color: '#1A1033', lw: 0 });
    ctx.fillStyle = '#B9803F';
    ctx.strokeStyle = '#1A1033';
    ctx.lineWidth = 5;
    ctx.fillRect(-110, -40, 220, 130);
    ctx.strokeRect(-110, -40, 220, 130);
    ctx.fillStyle = '#9A6A32';
    ctx.fillRect(-110, -40, 220, 22);
    ctx.restore();
  }

  // ---------------------------------------------------------
  // ROTEIROS: arena(c, s) roda a cada quadro; over(ctx, c, s) desenha
  // por cima da arena; insert(ctx, c, t) é o inserto (t a partir de 0)
  // ---------------------------------------------------------
  const ROT = {
    // Andinho: abre o notebook e o Cladiio formata o rival
    andinho: {
      arena(c, s) {
        const { B, w, l } = c;
        if (s === 0) {
          c.pose(w, 'super');
          w.prop = 'laptop';
          c.cam(1.32, w.x);
        }
        if (s === 14) c.sfx('laptop');
        if (s > 20 && s < INS[0] && s % 9 === 0) c.sfx('type', 0.5);
        if (s === 46) c.cam(1.14, c.meio);
        if (s > 40 && s < INS[0] && s % 3 === 0) B.fx.code(l.x + U.rand(-90, 90), c.hy + U.rand(-150, 130), 2);
        if (s > 40 && s % 12 === 0) l.flash = 3;
        if (s > 84 && s < INS[0]) {
          l.vanish = cl((s - 84) / 28) * 0.7;
          l.x = c.lx + (s % 4 < 2 ? 1 : -1) * (4 + ((s * 7) % 9)); // falha de imagem (sem sorteio: mexe na posição)
        }
        if (s === INS[0]) {
          l.x = c.lx;
          l.vanish = 1;
        }
        if (s === INS[1]) {
          c.pose(w, 'win');
          c.cam(1.14, w.x);
          B.fx.text(c.lx, c.hy - 80, '404', '#4DF3E8', 70, 70);
          B.fx.code(c.lx, c.hy, 10);
        }
      },
      insert(ctx, c, t) {
        const { l } = c;
        ctx.fillStyle = '#05080F';
        ctx.fillRect(0, 0, W, H);
        janela(ctx, 120, 150, W - 240, H - 300, 'cladiio@fabrica: ~/rh', {});
        const alvo = nome(l).toLowerCase();
        const linhas = [
          { s: `$ cladiio formata --rival ${alvo}`, c: '#4DF3E8' },
          { s: '> lendo commits ............ 3 ("ajustes")' },
          { s: '> tirando do Slack ......... OK' },
          { s: '> devolvendo o crachá ...... OK' },
          { s: '> formatando ...' },
        ];
        digita(ctx, linhas, t * 3.4, 170, 260, 62, 34);
        const k = cl((t - 42) / 26);
        if (t > 40) {
          // barra de progresso
          ctx.strokeStyle = '#4DF3E8';
          ctx.lineWidth = 3;
          ctx.strokeRect(170, 590, 720, 40);
          ctx.fillStyle = '#4DF3E8';
          ctx.fillRect(176, 596, 708 * k, 28);
          T(ctx, `${Math.round(k * 100)}%`, 920, 611, { size: 32, font: MONO, weight: '700', align: 'left', color: '#4DF3E8', lw: 0 });
        }
        if (t > 70) T(ctx, `${alvo}: rival não encontrado (404)`, 170, 700, { size: 38, font: MONO, weight: '700', align: 'left', color: '#FF5F6A', lw: 0 });
        // o rosto do rival se desfazendo em faixas
        const px = W - 450, py = 470;
        ctx.save();
        ctx.strokeStyle = '#2B3560';
        ctx.lineWidth = 3;
        ctx.strokeRect(px - 200, py - 210, 400, 420);
        T(ctx, 'rival.png', px, py + 240, { size: 24, font: MONO, weight: '700', color: '#8C93C9', lw: 0 });
        for (let b = 0; b < 10; b++) {
          const y0 = py - 200 + b * 40;
          ctx.save();
          ctx.beginPath();
          ctx.rect(px - 200, y0, 400, 40);
          ctx.clip();
          const off = Math.sin(b * 7.3 + t * 0.9) * 140 * k;
          ctx.globalAlpha = 1 - k * (0.5 + 0.5 * ((b * 37) % 10) / 10);
          retrato(ctx, l, px + off, py, 2.2, -1, 'shock');
          ctx.restore();
        }
        ctx.restore();
      },
    },

    // Marcelão: três repetições de supino com o rival e o lançamento até a Lua
    marcelao: {
      arena(c, s) {
        const { B, w, l, m } = c;
        if (s === 0) {
          c.pose(w, 'win');
          c.cam(1.3, w.x);
        }
        if (s < 40 && s % 6 === 0) B.fx.dust(w.x, 0, 3);
        if (s === 20) c.sfx('inhale');
        if (s === 40) {
          c.pose(l, 'thrown');
          l.thrownRot = 90 * w.facing;
          c.sfx('throw');
          c.cam(1.16, w.x);
        }
        if (s >= 40 && s < 86) {
          // supino: sobe e desce em cima da cabeça
          const ph = (s - 40) / 14;
          l.x = w.x;
          l.y = -(w.def.height - 10) - Math.abs(Math.sin(ph * Math.PI)) * 60;
          for (const [q, n] of [[52, '1!'], [66, '2!'], [80, '3!']]) {
            if (s === q) {
              B.fx.text(w.x + w.facing * 150, -w.def.height - 140, n, '#FFC531', 64, 40);
              c.sfx('punchL', 0.6);
              B.fx.dust(w.x, 0, 4);
            }
          }
        }
        if (s === 86) {
          m.vy = -30;
          c.sfx('punchH');
          B.cam.shake(26);
          B.fx.dust(w.x, 0, 18);
          c.cam(1.0, w.x);
        }
        if (s > 86 && s < INS[0]) {
          l.y += m.vy;
          m.vy -= 1.6;
          l.thrownRot += 26;
          if (s % 2 === 0) B.fx.dust(l.x, l.y + 40, 2);
          if (l.y < -1700) l.vanish = 1;
        }
        if (s === INS[0]) {
          l.vanish = 1;
          l.y = 0;
          l.thrownRot = 0;
        }
        if (s === INS[1]) c.cam(1.18, w.x);
        if (s === INS[1] + 34) c.sfx('ok', 0.6);
      },
      over(ctx, c, s) {
        // de volta à arena: uma estrelinha nova pisca no céu
        if (s < INS[1] + 30) return;
        const a = cl((s - INS[1] - 30) / 8);
        const r = 26 + Math.sin(s * 0.3) * 8;
        ctx.save();
        ctx.globalAlpha = a;
        brilho(ctx, W * 0.7, 230, r * 2.2, 'rgba(255,233,168,0.35)', s * 0.02);
        brilho(ctx, W * 0.7, 230, r, '#FFFFFF', s * 0.02);
        ctx.restore();
      },
      insert(ctx, c, t) {
        const { l } = c;
        fundo(ctx, '#141A4A', '#02030A');
        estrelas(ctx, t, 140, 7);
        // a Terra lá embaixo
        ctx.save();
        ctx.fillStyle = '#2E6BD8';
        ctx.beginPath();
        ctx.arc(260, H + 1050, 1250, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3FAF5A';
        for (const [x, y, r] of [[60, H - 160, 160], [520, H - 120, 120], [900, H - 40, 140]]) {
          ctx.beginPath();
          ctx.ellipse(x, y, r * 1.6, r * 0.5, -0.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(140,200,255,0.5)';
        ctx.lineWidth = 26;
        ctx.beginPath();
        ctx.arc(260, H + 1050, 1262, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        // a Lua
        const bate = t >= 50 ? Math.sin((t - 50) * 1.4) * Math.max(0, 12 - (t - 50)) : 0;
        const mx = W - 380 + bate, my = 300;
        ctx.save();
        ctx.fillStyle = '#E3E5EE';
        ctx.beginPath();
        ctx.arc(mx, my, 190, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#C3C6D6';
        for (const [x, y, r] of [[-60, -50, 40], [70, 30, 30], [-20, 80, 24], [90, -80, 18]]) {
          ctx.beginPath();
          ctx.arc(mx + x, my + y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        // o rival voando em espiral até a Lua
        const k = cl(t / 50);
        const e = U.easeIn(k);
        const x0 = 260, y0 = H - 200, x1 = mx - 120, y1 = my + 70;
        const rx = x0 + (x1 - x0) * e + Math.sin(k * 9) * 40 * (1 - k);
        const ry = y0 + (y1 - y0) * e - Math.sin(k * Math.PI) * 220;
        const sc = 1.3 - 0.75 * e;
        if (t < 50) {
          for (let i = 4; i >= 1; i--) {
            ctx.save();
            ctx.globalAlpha = 0.12 * (5 - i);
            retrato(ctx, l, rx - i * 30, ry + i * 26, sc, 1, 'shock');
            ctx.restore();
          }
          ctx.save();
          ctx.translate(rx, ry);
          ctx.rotate(t * 0.35);
          retrato(ctx, l, 0, 0, sc, 1, 'shock');
          ctx.restore();
          T(ctx, 'aaaaaaa…', rx - 140, ry + 120, { size: 30, font: FF.FONT_UI, weight: '700', color: '#C9CEF5', lw: 5, alpha: 0.8 });
        } else {
          // encaixado na Lua, com brilho de impacto
          ctx.save();
          ctx.translate(x1 + bate, y1);
          ctx.rotate(-0.4);
          retrato(ctx, l, 0, 0, 0.55, 1, 'hurt');
          ctx.restore();
          const b = cl(1 - (t - 50) / 14);
          if (b > 0) brilho(ctx, x1 + bate, y1, 150 * (1.4 - b), `rgba(255,233,168,${b})`, t * 0.1);
          T(ctx, 'TOINC!', mx - 40, my - 250, { size: 70, color: '#FFC531', lw: 10, alpha: cl((t - 50) / 4) });
        }
        if (t > 58) T(ctx, 'Home office… na Lua.', W / 2, H - 180, { size: 60, color: '#FFFFFF', lw: 10, alpha: cl((t - 58) / 8) });
      },
    },

    // Jailson: teste de carga em cima do rival até o servidor cair
    jailson: {
      arena(c, s) {
        const { B, w, l } = c;
        if (s === 0) {
          c.pose(w, 'win');
          c.cam(1.3, w.x);
        }
        if (s === 36) c.cam(1.14, c.meio);
        if (s > 30 && s < INS[0]) {
          if (s % 4 === 0) B.fx.text(l.x + U.rand(-170, 170), c.hy - 120 + U.rand(-60, 60), U.choice(['GET /rival 500', 'TIMEOUT', 'ERRO 500', '503', 'NULL', 'FAIL', 'BUG']), U.choice(['#E8323C', '#FF8A3C', '#FFC531']), 30, 40);
          if (s % 10 === 0) {
            l.flash = 4;
            c.sfx('punchL', 0.5);
            B.cam.shake(2 + (s - 30) / 14);
          }
          l.x = c.lx + Math.sin(s * 0.9) * (s - 30) * 0.12;
        }
        if (s === INS[0]) l.x = c.lx;
        if (s === INS[1]) {
          c.pose(l, 'lose');
          c.cam(1.14, c.meio);
        }
      },
      insert(ctx, c, t) {
        const { l } = c;
        fundo(ctx, '#1A2050', '#080A1C');
        janela(ctx, 100, 140, W - 200, H - 280, `PAINEL DE CARGA · ${nome(l).toLowerCase()}.exe`, { fundo: '#0E1226', borda: '#E8323C' });
        // gráfico de usuários simultâneos
        const gx = 180, gy = 260, gw = 1000, gh = 520;
        ctx.save();
        ctx.strokeStyle = '#2B3560';
        ctx.lineWidth = 2;
        for (let i = 0; i <= 5; i++) {
          ctx.beginPath();
          ctx.moveTo(gx, gy + (gh * i) / 5);
          ctx.lineTo(gx + gw, gy + (gh * i) / 5);
          ctx.stroke();
        }
        T(ctx, 'usuários simultâneos', gx, gy - 30, { size: 26, font: FF.FONT_UI, weight: '700', align: 'left', color: '#8C93C9', lw: 0 });
        const caiu = t >= 52;
        const n = Math.min(60, Math.floor(t * 1.2));
        ctx.strokeStyle = caiu ? '#E8323C' : '#7CFF8A';
        ctx.lineWidth = 6;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i <= n; i++) {
          const v = caiu && i > 44 ? 0 : Math.min(1, Math.pow(i / 44, 2.4));
          const x = gx + (gw * i) / 60, y = gy + gh - v * gh * 0.95 + (i % 3) * 3;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
        // medidor de CPU do rival
        const cpu = caiu ? 1 : cl(t / 50);
        const cx = 1500, cy = 360;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = 30;
        ctx.strokeStyle = '#2B3560';
        ctx.beginPath();
        ctx.arc(cx, cy, 130, Math.PI * 0.8, Math.PI * 2.2);
        ctx.stroke();
        ctx.strokeStyle = cpu > 0.8 ? '#E8323C' : cpu > 0.5 ? '#FFC531' : '#7CFF8A';
        ctx.beginPath();
        ctx.arc(cx, cy, 130, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * cpu));
        ctx.stroke();
        ctx.restore();
        T(ctx, `CPU ${Math.round(cpu * 100)}%`, cx, cy + 10, { size: 44, color: '#F3F6FF', lw: 8 });
        // o rival suando
        const sh = caiu ? 0 : Math.sin(t * 1.9) * cpu * 6;
        retrato(ctx, l, cx + sh, 700, 1.5, -1, 'hurt');
        ctx.fillStyle = '#9FE3FF';
        for (let i = 0; i < 3; i++) {
          const fy = ((t * 4 + i * 30) % 90) + 600;
          ctx.beginPath();
          ctx.ellipse(cx - 90 + i * 80, fy, 7, 12, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        if (caiu) {
          T(ctx, 'SERVIDOR CAIU', gx + gw / 2, gy + gh / 2, { size: 84, color: '#E8323C', lw: 12, alpha: cl((t - 52) / 4) });
          T(ctx, 'Aguentou 3 usuários.', gx + gw / 2, gy + gh / 2 + 90, { size: 36, font: FF.FONT_UI, weight: '700', color: '#F3F6FF', lw: 6, alpha: cl((t - 58) / 6) });
        }
      },
    },

    // Cigarrão: a fumaça engole o rival, que vira código legado
    cigarrao: {
      arena(c, s) {
        const { B, w, l } = c;
        if (s === 0) {
          c.pose(w, 'super');
          c.cam(1.32, w.x);
        }
        if (s === 10) c.sfx('inhale');
        if (s === 40) {
          c.sfx('exhale');
          c.cam(1.12, c.meio);
        }
        if (s > 38 && s < INS[0] + 10) {
          const k = cl((s - 38) / 40);
          const x = w.x + (l.x - w.x) * k;
          B.fx.smoke(x + U.rand(-50, 50), c.hy + U.rand(-80, 60), 2.4, Math.sign(l.x - w.x));
          if (s > 60) B.fx.smoke(l.x + U.rand(-130, 130), c.hy + U.rand(-160, 110), 2.6, 0);
          B.smokeT = Math.max(B.smokeT, 60);
        }
        if (s > 70) l.vanish = cl((s - 70) / 36);
        if (s === INS[1]) {
          c.pose(w, 'win');
          c.cam(1.14, w.x);
        }
      },
      insert(ctx, c, t) {
        const { l } = c;
        fundo(ctx, '#3A3226', '#120F0A');
        // janela antiga, cinza
        const x = 260, y = 150, w = W - 520, h = H - 300;
        janela(ctx, x, y, w, h, 'C:\\LEGADO\\NAO_MEXER', { fundo: '#C9C6BC', barra: '#5A5F7A', borda: '#2A2620', corTitulo: '#F3F6FF', fonte: FF.FONT_UI });
        const pastas = ['sistema_2009', 'backup_final_v3', 'ponto.xls', 'senhas.txt?', 'não_apagar', 'deploy_manual'];
        pastas.forEach((p, i) => {
          const px = x + 140 + (i % 3) * 260, py = y + 170 + Math.floor(i / 3) * 240;
          ctx.fillStyle = '#E2B94B';
          ctx.fillRect(px - 60, py - 40, 120, 86);
          ctx.fillRect(px - 60, py - 52, 50, 16);
          T(ctx, p, px, py + 80, { size: 22, font: FF.FONT_UI, weight: '700', color: '#2A2620', lw: 0 });
        });
        // o rival entra na pasta como arquivo velho
        const k = U.easeOut(cl((t - 8) / 22));
        const ax = x + w - 300, ay = y - 200 + k * 490;
        ctx.save();
        ctx.fillStyle = '#F3EFE2';
        ctx.strokeStyle = '#2A2620';
        ctx.lineWidth = 4;
        ctx.fillRect(ax - 120, ay - 150, 240, 300);
        ctx.strokeRect(ax - 120, ay - 150, 240, 300);
        if ('filter' in ctx) ctx.filter = 'sepia(1) grayscale(0.25)';
        retrato(ctx, l, ax, ay - 20, 1.1, -1, 'sleep');
        ctx.restore();
        T(ctx, `${nome(l).toLowerCase()}_v1_FINAL(2).php`, ax, ay + 190, { size: 24, font: MONO, weight: '700', color: '#2A2620', lw: 0 });
        // teia de aranha no canto
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 2;
        const cx0 = x + w, cy0 = y + 56;
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.moveTo(cx0, cy0);
          ctx.lineTo(cx0 - 180 * Math.cos((i * Math.PI) / 10), cy0 + 180 * Math.sin((i * Math.PI) / 10));
          ctx.stroke();
        }
        for (const r of [60, 110, 160]) {
          ctx.beginPath();
          ctx.arc(cx0, cy0, r, Math.PI / 2, Math.PI);
          ctx.stroke();
        }
        ctx.restore();
        // post-it
        ctx.save();
        ctx.translate(x + 180, y + h - 120);
        ctx.rotate(-0.12);
        ctx.fillStyle = '#FFE35A';
        ctx.fillRect(-110, -60, 220, 120);
        T(ctx, 'NÃO MEXER', 0, 0, { size: 34, color: '#E8323C', lw: 0 });
        ctx.restore();
        // fumaça passando
        ctx.save();
        for (let i = 0; i < 6; i++) {
          const fx = ((i * 380 + t * (5 + (i % 3))) % (W + 400)) - 200;
          ctx.globalAlpha = 0.12;
          ctx.fillStyle = '#E6E9F2';
          ctx.beginPath();
          ctx.arc(fx, 220 + ((i * 131) % 700), 90 + (i % 4) * 30, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        if (t > 40) T(ctx, 'Movido para o legado. Ninguém mexe mais.', W / 2, H - 110, { size: 46, color: '#F3F6FF', lw: 9, alpha: cl((t - 40) / 8) });
      },
    },

    // Marcus: vira bola, passa por cima e o rival sai do outro lado como uma folha de papel
    marcus: {
      arena(c, s) {
        const { B, w, l, m } = c;
        if (s === 0) {
          c.pose(w, 'super');
          w.rollPhase = 'roll';
          c.cam(1.32, w.x);
        }
        if (s === 22) {
          w.rolling = true;
          c.sfx('whooshH');
          const dir = Math.sign(l.x - w.x) || w.facing;
          m.x0 = w.x;
          m.tx = U.clamp(l.x + dir * 300, c.lo + 80, c.hi - 80);
          c.cam(1.1, c.meio);
        }
        if (s > 22 && s <= 74) {
          const k = U.easeIn(cl((s - 22) / 52));
          w.x = m.x0 + (m.tx - m.x0) * k;
          if (s % 2 === 0) B.fx.dust(w.x, 0, 2, -w.facing);
          if (!m.hit && Math.abs(w.x - l.x) < 80) {
            m.hit = s;
            c.sfx('punchH');
            B.cam.shake(24);
            B.fx.dust(l.x, 0, 22);
            for (let i = 0; i < 8; i++) B.fx.smoke(l.x + U.rand(-80, 80), U.rand(-160, -20), 2.2, 0);
            l.vanish = 1;
          }
        }
        if (s === 84) {
          w.rolling = false;
          w.rollPhase = 'uncurl';
          w.rollT = 0;
        }
        if (s > 84) w.rollT = (w.rollT || 0) + 1;
        if (s === INS[1]) {
          w.rollPhase = null;
          c.pose(w, 'win');
          w.facing = Math.sign(c.lx - w.x) || w.facing;
          c.cam(1.16, c.meio);
        }
      },
      over(ctx, c, s) {
        const { B, l, m } = c;
        if (!m.hit) return;
        // a folha cai balançando no lugar do rival e fica deitada no chão
        const t = s - m.hit;
        const queda = cl(t / 34);
        const y = -170 + queda * 170;
        const p = B.worldToScreen(c.lx + Math.sin(t * 0.18) * 40 * (1 - queda), y);
        const z = B.cam.zoom;
        folha(ctx, l, p.x, p.y - (queda >= 1 ? 6 : 0), queda >= 1 ? 0 : Math.cos(t * 0.18) * 0.5, 0.55 * z, queda >= 1);
      },
      insert(ctx, c, t) {
        const { l } = c;
        fundo(ctx, '#3B4A9A', '#141A3C');
        // poeirinha flutuando
        const r = semente(23);
        ctx.save();
        ctx.fillStyle = '#C9CEF5';
        for (let i = 0; i < 40; i++) {
          ctx.globalAlpha = 0.25 + r() * 0.4;
          ctx.fillRect(r() * W, (r() * H + t * (0.6 + r())) % H, 4, 4);
        }
        ctx.restore();
        // a folha caindo em câmera lenta
        const k = cl(t / 70);
        const y = -240 + U.easeOut(k) * (H / 2 + 260);
        const x = W / 2 + Math.sin(t * 0.09) * 260 * (1 - k * 0.8);
        folha(ctx, l, x, y, Math.cos(t * 0.09) * 0.38 * (1 - k * 0.7), 1.8, false);
        T(ctx, `${nome(l).toLowerCase()}.pdf`, x, y - 270, { size: 30, font: MONO, weight: '700', color: '#F3F6FF', lw: 6 });
        if (t > 30) T(ctx, `Compactado com sucesso: 80 kg → 2 KB`, W / 2, H - 140, { size: 44, font: MONO, weight: '700', color: '#7CFF8A', lw: 7, alpha: cl((t - 30) / 8) });
      },
    },

    // Tom: a HU de desligamento cai do céu e o rival sai com a caixinha
    tom: {
      arena(c, s) {
        const { B, w, l, m } = c;
        if (s === 0) {
          c.pose(w, 'super');
          c.cam(1.3, w.x);
          m.cardY = -900;
        }
        if (w.state === 'super' && w.superFrame > 30) w.superFrame = 30; // segura a HU no alto
        if (s === 26) c.cam(1.08, c.meio);
        if (s > 30 && s <= 66) m.cardY = -900 + U.easeIn(cl((s - 30) / 36)) * 900;
        if (s === 66) {
          c.sfx('land', 1);
          B.cam.shake(18);
          B.fx.dust(l.x, 0, 24);
          for (let i = 0; i < 6; i++) B.fx.smoke(l.x + U.rand(-180, 180), U.rand(-60, -10), 1.8, 0);
          l.vanish = 1;
          m.caiu = true;
        }
        if (s === 80) c.pose(w, 'win');
        if (s === INS[1]) c.cam(1.14, c.meio);
      },
      over(ctx, c, s) {
        const { B, m } = c;
        if (m.cardY == null || s < 30) return;
        const p = B.worldToScreen(c.lx, -150 + m.cardY);
        const z = B.cam.zoom;
        cartaoHU(ctx, p.x, p.y, m.caiu ? -0.05 : -0.06 + Math.sin(s * 0.3) * 0.05, 0.62 * z);
      },
      insert(ctx, c, t) {
        const { w, l } = c;
        // corredor do RH
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#2B3A72');
        g.addColorStop(0.72, '#1A2350');
        g.addColorStop(0.72, '#3A2F48');
        g.addColorStop(1, '#221B2E');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        // porta de saída
        ctx.fillStyle = '#5A4632';
        ctx.fillRect(W - 360, 300, 230, 480);
        ctx.fillStyle = '#7CFF8A';
        ctx.fillRect(W - 340, 230, 190, 54);
        T(ctx, 'SAÍDA', W - 245, 258, { size: 34, color: '#0B3A14', lw: 0 });
        T(ctx, 'RH · Desligamento HU-0001', W / 2, 200, { size: 46, color: '#FFC531', lw: 9 });
        // o Tom acenando
        retrato(ctx, w, 260, 560, 1.4, 1, 'smug');
        // o rival indo embora com a caixinha
        const k = cl(t / 72);
        const rx = 560 + k * (W - 560 - 470);
        const bob = Math.abs(Math.sin(t * 0.45)) * 12;
        ctx.save();
        ctx.globalAlpha = 1 - cl((t - 66) / 10);
        retrato(ctx, l, rx, 520 - bob, 1.5, 1, 'hurt');
        caixa(ctx, rx, 690 - bob);
        ctx.restore();
        if (t > 24) T(ctx, 'Obrigado pelos commits. Devolve o crachá.', W / 2, H - 120, { size: 44, color: '#F3F6FF', lw: 9, alpha: cl((t - 24) / 8) });
      },
    },

    // Ed: come a bolacha, abre o chamado do rival e encerra
    ed: {
      arena(c, s) {
        const { B, w, l } = c;
        if (s === 0) {
          c.pose(w, 'super');
          w.prop = 'oreo';
          c.cam(1.32, w.x);
        }
        if (s === 10 || s === 22) c.sfx('crunch', 0.7);
        if (s === 32) w.prop = null;
        if (s === 40) {
          c.sfx('glpi');
          c.cam(1.14, c.meio);
        }
        if (s > 40 && s < INS[0]) {
          if (s % 3 === 0) B.fx.code(l.x + U.rand(-90, 90), c.hy + U.rand(-140, 120), 2, '#14D9FF');
          if (s % 12 === 0) l.flash = 3;
          if (s === 56) B.fx.text(l.x, c.hy - 200, 'CHAMADO #4042', '#14D9FF', 44, 60);
        }
        if (s === INS[1]) {
          c.pose(w, 'win');
          c.pose(l, 'lose');
          c.cam(1.14, c.meio);
        }
      },
      insert(ctx, c, t) {
        const { w, l } = c;
        ctx.fillStyle = '#E9EEF5';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#1F3B73';
        ctx.fillRect(0, 0, W, 200);
        T(ctx, 'GLPI · Central de Chamados', 80, 150, { size: 40, font: FF.FONT_UI, weight: '700', align: 'left', color: '#F3F6FF', lw: 0 });
        // ficha do chamado
        const x = 240, y = 240, cw = W - 480, ch = H - 420;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#C3CAD9';
        ctx.lineWidth = 3;
        ctx.fillRect(x, y, cw, ch);
        ctx.strokeRect(x, y, cw, ch);
        T(ctx, 'Chamado #4042', x + 50, y + 70, { size: 50, font: FF.FONT_UI, weight: '700', align: 'left', color: '#1A1033', lw: 0 });
        const campos = [
          ['Título', `${nome(l)} travando a sprint`],
          ['Requerente', nome(w)],
          ['Atribuído a', nome(w)],
          ['Prioridade', 'Muito alta'],
        ];
        campos.forEach(([k, v], i) => {
          T(ctx, k + ':', x + 50, y + 160 + i * 64, { size: 30, font: FF.FONT_UI, weight: '700', align: 'left', color: '#5A6190', lw: 0 });
          T(ctx, v, x + 290, y + 160 + i * 64, { size: 30, font: FF.FONT_UI, weight: '700', align: 'left', color: i === 3 ? '#E8323C' : '#1A1033', lw: 0 });
        });
        // status mudando
        const st = t < 16 ? ['Novo', '#3D7BFF'] : t < 32 ? ['Em atendimento', '#FF8A3C'] : ['Solucionado', '#2FB45A'];
        T(ctx, 'Status:', x + 50, y + 430, { size: 30, font: FF.FONT_UI, weight: '700', align: 'left', color: '#5A6190', lw: 0 });
        ctx.fillStyle = st[1];
        ctx.fillRect(x + 280, y + 404, 320, 54);
        T(ctx, st[0], x + 440, y + 431, { size: 30, font: FF.FONT_UI, weight: '700', color: '#FFFFFF', lw: 0 });
        // anexo com o rosto do rival
        ctx.strokeStyle = '#C3CAD9';
        ctx.strokeRect(x + cw - 380, y + 120, 320, 320);
        retrato(ctx, l, x + cw - 220, y + 280, 1.6, -1, 'shock');
        T(ctx, 'anexo: rival.jpg', x + cw - 220, y + 470, { size: 24, font: FF.FONT_UI, weight: '700', color: '#5A6190', lw: 0 });
        // o Ed com a bolacha
        retrato(ctx, w, 170, H - 250, 1.3, 1, 'smug');
        ctx.fillStyle = '#2A1A12';
        ctx.beginPath();
        ctx.arc(250, H - 200, 34, 0, Math.PI * 2);
        ctx.fill();
        // carimbo de FECHADO
        if (t >= 44) {
          const a = cl((t - 44) / 6);
          const sc = 1 + (1 - a) * 1.4;
          ctx.save();
          ctx.translate(W / 2 + 80, y + 300);
          ctx.rotate(-0.18);
          ctx.scale(sc, sc);
          ctx.globalAlpha = a;
          ctx.strokeStyle = '#2FB45A';
          ctx.lineWidth = 12;
          ctx.strokeRect(-280, -80, 560, 160);
          T(ctx, '✔ FECHADO', 0, 4, { size: 90, color: '#2FB45A', lw: 0 });
          ctx.restore();
          T(ctx, 'Tempo de atendimento: 4 segundos', W / 2, H - 140, { size: 36, font: FF.FONT_UI, weight: '700', color: '#1A1033', lw: 0, alpha: cl((t - 52) / 6) });
        }
      },
    },

    // Lucas: chmod 000 no rival, que fica tentando logar
    lucas: {
      arena(c, s) {
        const { B, w, l } = c;
        if (s === 0) {
          c.pose(w, 'win');
          c.cam(1.32, w.x);
        }
        if (s === 36) c.cam(1.14, c.meio);
        if (s > 36 && s < INS[0]) {
          if (s % 3 === 0) B.fx.code(l.x + U.rand(-90, 90), c.hy + U.rand(-140, 120), 2, '#FF6A6F');
          if (s % 14 === 0) l.flash = 3;
          if (s === 60) {
            B.fx.text(l.x, c.hy - 200, 'chmod 000', '#FF6A6F', 50, 60);
            c.sfx('type');
          }
        }
        if (s === INS[1]) {
          c.pose(l, 'lose');
          c.cam(1.14, c.meio);
        }
      },
      insert(ctx, c, t) {
        const { w, l } = c;
        fundo(ctx, '#1B2A5E', '#070B1C');
        digita(ctx, [{ s: `$ sudo chmod 000 ${nome(l).toLowerCase()}   # by ${nome(w)} (ADM)`, c: '#FF6A6F' }], t * 4, 80, 150, 40, 32);
        // tela de login
        const tent = [14, 30, 46].filter((q) => t >= q).length;
        const ult = [14, 30, 46][tent - 1] || -99;
        const sh = t - ult < 10 ? Math.sin((t - ult) * 2.4) * 22 * (1 - (t - ult) / 10) : 0;
        const x = W / 2 - 300 + sh, y = 210, cw = 600, ch = 640;
        ctx.fillStyle = '#F3F6FF';
        ctx.fillRect(x, y, cw, ch);
        ctx.fillStyle = '#DDE3F3';
        ctx.beginPath();
        ctx.arc(x + cw / 2, y + 150, 100, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.beginPath();
        ctx.arc(x + cw / 2, y + 150, 100, 0, Math.PI * 2);
        ctx.clip();
        retrato(ctx, l, x + cw / 2, y + 170, 1.2, 1, tent ? 'shock' : 'normal');
        ctx.restore();
        T(ctx, nome(l), x + cw / 2, y + 290, { size: 40, font: FF.FONT_UI, weight: '700', color: '#1A1033', lw: 0 });
        ctx.strokeStyle = '#B9C0D9';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 70, y + 340, cw - 140, 64);
        T(ctx, '•'.repeat(Math.min(10, Math.floor(t / 1.5) % 11)), x + 100, y + 374, { size: 36, font: MONO, weight: '700', align: 'left', color: '#1A1033', lw: 0 });
        ctx.fillStyle = '#3D7BFF';
        ctx.fillRect(x + 70, y + 440, cw - 140, 70);
        T(ctx, 'ENTRAR', x + cw / 2, y + 476, { size: 32, color: '#FFFFFF', lw: 0 });
        if (tent) {
          ctx.fillStyle = '#E8323C';
          ctx.fillRect(x, y + ch - 100, cw, 100);
          T(ctx, `ACESSO NEGADO${tent > 1 ? ' ×' + tent : ''}`, x + cw / 2, y + ch - 50, { size: 42, color: '#FFFFFF', lw: 0 });
        }
        // cadeado fechando em cima do cartão
        const fecha = cl((t - 46) / 6);
        const lx = x + cw + 150, ly = y + 260;
        ctx.save();
        ctx.strokeStyle = '#FFC531';
        ctx.lineWidth = 18;
        ctx.beginPath();
        ctx.arc(lx, ly - 30 + (1 - fecha) * -40, 56, Math.PI, 0);
        ctx.stroke();
        ctx.fillStyle = '#FFC531';
        ctx.fillRect(lx - 80, ly - 30, 160, 130);
        ctx.fillStyle = '#1A1033';
        ctx.fillRect(lx - 10, ly + 10, 20, 50);
        ctx.restore();
        if (t > 54) T(ctx, 'Sessão expirada. Para sempre.', W / 2, H - 130, { size: 50, color: '#F3F6FF', lw: 9, alpha: cl((t - 54) / 8) });
      },
    },

    // Rodolfo: saque de tamboréu que manda o rival para longe
    rodolfo: {
      arena(c, s) {
        const { B, w, l, m } = c;
        const dir = Math.sign(c.lx - w.x) || w.facing;
        if (s === 0) {
          c.pose(w, 'super');
          w.prop = 'racket';
          w.tb = { balls: [], swing: 0, served: 0 };
          c.cam(1.3, w.x);
        }
        const tb = w.tb;
        if (tb && tb.swing > 0) tb.swing--;
        if (s === 24 && tb) {
          tb.served = 1;
          m.bola = { x: w.x + dir * 40, y: -w.def.height - 60, vx: 0, vy: -10, trail: [], spin: 0 };
          tb.balls.push(m.bola);
          c.sfx('whoosh');
        }
        const b = m.bola;
        if (b) {
          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 6) b.trail.shift();
          b.x += b.vx;
          b.y += b.vy;
          b.spin += 0.3;
          if (s < 42) b.vy += 0.55;
        }
        if (s === 42 && b && tb) {
          tb.swing = 8;
          c.sfx('pock');
          c.cam(1.1, c.meio);
          b.vx = (l.x - b.x) / 9;
          b.vy = (c.hy - 30 - b.y) / 9;
        }
        if (s === 51 && b) {
          c.sfx('punchH');
          B.cam.shake(22);
          B.fx.ring(l.x, c.hy, '#D8F04A', 220, 10);
          c.pose(l, 'thrown');
          m.vx = dir * 15;
          m.vy = -20;
          b.vx = -dir * 9;
          b.vy = -6;
        }
        if (s > 51 && s < INS[0]) {
          l.x += m.vx;
          l.y = Math.min(0, l.y + m.vy);
          m.vy += 0.5;
          l.thrownRot = (l.thrownRot || 0) + 20;
          l.vanish = cl((s - 76) / 24);
          if (b) b.vy += 0.4;
        }
        if (s === 70 && tb) tb.balls.length = 0;
        if (s === INS[0] + 14 || s === INS[0] + 30 || s === INS[0] + 46) c.sfx('ui', 0.6); // placar virando
        if (s === INS[0]) {
          l.vanish = 1;
          l.x = c.lx;
          l.y = 0;
          l.thrownRot = 0;
        }
        if (s === INS[1]) {
          w.tb = null;
          c.pose(w, 'win');
          c.cam(1.16, w.x);
        }
      },
      insert(ctx, c, t) {
        const { w, l } = c;
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#4FA8F0');
        g.addColorStop(1, '#CFEFFF');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        // sol e nuvens
        ctx.fillStyle = '#FFE35A';
        ctx.beginPath();
        ctx.arc(W - 220, 190, 90, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        for (let i = 0; i < 6; i++) {
          const nx = ((i * 380 - t * (2 + (i % 2))) % (W + 500) + W + 500) % (W + 500) - 250;
          const ny = 160 + ((i * 157) % 380);
          for (const [dx, dy, r] of [[0, 0, 60], [60, -20, 70], [120, 0, 55]]) {
            ctx.beginPath();
            ctx.arc(nx + dx, ny + dy, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // o rival sumindo no horizonte
        const k = cl(t / 70);
        const e = k * (2 - k) * 0.5 + k * 0.5; // quase constante: dá tempo de ver o rival indo
        const rx = 140 + e * (W - 560), ry = H - 260 - e * 640 + Math.sin(k * Math.PI) * -120;
        if (t < 70) {
          ctx.save();
          ctx.translate(rx, ry);
          ctx.rotate(t * 0.4);
          retrato(ctx, l, 0, 0, 1.4 - 1.0 * e, 1, 'shock');
          ctx.restore();
        } else {
          const r = 18 + Math.sin(t * 0.5) * 6;
          brilho(ctx, rx, ry, r * 2, '#FFFFFF', t * 0.05);
        }
        // placar virando
        const pal = t < 14 ? '15 · 0' : t < 30 ? 'PONTO' : t < 46 ? 'SET' : 'DEMISSÃO';
        const ult = t < 14 ? 0 : t < 30 ? 14 : t < 46 ? 30 : 46;
        const vira = cl((t - ult) / 6);
        const bx = W / 2, by = H - 200;
        ctx.fillStyle = '#16213E';
        ctx.fillRect(bx - 460, by - 110, 920, 220);
        ctx.strokeStyle = '#D8F04A';
        ctx.lineWidth = 6;
        ctx.strokeRect(bx - 460, by - 110, 920, 220);
        T(ctx, nome(w).toUpperCase(), bx - 430, by - 60, { size: 30, font: FF.FONT_UI, weight: '700', align: 'left', color: '#D8F04A', lw: 0 });
        T(ctx, nome(l).toUpperCase(), bx + 430, by - 60, { size: 30, font: FF.FONT_UI, weight: '700', align: 'right', color: '#8C93C9', lw: 0 });
        ctx.save();
        ctx.translate(bx, by + 30);
        ctx.scale(1, ult ? Math.max(0.05, vira) : 1);
        T(ctx, pal, 0, 0, { size: 96, color: '#F3F6FF', lw: 10 });
        ctx.restore();
      },
    },
  };

  class Cena {
    constructor(fin) {
      this.fin = fin;
      this.B = fin.B;
      this.w = fin.w;
      this.l = fin.l;
      this.d = fin.sigDef;
      this.r = ROT[this.w.id] || ROT.andinho;
      this.dur = DUR;
      this.carimbo = CARIMBO;
      this.m = {};
      this.acabou = false;
      this.lx = this.l.x;
    }
    get lo() {
      return this.B.arena ? this.B.arena.lo : 70;
    }
    get hi() {
      return this.B.arena ? this.B.arena.hi : FF.STAGE_W - 70;
    }
    get meio() {
      return (this.w.x + this.lx) / 2;
    }
    // altura do peito do rival (no mundo)
    get hy() {
      return -this.l.def.height * 0.55;
    }
    cam(z, x) {
      this.B.cam.zoomTo(z, x);
    }
    sfx(n, v) {
      FF.Audio.sfx(n, v);
    }
    pose(f, estado) {
      f.setState(estado, true);
      if (estado === 'super') f.superFrame = 0;
      if (estado === 'dizzy') f.dizzyT = 1e9;
    }
    start() {
      const B = this.B, w = this.w, l = this.l;
      B.msgs.length = 0;
      w.speech = null;
      l.vanish = 0;
      l.squash = 0;
      l.z = w.z = 0;
      l.y = 0;
      // espaço para a ação: 300 entre os dois, dentro da arena
      const dir = Math.sign(l.x - w.x) || w.facing;
      l.x = U.clamp(w.x + dir * 300, this.lo + 80, this.hi - 80);
      w.x = U.clamp(l.x - dir * 300, this.lo + 80, this.hi - 80);
      w.facing = Math.sign(l.x - w.x) || w.facing;
      l.facing = -w.facing;
      this.lx = l.x;
      FF.Audio.sfx('superStart');
    }
    tick(s) {
      const B = this.B, w = this.w;
      // o resto da luta está parado: os dois lutadores andam por aqui
      for (const f of [this.w, this.l]) {
        f.frameCount++;
        f.stateFrame++;
        if (f.state === 'super') f.superFrame++;
        if (f.flash > 0) f.flash--;
        if (f.blendT > 0) f.blendT--;
      }
      // bola do Marcus cresce e gira (o update do lutador não roda aqui)
      if (w.id === 'marcus') {
        w.ballR = FF.approach(w.ballR || 0, w.rolling ? 104 : 0, 0.35);
        if (w.ballR < 1) w.ballR = 0;
        if (w.ballR > 24 && w.rolling) w.rollAng = (w.rollAng || 0) + 0.45 * w.facing;
      }
      B.darkT = s < INS[1] ? 14 : 0;
      if (s === INS[0] - 8) this.sfx('whooshH');
      if (s === INS[1]) this.sfx('whoosh');
      if (s === CARIMBO) {
        this.sfx('land', 1);
        B.cam.shake(14);
      }
      this.r.arena(this, s);
    }
    // limpa o que a cena deixou nos lutadores
    end() {
      if (this.acabou) return;
      this.acabou = true;
      const w = this.w, l = this.l;
      w.rolling = false;
      w.rollPhase = null;
      w.ballR = 0;
      w.tb = null;
      if (w.state === 'super') w.setState('win', true);
      w.prop = null;
      l.squash = 0;
      l.thrownRot = 0;
      l.y = 0;
      l.z = 0;
      if (l.state === 'thrown') this.pose(l, 'lose');
    }
    draw(ctx, s) {
      const d = this.d;
      if (this.r.over) this.r.over(ctx, this, s);
      // inserto em tela cheia, com cortina diagonal na entrada e na saída
      const pIn = cl((s - (INS[0] - 10)) / 10);
      const pOut = cl((s - INS[1]) / 10);
      if (pIn > 0 && pOut < 1) {
        const esq = -360 + (W + 720) * U.easeIn(pOut);
        const dir = -360 + (W + 720) * U.easeOut(pIn);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(esq + 180, 0);
        ctx.lineTo(dir + 180, 0);
        ctx.lineTo(dir - 180, H);
        ctx.lineTo(esq - 180, H);
        ctx.closePath();
        ctx.clip();
        this.r.insert(ctx, this, Math.max(0, s - INS[0]));
        ctx.restore();
        // fio de cor na borda que corre
        const bx = pIn < 1 ? dir : pOut > 0 ? esq : null;
        if (bx != null) {
          ctx.save();
          ctx.strokeStyle = d.color;
          ctx.lineWidth = 16;
          ctx.beginPath();
          ctx.moveTo(bx + 180, 0);
          ctx.lineTo(bx - 180, H);
          ctx.stroke();
          ctx.restore();
        }
      }
      // tarjas de cinema
      const b = BARRA * U.easeOut(cl(s / 12)) * (1 - cl((s - (this.dur - 12)) / 12));
      if (b > 0) {
        ctx.fillStyle = '#04030E';
        ctx.fillRect(0, 0, W, b);
        ctx.fillRect(0, H - b, W, b);
      }
      // cartão de abertura: retrato do vencedor, nome do golpe e a fala
      if (s > 4 && s < 96) {
        const ent = U.easeOutBack(cl((s - 4) / 14), 1.3);
        const sai = U.easeIn(cl((s - 80) / 14));
        const x = -900 + ent * 900 - sai * 1400;
        const y = H - BARRA - 250;
        ctx.save();
        ctx.translate(x, 0);
        ctx.fillStyle = 'rgba(8,6,26,0.88)';
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(1120, y);
        ctx.lineTo(1040, y + 210);
        ctx.lineTo(0, y + 210);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.moveTo(1120, y);
        ctx.lineTo(1150, y);
        ctx.lineTo(1070, y + 210);
        ctx.lineTo(1040, y + 210);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(0, y, 1120, 8);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, y - 120, 330, 330);
        ctx.clip();
        retrato(ctx, this.w, 170, y + 120, 1.9, 1, 'smug');
        ctx.restore();
        T(ctx, d.name.toUpperCase(), 340, y + 74, { size: 66, align: 'left', color: d.color, lw: 10 });
        T(ctx, `“${d.line}”`, 344, y + 150, { size: 38, font: FF.FONT_UI, weight: '700', align: 'left', color: '#F3F6FF', lw: 6 });
        ctx.restore();
      }
    }
  }

  return { Cena, ROT, DUR, INS, CARIMBO };
})();
