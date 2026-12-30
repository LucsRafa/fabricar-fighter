// ============================================================
// TEMA "FORJA" dos menus: metal escuro, bronze e fogo, no espírito
// dos jogos de luta 3D da era PS2, com identidade própria
// (emblema de engrenagem com o monograma FF, nada de terceiros).
// ============================================================
FF.Theme = (function () {
  const U = FF.U;
  const W = FF.W, H = FF.H;
  const T = FF.text;
  const C = {
    obsidian: '#0B0A0D', iron: '#2A2630', ironHi: '#4A4452', ironLo: '#16131A',
    bronze: '#B07A3A', bronzeHi: '#E9B86A', bronzeLo: '#5E3A16', gold: '#E8B04A',
    ember: '#FF5A1F', flame: '#FFB347', bone: '#E9DFC9', ash: '#9A8F86', p2: '#5FB8FF',
  };

  // ---------------- brasas subindo ----------------
  const embers = [];
  let lastT = -1;
  function spawnEmber(fromBottom) {
    embers.push({
      x: U.rand(0, W), y: fromBottom ? H + U.rand(0, 60) : U.rand(0, H),
      vx: U.rand(-0.4, 0.4), vy: -U.rand(0.6, 2.2), r: U.rand(1.2, 3.6),
      life: U.rand(200, 520), age: 0, ph: U.rand(0, 6.28),
    });
  }
  function drawEmbers(ctx, t, density) {
    const want = Math.round(90 * (density == null ? 1 : density));
    if (embers.length === 0) for (let i = 0; i < want; i++) spawnEmber(false);
    if (t !== lastT) {
      lastT = t;
      while (embers.length < want) spawnEmber(true);
      while (embers.length > want) embers.pop();
      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i];
        e.age++;
        e.x += e.vx + Math.sin((e.age + e.ph * 40) * 0.03) * 0.5;
        e.y += e.vy;
        if (e.age > e.life || e.y < -20) embers.splice(i, 1);
      }
    }
    if (FF.reduced) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const e of embers) {
      const k = Math.sin((e.age / e.life) * Math.PI);
      const fl = 0.6 + 0.4 * Math.sin(e.age * 0.3 + e.ph);
      ctx.globalAlpha = k * fl;
      ctx.fillStyle = e.r > 2.8 ? C.flame : C.ember;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = k * fl * 0.18;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------- fundo: arena 3D na penumbra, girando devagar ----------------
  let bgState = null;
  let bgCache = null, bgKey = '', bgT = -99;
  function backdrop(ctx, t, dim, opt) {
    opt = opt || {};
    let drawn = false;
    const d0 = dim == null ? 0.55 : dim;
    if (d0 >= 0.72) {
      // tela quase opaca: não vale renderizar a arena 3D inteira por baixo
      ctx.fillStyle = '#120D11';
      ctx.fillRect(0, 0, W, H);
      drawn = true;
    } else if (FF.GL && FF.GL.ok && !FF.force2D && !FF.lite && FF.Arena) {
      const id = opt.arena || 'fabrica';
      if (!bgState || bgState.id !== id) bgState = new FF.Arena.State(id);
      // a arena gira devagar: redesenhar a cada 3 quadros numa imagem guardada basta
      const cw = ctx.canvas.width, ch = ctx.canvas.height;
      const key = id + '|' + cw + 'x' + ch + '|' + (opt.angle || 0);
      if (!bgCache && typeof document !== 'undefined') bgCache = document.createElement('canvas');
      const bc = bgCache && bgCache.getContext ? bgCache.getContext('2d') : null;
      if (bc && bc.drawImage) {
        if (key !== bgKey || Math.abs(t - bgT) >= 3) {
          if (bgCache.width !== cw || bgCache.height !== ch) {
            bgCache.width = cw;
            bgCache.height = ch;
          }
          bgState.reset((opt.angle != null ? opt.angle : 0.6) + t * 0.0012);
          const cam = { x: FF.STAGE_W / 2, zoom: opt.zoom || 0.8, sx: 0, sy: opt.sy != null ? opt.sy : 30 };
          try {
            if (FF.GL.drawArena(bc, bgState.items(), bgState.view(cam), bgState.proj(cam, 0, cam.sy), '#07060A', t)) {
              bgKey = key;
              bgT = t;
            }
          } catch (err) {
            // 3D falhou: fica no 2D em vez de deixar a tela pela metade a cada quadro
            console.warn('fundo 3D falhou, trocando para 2D', err);
            FF.force2D = true;
            FF.GL.why = 'arena';
          }
        }
        if (bgKey === key) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(bgCache, 0, 0);
          ctx.restore();
          drawn = true;
        }
      }
    }
    if (!drawn) {
      FF.Stage.drawBack(ctx, FF.STAGE_W / 2 + Math.sin(t * 0.004) * 300, { hype: 0.3 }, t);
      FF.Stage.drawFront(ctx, FF.STAGE_W / 2 + Math.sin(t * 0.004) * 300, null, t);
    }
    grade(ctx, t, dim == null ? 0.55 : dim);
    drawEmbers(ctx, t, opt.embers);
  }
  // gradação: escurece, puxa para o âmbar embaixo (luz de fogo) e fecha nas bordas
  function grade(ctx, t, dim) {
    ctx.save();
    ctx.fillStyle = `rgba(8,5,6,${dim})`;
    ctx.fillRect(0, 0, W, H);
    const fl = 0.85 + 0.15 * Math.sin(t * 0.09) * Math.sin(t * 0.023);
    const g = ctx.createLinearGradient(0, H * 0.35, 0, H);
    g.addColorStop(0, 'rgba(255,90,31,0)');
    g.addColorStop(1, `rgba(255,90,31,${0.22 * fl})`);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    const v = ctx.createRadialGradient(W / 2, H * 0.48, H * 0.3, W / 2, H * 0.5, H * 0.95);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // ---------------- texto metálico entalhado ----------------
  // metal: 'bronze' (padrão), 'steel' ou 'fire'
  let scratch = null;
  function metalText(ctx, str, x, y, size, opt) {
    opt = opt || {};
    if (opt.sweep != null && !FF.reduced && typeof document !== 'undefined') {
      // o brilho que varre precisa ficar só dentro das letras: desenha numa tela auxiliar
      if (!scratch) scratch = document.createElement('canvas');
      const sc = scratch.getContext('2d');
      if (sc && sc.measureText) {
        sc.font = `${opt.weight || 900} ${size}px ${opt.font || FF.FONT_T}`;
        if ('letterSpacing' in sc) sc.letterSpacing = opt.spacing ? opt.spacing + 'px' : '0px';
        const tw = sc.measureText(str).width;
        const mw = Math.ceil(tw + size * 0.6);
        const mh = Math.ceil(size * 1.7);
        if (scratch.width < mw || scratch.height < mh) {
          scratch.width = Math.max(scratch.width, mw);
          scratch.height = Math.max(scratch.height, mh);
        }
        sc.setTransform(1, 0, 0, 1, 0, 0);
        sc.clearRect(0, 0, scratch.width, scratch.height);
        const cx = mw / 2, cy = mh / 2;
        metalText(sc, str, cx, cy, size, Object.assign({}, opt, { sweep: null, align: 'center' }));
        sc.save();
        sc.globalCompositeOperation = 'source-atop';
        const ph = opt.sweep % 1;
        const sx = -200 + ph * (mw + 400);
        const sg = sc.createLinearGradient(sx - 90, 0, sx + 90, 0);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.5, 'rgba(255,255,240,0.7)');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        sc.fillStyle = sg;
        sc.fillRect(sx - 90, 0, 180, mh);
        sc.restore();
        const left = opt.align === 'left' ? x - (mw - tw) / 2 : opt.align === 'right' ? x - tw - (mw - tw) / 2 : x - cx;
        ctx.drawImage(scratch, 0, 0, mw, mh, left, y - cy, mw, mh);
        return;
      }
    }
    const metal = opt.metal || 'bronze';
    const font = `${opt.weight || 900} ${size}px ${opt.font || FF.FONT_T}`;
    ctx.save();
    ctx.font = font;
    ctx.textAlign = opt.align || 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    if (opt.spacing && 'letterSpacing' in ctx) ctx.letterSpacing = opt.spacing + 'px';
    // sombra funda
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillText(str, x + size * 0.04, y + size * 0.07);
    // borda escura
    ctx.strokeStyle = '#0A0708';
    ctx.lineWidth = Math.max(3, size * 0.1);
    ctx.strokeText(str, x, y);
    const g = ctx.createLinearGradient(0, y - size * 0.55, 0, y + size * 0.5);
    if (metal === 'steel') {
      g.addColorStop(0, '#F4F1F6'); g.addColorStop(0.45, '#A8A2B2'); g.addColorStop(0.52, '#5C5666'); g.addColorStop(1, '#C9C3D2');
    } else if (metal === 'fire') {
      g.addColorStop(0, '#FFF2C0'); g.addColorStop(0.4, C.flame); g.addColorStop(0.75, C.ember); g.addColorStop(1, '#8E1E0A');
    } else {
      g.addColorStop(0, '#FFE7B0'); g.addColorStop(0.42, C.bronzeHi); g.addColorStop(0.5, C.bronze); g.addColorStop(0.62, C.bronzeLo); g.addColorStop(1, '#D79A4E');
    }
    ctx.fillStyle = g;
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  // ---------------- emblema: engrenagem forjada com FF ----------------
  function medallion(ctx, x, y, r, t, opt) {
    opt = opt || {};
    ctx.save();
    ctx.translate(x, y);
    // halo de fogo
    const glow = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.7);
    glow.addColorStop(0, `rgba(255,120,40,${0.35 * (opt.glow == null ? 1 : opt.glow)})`);
    glow.addColorStop(1, 'rgba(255,90,31,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.7, 0, Math.PI * 2);
    ctx.fill();
    // dentes da engrenagem (giram devagar)
    const teeth = 12, rot = FF.reduced ? 0 : t * 0.004;
    ctx.save();
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a0 = (i / (teeth * 2)) * Math.PI * 2;
      const a1 = ((i + 1) / (teeth * 2)) * Math.PI * 2;
      const rr = i % 2 === 0 ? r : r * 0.86;
      ctx.lineTo(Math.cos(a0 + 0.04) * rr, Math.sin(a0 + 0.04) * rr);
      ctx.lineTo(Math.cos(a1 - 0.04) * rr, Math.sin(a1 - 0.04) * rr);
    }
    ctx.closePath();
    const gg = ctx.createLinearGradient(-r, -r, r, r);
    gg.addColorStop(0, '#5A5262'); gg.addColorStop(0.5, '#25212B'); gg.addColorStop(1, '#4A4452');
    ctx.fillStyle = gg;
    ctx.fill();
    ctx.lineWidth = r * 0.03;
    ctx.strokeStyle = '#0A0708';
    ctx.stroke();
    ctx.restore();
    // anel de bronze
    const rings = [[0.8, C.bronzeLo], [0.76, null], [0.66, C.bronzeLo]];
    const bg = ctx.createLinearGradient(0, -r, 0, r);
    bg.addColorStop(0, '#FFE1A0'); bg.addColorStop(0.45, C.bronze); bg.addColorStop(0.55, C.bronzeLo); bg.addColorStop(1, C.bronzeHi);
    ctx.beginPath();
    ctx.arc(0, 0, r * rings[0][0], 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * rings[2][0], 0, Math.PI * 2);
    const ig = ctx.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.05, 0, 0, r * 0.7);
    ig.addColorStop(0, '#3A3340'); ig.addColorStop(1, '#100D13');
    ctx.fillStyle = ig;
    ctx.fill();
    ctx.lineWidth = r * 0.025;
    ctx.strokeStyle = '#0A0708';
    ctx.stroke();
    // rebites no anel
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const rx = Math.cos(a) * r * 0.73, ry = Math.sin(a) * r * 0.73;
      ctx.beginPath();
      ctx.arc(rx, ry, r * 0.028, 0, Math.PI * 2);
      ctx.fillStyle = '#2A1A0A';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx - r * 0.007, ry - r * 0.007, r * 0.014, 0, Math.PI * 2);
      ctx.fillStyle = '#FFE1A0';
      ctx.fill();
    }
    // monograma FF em brasa
    const pulse = FF.reduced ? 1 : 0.8 + 0.2 * Math.sin(t * 0.05);
    ctx.save();
    ctx.shadowColor = C.ember;
    ctx.shadowBlur = r * 0.25 * pulse;
    metalText(ctx, 'FF', 0, r * 0.05, r * 0.6, { metal: 'fire', font: FF.FONT_T });
    ctx.restore();
    ctx.restore();
  }

  // ---------------- letreiro ----------------
  function logo(ctx, cx, cy, t, scale) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    const k = FF.reduced ? 1 : U.easeOut(U.clamp(t / 50, 0, 1));
    ctx.globalAlpha = k;
    medallion(ctx, 0, -40, 120, t, { glow: k });
    const ks = FF.reduced ? 1 : U.easeOut(U.clamp((t - 18) / 30, 0, 1));
    ctx.globalAlpha = ks;
    ctx.save();
    ctx.translate(0, 0);
    ctx.scale(0.9 + 0.1 * ks, 0.9 + 0.1 * ks);
    // FIGHTER em metal com brasa por baixo
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fg = ctx.createRadialGradient(0, 160, 20, 0, 160, 520);
    fg.addColorStop(0, 'rgba(255,90,31,0.32)');
    fg.addColorStop(1, 'rgba(255,90,31,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(0, 160, 520, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    metalText(ctx, 'FABRICAR', 0, 108, 64, { metal: 'steel', spacing: 18 });
    metalText(ctx, 'FIGHTER', 0, 190, 128, { metal: 'bronze', spacing: 6, sweep: t / 220 });
    ctx.restore();
    ctx.restore();
  }

  // ---------------- placa de ferro rebitada (botão de menu) ----------------
  function plate(ctx, x, y, w, h, opt) {
    opt = opt || {};
    const focus = opt.focus || 0; // 0..1 (anima o acendimento)
    const bev = Math.min(14, h * 0.25);
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(x + bev, y);
      ctx.lineTo(x + w - bev, y);
      ctx.lineTo(x + w, y + h / 2);
      ctx.lineTo(x + w - bev, y + h);
      ctx.lineTo(x + bev, y + h);
      ctx.lineTo(x, y + h / 2);
      ctx.closePath();
    };
    ctx.save();
    // brilho de brasa atrás da placa focada
    if (focus > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gl = ctx.createRadialGradient(x + w / 2, y + h / 2, 10, x + w / 2, y + h / 2, w * 0.62);
      gl.addColorStop(0, `rgba(255,110,30,${0.45 * focus})`);
      gl.addColorStop(1, 'rgba(255,90,31,0)');
      ctx.fillStyle = gl;
      ctx.fillRect(x - w * 0.2, y - h, w * 1.4, h * 3);
      ctx.restore();
    }
    path();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    if (focus > 0.5) {
      g.addColorStop(0, '#5A2A12'); g.addColorStop(0.5, '#2C1208'); g.addColorStop(1, '#4A1E0C');
    } else {
      g.addColorStop(0, C.ironHi); g.addColorStop(0.5, C.iron); g.addColorStop(1, C.ironLo);
    }
    ctx.fillStyle = g;
    ctx.fill();
    // ranhura interna
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#08060A';
    ctx.stroke();
    ctx.save();
    path();
    ctx.clip();
    ctx.strokeStyle = focus > 0.5 ? `rgba(255,180,80,${0.55 + 0.35 * focus})` : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + bev, y + 2);
    ctx.lineTo(x + w - bev, y + 2);
    ctx.stroke();
    // chama correndo na base da placa focada
    if (focus > 0.01 && !FF.reduced) {
      const tt = (opt.t || 0) * 0.04;
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 18; i++) {
        const fx = x + ((i / 18) * w + (tt * 60) % (w / 18));
        const fh = h * (0.25 + 0.2 * Math.sin(i * 1.7 + tt * 3)) * focus;
        const fgr = ctx.createLinearGradient(0, y + h, 0, y + h - fh);
        fgr.addColorStop(0, 'rgba(255,120,30,0.55)');
        fgr.addColorStop(1, 'rgba(255,200,80,0)');
        ctx.fillStyle = fgr;
        ctx.fillRect(fx, y + h - fh, w / 18 + 1, fh);
      }
    }
    ctx.restore();
    // contorno de bronze
    path();
    ctx.lineWidth = focus > 0.5 ? 3 : 2;
    ctx.strokeStyle = focus > 0.5 ? C.gold : 'rgba(176,122,58,0.55)';
    ctx.stroke();
    // rebites
    for (const rx of [x + bev + 10, x + w - bev - 10]) {
      ctx.beginPath();
      ctx.arc(rx, y + h / 2, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#1A120A';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx - 1.2, y + h / 2 - 1.2, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = focus > 0.5 ? '#FFD58A' : '#8C7A66';
      ctx.fill();
    }
    ctx.restore();
    if (opt.label != null) {
      let size = opt.size || Math.round(h * 0.42);
      // rótulo longo encolhe para caber entre as pontas da placa (nunca estoura a moldura)
      if (ctx.measureText) {
        ctx.save();
        ctx.font = `900 ${size}px ${FF.FONT_T}`;
        const tw = ctx.measureText(String(opt.label).toUpperCase()).width + String(opt.label).length * 2;
        ctx.restore();
        const livre = w - h * 1.3;
        if (tw > livre && livre > 0) size = Math.max(12, Math.floor((size * livre) / tw));
      }
      const col = opt.color && focus < 0.5 ? opt.color : null;
      if (focus > 0.5) metalText(ctx, opt.label, x + w / 2, y + h / 2 + 2, size, { metal: 'fire', font: FF.FONT_T, spacing: 2 });
      else T(ctx, opt.label, x + w / 2, y + h / 2 + 2, { size, font: FF.FONT_T, weight: '700', color: col || C.bone, stroke: '#08060A', lw: 5 });
    }
  }

  // ---------------- moldura de bronze ----------------
  function frame(ctx, x, y, w, h, opt) {
    opt = opt || {};
    const col = opt.color || C.bronze;
    ctx.save();
    ctx.lineWidth = opt.lw || 6;
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, opt.hi || C.bronzeHi);
    g.addColorStop(0.5, col);
    g.addColorStop(1, opt.lo || C.bronzeLo);
    ctx.strokeStyle = g;
    ctx.strokeRect(x, y, w, h);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#08060A';
    ctx.strokeRect(x - (opt.lw || 6) / 2 - 1, y - (opt.lw || 6) / 2 - 1, w + (opt.lw || 6) + 2, h + (opt.lw || 6) + 2);
    // cantoneiras
    const c = opt.corner || 16;
    ctx.fillStyle = g;
    for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx - sx * 5, cy - sy * 5);
      ctx.lineTo(cx + sx * c, cy - sy * 5);
      ctx.lineTo(cx - sx * 5, cy + sy * c);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------- painel escuro (pergaminho de ferro) ----------------
  function panel(ctx, x, y, w, h, opt) {
    opt = opt || {};
    ctx.save();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, `rgba(30,24,30,${opt.alpha == null ? 0.88 : opt.alpha})`);
    g.addColorStop(1, `rgba(12,9,12,${opt.alpha == null ? 0.92 : opt.alpha})`);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
    if (opt.frame !== false) frame(ctx, x, y, w, h, { lw: 3, corner: 12, color: opt.color });
  }

  // ---------------- pedestal de pedra com fogo ----------------
  function pedestal(ctx, x, y, w, t, col) {
    ctx.save();
    const h = w * 0.16;
    // fogo atrás
    if (!FF.reduced) {
      ctx.globalCompositeOperation = 'lighter';
      const fl = 0.8 + 0.2 * Math.sin(t * 0.13) * Math.sin(t * 0.07);
      const fg = ctx.createRadialGradient(x, y - w * 0.4, 10, x, y - w * 0.2, w * 1.05);
      fg.addColorStop(0, `rgba(${col === 'p2' ? '70,150,255' : '255,110,30'},${0.42 * fl})`);
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(x - w * 1.1, y - w * 1.6, w * 2.2, w * 1.9);
      ctx.globalCompositeOperation = 'source-over';
    }
    // corpo do pedestal
    const sg = ctx.createLinearGradient(0, y, 0, y + h * 2.2);
    sg.addColorStop(0, '#4A4248'); sg.addColorStop(1, '#141015');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + w / 2 + 24, y + h * 2.2);
    ctx.lineTo(x - w / 2 - 24, y + h * 2.2);
    ctx.closePath();
    ctx.fill();
    // tampo elíptico
    ctx.beginPath();
    ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
    const tg = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
    tg.addColorStop(0, '#6A6068'); tg.addColorStop(1, '#2A2228');
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = col === 'p2' ? 'rgba(95,184,255,0.9)' : 'rgba(255,150,60,0.9)';
    ctx.stroke();
    ctx.restore();
  }

  return { C, backdrop, grade, drawEmbers, metalText, medallion, logo, plate, frame, panel, pedestal };
})();
