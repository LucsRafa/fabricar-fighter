// ============================================================
// CORPO ESCULPIDO — uma malha contínua por personagem (só o desenho)
//
// Em vez de cápsulas e esferas soltas, o corpo é um campo de distância
// (SDF) com união suave: tronco com peito, cintura, glúteos e trapézio,
// coxas e panturrilhas com volume, punho fechado e tênis. A superfície
// sai por "surface nets" numa grade, uma vez por personagem e cores.
//
// O resultado tem o formato das skins (`FF.Skins`): vértices presos aos
// 14 ossos do esqueleto do jogo, agora com DOIS ossos por vértice (cotovelo,
// joelho, ombro e quadril dobram sem quebrar). A pose continua vindo do
// jogo (`FF.Anim.solve`) a cada quadro: nada da lógica muda, e cabeça,
// rosto, acessórios e objetos na mão seguem nas primitivas por cima.
//
// Osso por vértice (um float, compatível com as skins .glb de 1 osso):
//   aBone = b1 + 16·b2 + 256·round(w·255), w = peso do b2.
// ============================================================
FF.Escultura = (function () {
  const BI = () => FF.Skins.BI;
  const BONES_NOMES = () => FF.Skins.BONES;
  const cache = new Map();
  const D = Math.PI / 180;

  // ---------- cores ----------
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  function rgb(h) {
    const n = parseInt(String(h || '#888888').slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  // ---------- primitivas de distância ----------
  // cone arredondado entre a (raio ra) e b (raio rb) — Inigo Quilez
  function roundCone(px, py, pz, a, b, ra, rb) {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
    const l2 = bx * bx + by * by + bz * bz;
    const rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
    const qx = px - a[0], qy = py - a[1], qz = pz - a[2];
    const y = qx * bx + qy * by + qz * bz;
    const z = y - l2;
    const xx = qx * l2 - bx * y, xy = qy * l2 - by * y, xz = qz * l2 - bz * y;
    const x2 = xx * xx + xy * xy + xz * xz, y2 = y * y * l2, z2 = z * z * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - ra;
  }
  // elipsoide (aproximação de IQ, boa perto da superfície)
  function ellipsoid(px, py, pz, c, r) {
    const x = (px - c[0]) / r[0], y = (py - c[1]) / r[1], z = (pz - c[2]) / r[2];
    const k0 = Math.sqrt(x * x + y * y + z * z);
    const x1 = x / r[0], y1 = y / r[1], z1 = z / r[2];
    const k1 = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1) || 1e-6;
    return (k0 * (k0 - 1)) / k1;
  }
  // caixa arredondada orientada por um eixo (pé)
  function roundBox(px, py, pz, c, ax, h, r) {
    // ax: direção da frente (no plano x-y); base ortonormal f, u (cima), s (lado = z)
    const fx = ax[0], fy = ax[1];
    const ux = -fy, uy = fx;
    const qx = px - c[0], qy = py - c[1], qz = pz - c[2];
    const lf = Math.abs(qx * fx + qy * fy) - h[0], lu = Math.abs(qx * ux + qy * uy) - h[1], ls = Math.abs(qz) - h[2];
    const ox = Math.max(lf, 0), oy = Math.max(lu, 0), oz = Math.max(ls, 0);
    return Math.hypot(ox, oy, oz) + Math.min(Math.max(lf, lu, ls), 0) - r;
  }
  function smin(a, b, k) {
    if (k <= 0) return Math.min(a, b);
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  }

  // ---------- pose de repouso ----------
  // braços caindo um pouco para a frente e para fora (A), pernas retas: nada se encosta
  const REPOUSO = { lean: 0, head: 0, fa1: 10, fa2: 12, ba1: 6, ba2: 12, fl1: 4, fl2: -2, bl1: -4, bl2: -2, rot: 0 };

  function chaveCores(c) {
    return [c.main, c.shade, c.pants, c.pantsShade, c.skin, c.skinShade, c.shoe, c.shoeAccent, c.accent, c.outfit || ''].join('|');
  }

  /**
   * Corpo esculpido de um lutador humano, no formato das skins. `c`: cores já resolvidas (alt, traje).
   * A forma (cara: ~0,1 s) é feita uma vez por personagem, fora do quadro em que foi pedida: até ficar
   * pronta, devolve null e o boneco usa as primitivas. As cores saem da forma na hora, para cada roupa.
   * Devolve null também para quem não tem corpo humano (cigarro).
   */
  const formas = new Map(); // id -> forma | null (falhou) | 'fila'
  const fila = [];
  function agenda(id) {
    if (typeof setTimeout !== 'function' || typeof document === 'undefined' || typeof performance === 'undefined') return;
    formas.set(id, 'fila');
    fila.push(id);
    if (fila.length === 1) setTimeout(proximo, 0);
  }
  // a forma sai aos poucos (fatias de poucos milissegundos entre um quadro e outro): nada trava
  // Na luta, uma fatia curta por quadro (o resto do quadro é do jogo); fora dela, fatias de 5 ms seguidas.
  let atual = null;
  const emLuta = () => {
    const sc = FF.Scenes && FF.Scenes.current && FF.Scenes.current();
    return !!(sc && sc.battle);
  };
  function segue() {
    if (emLuta() && typeof requestAnimationFrame === 'function') requestAnimationFrame(proximo);
    else setTimeout(proximo, 0);
  }
  function proximo() {
    const t0 = performance.now();
    const fatia = emLuta() ? 4 : 5;
    while (fila.length && performance.now() - t0 < fatia) {
      const id = fila[0];
      try {
        if (!atual) atual = esculpir(id, FF.Chars[id]);
        const r = atual.next();
        if (!r.done) continue;
        formas.set(id, r.value);
      } catch (err) {
        console.warn('corpo esculpido falhou, usando as primitivas', err);
        formas.set(id, null);
      }
      atual = null;
      fila.shift();
    }
    if (fila.length) segue();
  }
  /** quem está na tela passa à frente da fila (logo depois da forma que já está sendo feita) */
  function adianta(id) {
    const i = fila.indexOf(id);
    const alvo = atual ? 1 : 0;
    if (i > alvo) {
      fila.splice(i, 1);
      fila.splice(alvo, 0, id);
    }
  }
  function get(id, c) {
    const def = FF.Chars[id];
    if (!def || !def.dims || def.build === 'cigarro' || !FF.Skins) return null;
    const forma = formas.get(id);
    if (forma === undefined) {
      agenda(id);
      return null;
    }
    if (forma === 'fila') adianta(id);
    if (!forma || forma === 'fila') return null;
    const key = id + '|' + chaveCores(c);
    let sk = cache.get(key);
    if (!sk) {
      // poucas roupas por vez: as mais antigas saem (a placa solta a malha na troca de luta)
      if (cache.size >= 48) cache.delete(cache.keys().next().value);
      cache.set(key, (sk = colorir(forma, def, c)));
    }
    return sk;
  }
  /** já pede a forma (tela de seleção, versus): a luta começa com o corpo pronto */
  function preparar(ids) {
    for (const id of ids) if (id && formas.get(id) === undefined && FF.Chars[id] && FF.Chars[id].dims && FF.Chars[id].build !== 'cigarro') agenda(id);
  }

  // cores por região (a forma guarda só o índice da região de cada vértice)
  const REGIOES = ['camisa', 'barra', 'regata', 'cinto', 'pele', 'manga', 'antebraco', 'punho', 'munhequeira', 'mao', 'calca', 'barraCalca', 'tenis', 'sola'];
  const RI = {};
  REGIOES.forEach((n, i) => (RI[n] = i));
  function colorir(forma, def, c) {
    const isM = def.build === 'muscle';
    const longas = def.sleeves === 'long';
    const hex = {
      camisa: c.main, barra: c.shade, regata: c.main, cinto: '#6B4226', pele: c.skin,
      manga: isM ? c.skin : c.main, antebraco: isM || !longas ? c.skin : c.main, punho: c.shade, munhequeira: c.accent, mao: c.skin,
      calca: c.pants, barraCalca: c.pantsShade, tenis: c.shoe, sola: c.shoeAccent || '#F3F6FF',
    };
    const tab = REGIOES.map((n) => rgb(hex[n] || c.main));
    const nv = forma.nv, col = new Float32Array(nv * 3), colS = new Float32Array(nv * 3);
    for (let v = 0; v < nv; v++) {
      const s3 = tab[forma.regiao[v]];
      colS[v * 3] = s3[0];
      colS[v * 3 + 1] = s3[1];
      colS[v * 3 + 2] = s3[2];
      col[v * 3] = lin(s3[0]);
      col[v * 3 + 1] = lin(s3[1]);
      col[v * 3 + 2] = lin(s3[2]);
    }
    // pele (dispersão subsuperficial no Three.js): regiões que saem na cor da pele
    const pele = new Float32Array(nv), ePele = REGIOES.map((n) => (hex[n] === c.skin ? 1 : 0));
    for (let v = 0; v < nv; v++) pele[v] = ePele[forma.regiao[v]];
    // mesma forma (posições, normais, ossos, índices), cores próprias: cada roupa é uma malha na placa
    return Object.assign({}, forma, { col, colSRGB: colS, pele, gl: undefined });
  }

  function* esculpir(id, def) {
    const dm = def.dims;
    const isM = def.build === 'muscle';
    const chubby = def.build === 'chubby';
    const [uw, fw, tw, sw] = dm.limbW;
    const zA = dm.chest * 0.32, zL = dm.hipW * 0.42;
    const J = FF.Anim.solve(dm, REPOUSO);
    const ground = J.low;
    const P = (q, z) => [q.x, ground - q.y, z || 0];
    const tDepth = isM ? 0.72 : chubby ? 0.85 : 0.62;
    const chestR = dm.chest / 2, waistR = dm.waist / 2;
    const neckR = { andinho: 9, marcelao: 19, jailson: 8, marcus: 12, tom: 10, rodolfo: 14, ed: 12, lucas: 11 }[id] || 10;
    const longas = def.sleeves === 'long';

    // juntas do repouso (nomes das skins). No repouso os membros ficam afastados (braço fora do tronco,
    // coxas separadas): o que se cruza no campo some da malha e viraria buraco quando o membro se mexe.
    // Na luta a profundidade volta à das primitivas (`zJogo`, lido pelo buildSkinned).
    const ruR = (uw / 2) * 1.06 * (isM ? 1.12 : 1), rtR = (tw / 2) * 1.08;
    const zEl = chestR * tDepth + ruR + 22, zWr = zEl + 34; // braços bem abertos: a mão longe da coxa
    const zLeg = Math.max(zL, rtR + 5);
    const R = {};
    R.pelvis = P(J.hip, 0);
    R.neck = P(J.neck, 0);
    R.head = P(J.head, 0);
    for (const [k, s] of [['F', 1], ['B', -1]]) {
      const sj = k === 'F' ? J.sf : J.sb, ej = k === 'F' ? J.fe : J.be, hj = k === 'F' ? J.fh : J.bh;
      const hp = k === 'F' ? J.hf : J.hb, kn = k === 'F' ? J.fk : J.bk, ft = k === 'F' ? J.ff : J.bf;
      R['sh' + k] = P(sj, s * zA);
      R['el' + k] = P(ej, s * zEl);
      R['wr' + k] = P(hj, s * zWr);
      R['hp' + k] = P(hp, s * zLeg);
      R['kn' + k] = P(kn, s * zLeg);
      R['an' + k] = P(ft, s * zLeg);
    }
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const hip = R.pelvis, neck = R.neck;
    const up = [neck[0] - hip[0], neck[1] - hip[1], 0];
    const at = (t, fwd, z) => [hip[0] + up[0] * t + (fwd || 0), hip[1] + up[1] * t, z || 0];

    // ---------- peças: { d(x,y,z), g: grupo/osso, cor, k: suavidade com o resto } ----------
    // grupos: 'tronco' | 'pescoco' | 'braco<F|B>' | 'mao<F|B>' | 'perna<F|B>' | 'pe<F|B>'
    const pecas = [];
    const add = (g, cor, d, k) => pecas.push({ g, cor, d, k: k == null ? 10 : k });
    const sz = 1 / tDepth; // o tronco é achatado na profundidade
    const tronco = (f) => (x, y, z) => f(x, y, z * sz) / sz;
    const camisa = isM ? 'pele' : 'camisa';

    // quadril e bermuda/calça
    add('tronco', 'calca', (x, y, z) => ellipsoid(x, y, z, at(0.02, -tw * 0.08), [dm.hipW * 0.42 + tw * 0.22, tw * 0.58, dm.hipW * 0.5 + tw * 0.35]), 12);
    // glúteos
    for (const s of [1, -1]) add('tronco', 'calca', (x, y, z) => ellipsoid(x, y, z, at(-0.02, -tw * 0.32, s * zL * 0.9), [tw * 0.5, tw * 0.55, tw * 0.55]), 10);
    // cintura → peito (tronco afunilado e achatado)
    add('tronco', camisa, tronco((x, y, z) => roundCone(x, y, z, at(0.12), at(0.72), waistR * (chubby ? 1.02 : 0.9), chestR * 0.96)), 16);
    // caixa torácica / peito
    add('tronco', camisa, tronco((x, y, z) => ellipsoid(x, y, z, at(0.66, chestR * 0.06), [chestR * 0.86, dm.torso * 0.3, chestR])), 18);
    // barriga (redonda no gordinho)
    add('tronco', camisa, tronco((x, y, z) => ellipsoid(x, y, z, at(0.3, waistR * (chubby ? 0.28 : 0.08)), [waistR * (chubby ? 1.06 : 0.86), dm.torso * 0.24, waistR * (chubby ? 1.05 : 0.92)])), 16);
    // trapézio: rampa do pescoço até os ombros
    for (const s of [1, -1]) {
      const sh = s > 0 ? R.shF : R.shB;
      add('tronco', camisa, (x, y, z) => roundCone(x, y, z, [neck[0] - 2, neck[1] - 4, s * neckR * 0.6], [sh[0] - 2, sh[1] + 2, sh[2] * 0.85], neckR * 0.85, uw * 0.48), 14);
    }
    if (isM) {
      // peitoral e abdômen marcados
      for (const s of [1, -1]) add('tronco', 'pele', (x, y, z) => ellipsoid(x, y, z, at(0.76, chestR * 0.42, s * chestR * tDepth * 0.42), [chestR * 0.5, chestR * 0.34, chestR * tDepth * 0.5]), 8);
      pecas[pecas.length - 1].fixo = pecas[pecas.length - 2].fixo = true; // peitoral: sempre pele (aparece acima da regata)
    }
    // pescoço (entra na cabeça, que é desenhada por cima)
    add('pescoco', 'pele', (x, y, z) => roundCone(x, y, z, [neck[0] - 2, neck[1] - 10, 0], [R.head[0] * 0.6 + neck[0] * 0.4, neck[1] + dm.neck + dm.head * 0.55, 0], neckR * 1.15, neckR * 0.95), 8);

    for (const [k, s] of [['F', 1], ['B', -1]]) {
      const S = R['sh' + k], E = R['el' + k], W = R['wr' + k];
      const H = R['hp' + k], K = R['kn' + k], A = R['an' + k];
      const ru = (uw / 2) * 1.06, rf = (fw / 2) * 1.04;
      // ombro (deltoide) e braço
      add('braco' + k, 'manga', (x, y, z) => ellipsoid(x, y, z, [S[0], S[1] - 2, S[2]], [ru * 1.15, ru * 1.2, ru * 1.1]), 12);
      add('braco' + k, 'manga', (x, y, z) => roundCone(x, y, z, S, E, ru * (isM ? 1.12 : 1), rf * 1.02), 8);
      // bíceps
      add('braco' + k, 'manga', (x, y, z) => ellipsoid(x, y, z, lerp(S, E, 0.48).map((v, i) => v + (i === 0 ? ru * 0.25 : 0)), [ru * 0.78, (dm.upper / 2) * 0.62, ru * 0.82]), 8);
      // antebraço: mais grosso perto do cotovelo
      add('braco' + k, 'antebraco', (x, y, z) => roundCone(x, y, z, E, W, rf * 1.06, rf * 0.72), 7);
      add('braco' + k, 'antebraco', (x, y, z) => ellipsoid(x, y, z, lerp(E, W, 0.3), [rf * 0.95, (dm.fore / 2) * 0.55, rf * 0.95]), 6);
      // punho fechado (palma + nós dos dedos + polegar), na direção do antebraço
      const dx = W[0] - E[0], dy = W[1] - E[1], dz = W[2] - E[2], L = Math.hypot(dx, dy, dz) || 1;
      const u = [dx / L, dy / L, dz / L];
      const F0 = [W[0] + u[0] * rf * 0.9, W[1] + u[1] * rf * 0.9, W[2] + u[2] * rf * 0.9];
      add('mao' + k, 'mao', (x, y, z) => ellipsoid(x, y, z, F0, [rf * 1.0, rf * 1.0, rf * 0.92]), 5);
      const N0 = [F0[0] + u[0] * rf * 0.62 + rf * 0.2, F0[1] + u[1] * rf * 0.62, F0[2]];
      add('mao' + k, 'mao', (x, y, z) => roundBox(x, y, z, N0, [u[0], u[1]], [rf * 0.42, rf * 0.5, rf * 0.8], rf * 0.32), 4);
      add('mao' + k, 'mao', (x, y, z) => roundCone(x, y, z, [F0[0] + rf * 0.55, F0[1], F0[2] + s * rf * 0.5], [N0[0] + rf * 0.55, N0[1] + rf * 0.1, N0[2] + s * rf * 0.35], rf * 0.3, rf * 0.26), 4);

      // coxa (frente cheia), joelho, panturrilha
      const rt = (tw / 2) * 1.08, rs = (sw / 2) * 0.96;
      add('perna' + k, 'calca', (x, y, z) => roundCone(x, y, z, H, K, rt, rs * 0.92), 10);
      add('perna' + k, 'calca', (x, y, z) => ellipsoid(x, y, z, lerp(H, K, 0.4).map((v, i) => v + (i === 0 ? rt * 0.18 : 0)), [rt * 0.92, (dm.thigh / 2) * 0.7, rt * 0.95]), 8);
      add('perna' + k, 'calca', (x, y, z) => roundCone(x, y, z, K, A, rs * 0.92, rs * 0.7), 8);
      add('perna' + k, 'calca', (x, y, z) => ellipsoid(x, y, z, lerp(K, A, 0.3).map((v, i) => v - (i === 0 ? rs * 0.22 : 0)), [rs * 0.86, (dm.shin / 2) * 0.5, rs * 0.86]), 7);
      // tênis: do calcanhar ao bico, arredondado em cima e com a sola reta embaixo
      const len = isM ? 50 : 42;
      const solo = A[1] - sw * 0.42;
      const calc = [A[0] - sw * 0.05, solo + sw * 0.5, A[2]], bico = [A[0] + len * 0.78, solo + sw * 0.36, A[2]];
      add('pe' + k, 'tenis', (x, y, z) => Math.max(roundCone(x, y, z, calc, bico, sw * 0.52, sw * 0.38), solo + sw * 0.04 - y), 6);
      add('pe' + k, 'tenis', (x, y, z) => ellipsoid(x, y, z, [A[0] + sw * 0.1, A[1] - sw * 0.05, A[2]], [sw * 0.42, sw * 0.42, sw * 0.4]), 6);
      add('pe' + k, 'sola', (x, y, z) => roundBox(x, y, z, [(calc[0] + bico[0]) / 2, solo + sw * 0.1, A[2]], [1, 0], [(bico[0] - calc[0]) / 2 + sw * 0.22, sw * 0.1, sw * 0.44], 3), 6);
    }

    // ---------- grade ----------
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const k in R) for (let i = 0; i < 3; i++) {
      mn[i] = Math.min(mn[i], R[k][i]);
      mx[i] = Math.max(mx[i], R[k][i]);
    }
    const pad = Math.max(chestR, 34) + 14;
    mn = mn.map((v) => v - pad);
    mx = mx.map((v) => v + pad);
    mn[1] = -sw;
    mx[0] += 40; // bico do tênis
    const h = Math.max(2.6, (mx[1] - mn[1]) / 150);
    const Q = 4; // a grade grossa tem passo Q·h
    const cx = Math.ceil((mx[0] - mn[0]) / (h * Q)), cy = Math.ceil((mx[1] - mn[1]) / (h * Q)), cz = Math.ceil((mx[2] - mn[2]) / (h * Q));
    const nx = cx * Q + 1, ny = cy * Q + 1, nz = cz * Q + 1;
    const I = (i, j, k) => i + nx * (j + ny * k);

    // caixa de cada peça (pelos nós da grade grossa onde ela chega): peça longe do ponto não entra na conta
    const H = h * Q;
    for (const p of pecas) p.bx = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let k = 0; k <= cz; k++, yield)
      for (let j = 0; j <= cy; j++)
        for (let i = 0; i <= cx; i++) {
          const x = mn[0] + i * H, y = mn[1] + j * H, z = mn[2] + k * H;
          for (const p of pecas)
            if (p.d(x, y, z) < H) {
              const b = p.bx;
              if (x < b[0]) b[0] = x;
              if (y < b[1]) b[1] = y;
              if (z < b[2]) b[2] = z;
              if (x > b[3]) b[3] = x;
              if (y > b[4]) b[4] = y;
              if (z > b[5]) b[5] = z;
            }
        }
    for (const p of pecas) {
      const b = p.bx;
      if (b[0] > b[3]) b.fill(0);
      for (let i = 0; i < 3; i++) {
        b[i] -= H;
        b[i + 3] += H;
      }
    }
    // ---------- campo total ----------
    // grupos se juntam com a suavidade da peça; braços quase não se fundem ao tronco (só no ombro)
    function campo(x, y, z) {
      let d = 1e9;
      for (let i = 0; i < pecas.length; i++) {
        const p = pecas[i], b = p.bx;
        const ox = Math.max(b[0] - x, 0, x - b[3]), oy = Math.max(b[1] - y, 0, y - b[4]), oz = Math.max(b[2] - z, 0, z - b[5]);
        if (Math.sqrt(ox * ox + oy * oy + oz * oz) > d + p.k + 2) continue; // longe: não muda a união
        d = smin(d, p.d(x, y, z), p.k);
      }
      return d;
    }

    // ---------- surface nets em faixa estreita ----------
    // grade grossa primeiro; a fina só é calculada nas células grossas perto da superfície
    const ncx = cx + 1, ncy = cy + 1;
    const Fc = new Float32Array(ncx * ncy * (cz + 1));
    const IC = (i, j, k) => i + ncx * (j + ncy * k);
    for (let k = 0; k <= cz; k++, yield) for (let j = 0; j <= cy; j++) for (let i = 0; i <= cx; i++) Fc[IC(i, j, k)] = campo(mn[0] + i * H, mn[1] + j * H, mn[2] + k * H);
    const F = new Float32Array(nx * ny * nz).fill(NaN), exato = new Uint8Array(nx * ny * nz);
    const perto = H * 1.9;
    for (let k = 0; k < cz; k++)
      for (let j = 0; j < cy; j++, yield)
        for (let i = 0; i < cx; i++) {
          let m = 1e9, soma = 0;
          for (let c8 = 0; c8 < 8; c8++) {
            const v = Fc[IC(i + (c8 & 1), j + ((c8 >> 1) & 1), k + ((c8 >> 2) & 1))];
            m = Math.min(m, Math.abs(v));
            soma += v;
          }
          const longe = m > perto;
          for (let c = 0; c <= Q; c++)
            for (let b = 0; b <= Q; b++)
              for (let a = 0; a <= Q; a++) {
                const ii = i * Q + a, jj = j * Q + b, kk = k * Q + c, o = I(ii, jj, kk);
                if (exato[o]) continue;
                if (!longe) {
                  F[o] = campo(mn[0] + ii * h, mn[1] + jj * h, mn[2] + kk * h);
                  exato[o] = 1;
                } else if (Number.isNaN(F[o])) F[o] = soma / 8; // longe da superfície: só o sinal importa
              }
        }

    const vid = new Int32Array(nx * ny * nz).fill(-1);
    const pos = [];
    const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const cv = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++, yield)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          let neg = 0;
          for (let c8 = 0; c8 < 8; c8++) {
            cv[c8] = F[I(i + (c8 & 1), j + ((c8 >> 1) & 1), k + ((c8 >> 2) & 1))];
            if (cv[c8] < 0) neg++;
          }
          if (neg === 0 || neg === 8) continue;
          let sx = 0, sy = 0, sz2 = 0, n = 0;
          for (const [a, b] of EDGES) {
            const va = cv[a], vb = cv[b];
            if (va < 0 === vb < 0) continue;
            const t = va / (va - vb);
            sx += (a & 1) + (((b & 1) - (a & 1)) * t);
            sy += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t);
            sz2 += ((a >> 2) & 1) + ((((b >> 2) & 1) - ((a >> 2) & 1)) * t);
            n++;
          }
          vid[I(i, j, k)] = pos.length / 3;
          pos.push(mn[0] + (i + sx / n) * h, mn[1] + (j + sy / n) * h, mn[2] + (k + sz2 / n) * h);
        }
    const idx = [];
    const quad = (a, b, c2, d, flip) => {
      if (a < 0 || b < 0 || c2 < 0 || d < 0) return;
      if (flip) idx.push(a, c2, b, a, d, c2);
      else idx.push(a, b, c2, a, c2, d);
    };
    for (let k = 1; k < nz - 1; k++, yield)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const v0 = F[I(i, j, k)] < 0;
          if (v0 !== F[I(i + 1, j, k)] < 0) quad(vid[I(i, j - 1, k - 1)], vid[I(i, j, k - 1)], vid[I(i, j, k)], vid[I(i, j - 1, k)], v0);
          if (v0 !== F[I(i, j + 1, k)] < 0) quad(vid[I(i - 1, j, k - 1)], vid[I(i - 1, j, k)], vid[I(i, j, k)], vid[I(i, j, k - 1)], v0);
          if (v0 !== F[I(i, j, k + 1)] < 0) quad(vid[I(i - 1, j - 1, k)], vid[I(i, j - 1, k)], vid[I(i, j, k)], vid[I(i - 1, j, k)], v0);
        }

    // ---------- normais, cores e ossos por vértice ----------
    const nv = pos.length / 3;
    const P32 = new Float32Array(pos), nor = new Float32Array(nv * 3), regiao = new Uint8Array(nv), bone = new Float32Array(nv);
    const NB = 14, PW = new Float32Array(nv * NB), cadeia = new Uint8Array(nv); // pesos por osso e cadeia (tronco, braço, perna)
    const B = BI();
    const segT = (p, a, b) => {
      const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
      return ((p[0] - a[0]) * bx + (p[1] - a[1]) * by + (p[2] - a[2]) * bz) / (bx * bx + by * by + bz * bz || 1);
    };
    const ss = (e0, e1, x) => {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const e = 0.8;
    for (let v = 0; v < nv; v++) {
      if ((v & 127) === 127) yield;
      const x = P32[v * 3], y = P32[v * 3 + 1], z = P32[v * 3 + 2];
      const gx = campo(x + e, y, z) - campo(x - e, y, z), gy = campo(x, y + e, z) - campo(x, y - e, z), gz = campo(x, y, z + e) - campo(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1;
      nor[v * 3] = gx / gl;
      nor[v * 3 + 1] = gy / gl;
      nor[v * 3 + 2] = gz / gl;
      // peça mais próxima: cor e grupo
      let best = 1e9, pb = pecas[0];
      for (const p of pecas) {
        const b = p.bx;
        if (x < b[0] - best || x > b[3] + best || y < b[1] - best || y > b[4] + best || z < b[2] - best || z > b[5] + best) continue;
        const d = Math.abs(p.d(x, y, z));
        if (d < best) {
          best = d;
          pb = p;
        }
      }
      const p3 = [x, y, z];
      let nome = pb.cor;
      let b1 = 'torso', b2 = 'torso', w = 0;
      const g = pb.g, k = g.slice(-1);
      const ePe = g === 'peF' || g === 'peB'; // 'perna' também começa com 'pe'
      if (g === 'tronco') {
        // a roupa vai pela altura ao longo do tronco, como nas primitivas: calça abaixo do quadril,
        // barra da camisa logo acima (cinto e regata no Marcelão, com o peitoral de fora)
        const t = segT(p3, hip, neck);
        if (t < -0.02) nome = 'calca';
        else if (!isM) nome = t < 0.09 ? 'barra' : 'camisa';
        else nome = t < 0.16 ? 'cinto' : t < 0.82 && !pb.fixo ? 'regata' : 'pele';
      } else if (g === 'pescoco') {
        b2 = 'head';
        w = ss(neck[1] + 2, neck[1] + dm.neck + 6, y);
      } else if (g.startsWith('braco') || g.startsWith('mao')) {
        const S = R['sh' + k], E = R['el' + k], W = R['wr' + k];
        const t1 = segT(p3, S, E), t2 = segT(p3, E, W);
        const T = g.startsWith('mao') ? 2 + Math.max(0, t2 - 1) : t1 < 1 ? t1 : 1 + Math.max(0, Math.min(1.4, t2));
        if (T < 0.25) {
          b1 = 'torso';
          b2 = 'up' + k;
          w = ss(-0.15, 0.25, T);
        } else if (T < 1.5) {
          b1 = 'up' + k;
          b2 = 'lo' + k;
          w = ss(0.82, 1.18, T);
        } else {
          b1 = 'lo' + k;
          b2 = 'hd' + k;
          w = ss(1.9, 2.08, T);
        }
        // manga curta até ~3/4 do braço; punho da manga comprida
        if (nome === 'manga' && !isM && !longas && t1 > 0.72) nome = 'antebraco';
        if (nome === 'antebraco' && longas && !isM && t2 > 0.86) nome = 'punho';
        if (isM && nome === 'antebraco' && t2 > 0.7) nome = 'munhequeira';
      } else {
        const H = R['hp' + k], K = R['kn' + k], A = R['an' + k];
        const t1 = segT(p3, H, K), t2 = segT(p3, K, A);
        const T = ePe ? 2.2 : t1 < 1 ? t1 : 1 + Math.max(0, t2);
        if (T < 0.2) {
          b1 = 'torso';
          b2 = 'th' + k;
          w = ss(-0.25, 0.2, T);
        } else if (T < 1.55) {
          b1 = 'th' + k;
          b2 = 'sh' + k;
          w = ss(0.84, 1.16, T);
        } else {
          b1 = 'sh' + k;
          b2 = 'ft' + k;
          w = ePe ? ss(A[1] + sw * 0.5, A[1] + sw * 0.1, y) : ss(1.82, 2.02, T); // tênis inteiro no pé; só o tornozelo mistura
        }
        if (nome === 'calca' && t2 > 0.88 && t2 < 1.2) nome = 'barraCalca';
      }
      regiao[v] = RI[nome] != null ? RI[nome] : 0;
      const wc = Math.max(0, Math.min(1, w));
      PW[v * NB + B[b1]] += 1 - wc;
      PW[v * NB + B[b2]] += wc;
      cadeia[v] = g === 'tronco' || g === 'pescoco' ? (z >= 0 ? 0 : 1) : (g.startsWith('braco') || g.startsWith('mao') ? 2 : 4) + (k === 'F' ? 0 : 1);
    }

    // ---------- pesos suavizados pela malha ----------
    // a borda entre grupos (tronco → coxa, ombro → braço) vira uma rampa de alguns vértices, em vez de
    // um degrau que estica os triângulos quando o membro gira. Cada cadeia só aceita os próprios ossos.
    yield;
    const viz = Array.from({ length: nv }, () => []);
    for (let t = 0; t < idx.length; t += 3)
      for (let a = 0; a < 3; a++) {
        const u = idx[t + a], w2 = idx[t + ((a + 1) % 3)];
        viz[u].push(w2);
        viz[w2].push(u);
      }
    const OB = (n) => B[n];
    const aceita = [
      [OB('torso'), OB('head'), OB('upF')], // tronco (lado da frente): a coxa não puxa a camisa (a rampa fica dentro da calça)
      [OB('torso'), OB('head'), OB('upB')], // tronco (lado de trás)
      [OB('torso'), OB('upF'), OB('loF'), OB('hdF')],
      [OB('torso'), OB('upB'), OB('loB'), OB('hdB')],
      [OB('torso'), OB('thF'), OB('shF'), OB('ftF')],
      [OB('torso'), OB('thB'), OB('shB'), OB('ftB')],
    ];
    const ok = aceita.map((l) => {
      const m = new Uint8Array(NB);
      for (const b of l) m[b] = 1;
      return m;
    });
    const tmp = new Float32Array(nv * NB);
    for (let it = 0; it < 4; it++, yield) {
      for (let v = 0; v < nv; v++) {
        if ((v & 2047) === 2047) yield;
        const vz = viz[v], o = v * NB, m = ok[cadeia[v]];
        for (let b = 0; b < NB; b++) tmp[o + b] = PW[o + b] * 0.5;
        if (!vz.length) {
          for (let b = 0; b < NB; b++) tmp[o + b] = PW[o + b];
          continue;
        }
        const kk = 0.5 / vz.length;
        for (const u of vz) for (let b = 0; b < NB; b++) if (m[b]) tmp[o + b] += PW[u * NB + b] * kk;
      }
      PW.set(tmp);
    }
    // dois ossos mais fortes, renormalizados
    let misturados = 0;
    for (let v = 0; v < nv; v++) {
      if ((v & 4095) === 4095) yield;
      const o = v * NB;
      let b1 = 0, b2 = 0, w1 = -1, w2 = -1;
      for (let b = 0; b < NB; b++) {
        const x = PW[o + b];
        if (x > w1) {
          b2 = b1;
          w2 = w1;
          b1 = b;
          w1 = x;
        } else if (x > w2) {
          b2 = b;
          w2 = x;
        }
      }
      const soma = w1 + Math.max(0, w2) || 1;
      const wq = Math.round((Math.max(0, w2) / soma) * 255);
      bone[v] = b1 + 16 * b2 + 256 * wq;
    }
    // conferência: nenhum triângulo pode juntar braço com perna, ou a perna da frente com a de trás
    const cad = (v) => {
      const b = bone[v] % 16, b2 = Math.floor(bone[v] / 16) % 16;
      return [b, b2];
    };
    const BRA = new Set(['upF', 'loF', 'hdF', 'upB', 'loB', 'hdB'].map(OB)), PF = new Set(['thF', 'shF', 'ftF'].map(OB)), PB = new Set(['thB', 'shB', 'ftB'].map(OB));
    yield;
    for (let t = 0; t < idx.length; t += 3) {
      let br = false, pf = false, pb = false;
      for (let a = 0; a < 3; a++)
        for (const b of cad(idx[t + a])) {
          if (BRA.has(b)) br = true;
          if (PF.has(b)) pf = true;
          if (PB.has(b)) pb = true;
        }
      if ((br && (pf || pb)) || (pf && pb)) misturados++;
    }
    // e cada um dos 14 ossos manda em algum vértice (um nome de grupo errado deixava a coxa sem nenhum)
    const dono = new Uint8Array(NB);
    for (let v = 0; v < nv; v++) dono[bone[v] % 16] = 1;
    const faltam = BONES_NOMES().filter((n) => !dono[B[n]]);
    if (faltam.length) console.warn('corpo esculpido de ' + id + ': ossos sem vértice: ' + faltam.join(', '));
    if (misturados) console.warn('corpo esculpido de ' + id + ': ' + misturados + ' triângulos juntam braço e perna ou as duas pernas');
    // perfil do tronco em repouso, por altura ao longo da coluna (k = 0 quadril → 1 pescoço): quanto a
    // superfície vai para a frente (perpendicular à coluna) e para o lado. Os enfeites do peito e da
    // cintura (04b) ficam colados nela em vez de usar as medidas do tronco de primitivas.
    const NBIN = 12, frente = new Float32Array(NBIN), lado = new Float32Array(NBIN);
    {
      const ul = Math.hypot(up[0], up[1]) || 1, fx = up[1] / ul, fy = -up[0] / ul;
      for (let v = 0; v < nv; v++) {
        if (cadeia[v] > 1) continue;
        const px = P32[v * 3], py = P32[v * 3 + 1], pz = P32[v * 3 + 2];
        const kk = ((px - hip[0]) * up[0] + (py - hip[1]) * up[1]) / (ul * ul);
        const bi = Math.round(kk * (NBIN - 1));
        if (bi < 0 || bi >= NBIN) continue;
        const fw = (px - hip[0] - up[0] * kk) * fx + (py - hip[1] - up[1] * kk) * fy;
        if (Math.abs(pz) < 6 && fw > frente[bi]) frente[bi] = fw;
        if (Math.abs(pz) > lado[bi]) lado[bi] = Math.abs(pz);
      }
    }
    const headTop = neck[1] + dm.neck + dm.head * 2;
    return {
      J: R, pos: P32, nor, regiao, bone, idx: Uint32Array.from(idx), nv, misturados, faltam, perfil: { frente, lado },
      headTop, torsoLen: Math.hypot(neck[0] - hip[0], neck[1] - hip[1]), esculpido: true,
      zJogo: { sh: zA, el: zA, wr: zA, hp: zL, kn: zL, an: zL },
    };
  }

  /** o corpo esculpido vai entrar para este personagem (pronto ou na fila) */
  function planejado(id) {
    const fm = formas.get(id);
    return !FF.Escultura.off && fm != null;
  }
  return { get, preparar, planejado, REPOUSO, limpar: () => (cache.clear(), formas.clear()) };
})();
