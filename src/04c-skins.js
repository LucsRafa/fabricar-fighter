// ============================================================
// SKINS 3D — modelos .glb estáticos presos ao esqueleto do boneco
// O .glb vem parado (sem rig). Cada vértice é preso a um osso do nosso
// esqueleto (tronco, cabeça, braço, antebraço, coxa, canela, pé) pelo
// nome da peça e pela altura/posição; a placa de vídeo move tudo junto.
// Convenção dos arquivos: Z para cima, frente em -Y, chão em Z = 0.
// ============================================================
FF.Skins = (function () {
  const DEFS = {
    'andinho-marujo': { char: 'andinho', name: 'Escudeiro Marujo', file: 'skins/marcelo_mexilhao_zinho.glb' },
    'marcelao-heroi': { char: 'marcelao', name: 'Herói Aposentado', file: 'skins/anderson_homem_sereia.glb' },
    // robô do especial do Ed (não é skin escolhível): peças com nome "L_upper_arm" e cor no material
    'glpi-robo': { char: 'glpi', npc: true, name: 'Robô GLPI', file: 'skins/glpi_robo.glb', rename: renameGlpi, matColor: true, rim: [0.25, 0.6, 1.0] },
  };
  // nomes das peças do robô GLPI -> vocabulário que o rig entende (o lado sai da posição)
  function renameGlpi(raw) {
    const n = raw.replace(/^[LR]_/, '');
    if (n === 'pelvis') return 'hip';
    if (n === 'pelvis_front') return 'belt';
    if (/^waist/.test(n)) return 'waist';
    if (n === 'neck') return 'neck';
    if (n === 'helmet') return 'head';
    if (/^(helmet_|visor|eye|smile|earcup|ear_led|microphone|antenna)/.test(n)) return 'head_' + n;
    if (n === 'shoulder_joint') return 'shoulder';
    if (/^shoulder_/.test(n)) return 'shoulder_' + n;
    if (/^upper_arm/.test(n)) return 'arm_upper';
    if (n === 'elbow') return 'elbow';
    if (/^forearm/.test(n)) return 'arm_fore';
    if (n === 'wrist_cuff') return 'glove_cuff';
    if (/^(palm|finger)/.test(n)) return 'glove_' + n;
    if (/^thumb/.test(n)) return 'thumb';
    if (n === 'thigh') return 'leg_thigh';
    if (n === 'knee_joint') return 'knee';
    if (/^knee_/.test(n)) return 'knee_plate';
    if (/^(shin|ankle)/.test(n)) return 'leg_' + n;
    if (n === 'boot') return 'boot_sole';
    if (n === 'boot_light') return 'boot_toe';
    return 'body_' + n; // peito, letreiro, gola, ventilação: tronco
  }
  // ordem fixa dos ossos (índice usado no shader)
  const BONES = ['torso', 'head', 'upF', 'loF', 'upB', 'loB', 'thF', 'shF', 'ftF', 'thB', 'shB', 'ftB', 'hdF', 'hdB'];
  const BI = {};
  BONES.forEach((b, i) => (BI[b] = i));

  const HEAD = /^(head|cheek|ear|inner_ear|hair|side_hair|gray_highlights|hair_shine|nose|nostril|eye|iris|pupil|eyebrow|lips?|mouth|jaw_beard|moustache|chin_beard|goatee|glasses|sailor_cap)/;
  const ARM = /^(shoulder|arm_|elbow|glove|thumb)/;
  const HAND = /^(glove|thumb)/;
  const LEG = /^(leg|knee|short_leg|boot|flipper)/;
  const FOOT = /^(boot_toe|boot_sole|flipper)/;

  const cache = {}; // id -> { state: 'loading' | 'ready' | 'error', data }

  // ---------- leitura do .glb (glTF 2.0 binário) ----------
  function parse(buf, def) {
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('arquivo não é .glb');
    const jl = dv.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
    const bin = 20 + jl + 8;
    const read = (i) => {
      const a = json.accessors[i];
      const v = json.bufferViews[a.bufferView];
      const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
      const sz = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[a.componentType];
      const stride = v.byteStride || n * sz;
      const base = bin + (v.byteOffset || 0) + (a.byteOffset || 0);
      const out = new Float32Array(a.count * n);
      const norm = a.normalized ? (a.componentType === 5121 ? 255 : a.componentType === 5123 ? 65535 : 1) : 1;
      for (let k = 0; k < a.count; k++)
        for (let c = 0; c < n; c++) {
          const o = base + k * stride + c * sz;
          const x = a.componentType === 5126 ? dv.getFloat32(o, true) : a.componentType === 5125 ? dv.getUint32(o, true) : a.componentType === 5123 ? dv.getUint16(o, true) : dv.getUint8(o);
          out[k * n + c] = x / norm;
        }
      return { arr: out, n };
    };
    const parts = [];
    for (const m of json.meshes) {
      // "Anderson_HomemSereia_glove_palm_055" -> "glove_palm"
      const name = def && def.rename ? def.rename(m.name || '') : (m.name || '').replace(/^[^_]+_[^_]+_/, '').replace(/_\d+$/, '');
      for (const pr of m.primitives) {
        if (pr.mode != null && pr.mode !== 4) continue;
        const P = read(pr.attributes.POSITION).arr;
        const nv = P.length / 3;
        // eixos do arquivo -> eixos do boneco: frente (-Y) vira +x, cima (Z) vira +y, direita (-X) vira +z
        const pos = new Float32Array(nv * 3);
        for (let k = 0; k < nv; k++) {
          pos[k * 3] = -P[k * 3 + 1];
          pos[k * 3 + 1] = P[k * 3 + 2];
          pos[k * 3 + 2] = -P[k * 3];
        }
        const col = new Float32Array(nv * 3).fill(0.8);
        const mat = def && def.matColor && pr.material != null && json.materials ? json.materials[pr.material] : null;
        const bc = mat && mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorFactor;
        if (bc) for (let k = 0; k < nv; k++) col.set([bc[0], bc[1], bc[2]], k * 3);
        else if (pr.attributes.COLOR_0 != null) {
          const C = read(pr.attributes.COLOR_0);
          for (let k = 0; k < nv; k++) for (let c = 0; c < 3; c++) col[k * 3 + c] = C.arr[k * C.n + c];
        }
        let idx;
        if (pr.indices != null) idx = Uint32Array.from(read(pr.indices).arr);
        else idx = Uint32Array.from({ length: nv }, (_, k) => k);
        // normais suaves por peça
        const nor = new Float32Array(nv * 3);
        for (let t = 0; t < idx.length; t += 3) {
          const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
          const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
          const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          for (const q of [a, b, c]) {
            nor[q] += nx;
            nor[q + 1] += ny;
            nor[q + 2] += nz;
          }
        }
        for (let k = 0; k < nv; k++) {
          const l = Math.hypot(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]) || 1;
          nor[k * 3] /= l;
          nor[k * 3 + 1] /= l;
          nor[k * 3 + 2] /= l;
        }
        let cx = 0, cy = 0, cz = 0, ymax = -1e9, ymin = 1e9;
        for (let k = 0; k < nv; k++) {
          cx += pos[k * 3];
          cy += pos[k * 3 + 1];
          cz += pos[k * 3 + 2];
          ymax = Math.max(ymax, pos[k * 3 + 1]);
          ymin = Math.min(ymin, pos[k * 3 + 1]);
        }
        parts.push({ name, pos, nor, col, idx, c: [cx / nv, cy / nv, cz / nv], ymax, ymin });
      }
    }
    return rig(parts);
  }

  // ---------- juntas em repouso e ossos de cada vértice ----------
  function rig(parts) {
    const pick = (re, side) => parts.filter((p) => re.test(p.name) && (side == null || Math.sign(p.c[2]) === side));
    const mean = (list) => {
      if (!list.length) return null;
      const o = [0, 0, 0];
      for (const p of list) for (let i = 0; i < 3; i++) o[i] += p.c[i] / list.length;
      return o;
    };
    const pelvis = mean(pick(/^hip$/)) || mean(pick(/^(waist|belly|torso)$/));
    const neck = mean(pick(/^neck$/)) || [0, pelvis[1] * 2.1, 0];
    const head = mean(pick(/^head$/)) || [neck[0], neck[1] + 0.4, neck[2]];
    if (!pelvis) throw new Error('modelo sem quadril/tronco');
    const J = { pelvis, neck, head };
    for (const [s, k] of [[1, 'F'], [-1, 'B']]) {
      const sh = mean(pick(/^shoulder$/, s)), el = mean(pick(/^elbow$/, s)), wr = mean(pick(/^glove_cuff$/, s)) || mean(pick(HAND, s));
      const kn = mean(pick(/^knee$/, s));
      if (!sh || !el || !wr || !kn) throw new Error('modelo sem ombro/cotovelo/pulso/joelho');
      const soles = pick(/sole$/, s).length ? pick(/sole$/, s) : pick(FOOT, s);
      const soleTop = soles.length ? Math.max(...soles.map((p) => Math.min(p.ymax, kn[1] * 0.5))) : kn[1] * 0.3;
      J['sh' + k] = sh;
      J['el' + k] = el;
      J['wr' + k] = wr;
      J['kn' + k] = kn;
      J['hp' + k] = [kn[0], pelvis[1], kn[2]];
      J['an' + k] = [kn[0], soleTop + (kn[1] - soleTop) * 0.25, kn[2]];
    }
    // vértices -> ossos
    let nv = 0, ni = 0;
    for (const p of parts) {
      nv += p.pos.length / 3;
      ni += p.idx.length;
    }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), bone = new Float32Array(nv);
    const idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const p of parts) {
      const k = p.c[2] >= 0 ? 'F' : 'B';
      let group = 'torso';
      if (HEAD.test(p.name)) group = 'head';
      else if (ARM.test(p.name)) group = 'arm';
      else if (LEG.test(p.name) || (p.c[1] < J['hp' + k][1] - 0.08 && !/^(hip|belt|waist|belly|torso)/.test(p.name))) group = 'leg';
      else if (/^neck$/.test(p.name)) group = 'neck';
      const n = p.pos.length / 3;
      const S = J['sh' + k], E = J['el' + k], W = J['wr' + k];
      const se = [E[0] - S[0], E[1] - S[1], E[2] - S[2]];
      const se2 = se[0] * se[0] + se[1] * se[1] + se[2] * se[2] || 1;
      const ew = [W[0] - E[0], W[1] - E[1], W[2] - E[2]];
      const ew2 = ew[0] * ew[0] + ew[1] * ew[1] + ew[2] * ew[2] || 1;
      for (let i = 0; i < n; i++) {
        const x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2];
        let b = 'torso';
        if (group === 'head') b = 'head';
        else if (group === 'neck') b = y > J.neck[1] ? 'head' : 'torso';
        else if (group === 'arm') {
          // a mão tem osso próprio: gira com o antebraço, mas não estica
          const tw = ((x - E[0]) * ew[0] + (y - E[1]) * ew[1] + (z - E[2]) * ew[2]) / ew2;
          if (/^shoulder$/.test(p.name)) b = 'up' + k;
          else if (HAND.test(p.name) || tw > 1) b = 'hd' + k;
          else {
            const t = ((x - S[0]) * se[0] + (y - S[1]) * se[1] + (z - S[2]) * se[2]) / se2;
            b = (t < 1 ? 'up' : 'lo') + k;
          }
        } else if (group === 'leg') {
          if (FOOT.test(p.name)) b = 'ft' + k;
          else if (y >= J['kn' + k][1]) b = 'th' + k;
          else if (y >= J['an' + k][1]) b = 'sh' + k;
          else b = 'ft' + k;
        }
        pos.set([x, y, z], (vo + i) * 3);
        nor.set([p.nor[i * 3], p.nor[i * 3 + 1], p.nor[i * 3 + 2]], (vo + i) * 3);
        col.set([p.col[i * 3], p.col[i * 3 + 1], p.col[i * 3 + 2]], (vo + i) * 3);
        bone[vo + i] = BI[b];
      }
      for (let t = 0; t < p.idx.length; t++) idx[io + t] = p.idx[t] + vo;
      vo += n;
      io += p.idx.length;
    }
    const headTop = Math.max(...parts.filter((p) => HEAD.test(p.name)).map((p) => p.ymax), head[1]);
    return { J, pos, nor, col, bone, idx, nv, headTop, torsoLen: Math.hypot(neck[0] - pelvis[0], neck[1] - pelvis[1]) };
  }

  function load(id) {
    const d = DEFS[id];
    cache[id] = { state: 'loading' };
    if (typeof fetch !== 'function' || typeof location === 'undefined' || location.protocol === 'file:') {
      cache[id].state = 'error';
      return;
    }
    fetch(d.file)
      .then((r) => {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      })
      .then((buf) => {
        const data = parse(buf, d);
        if (d.rim) data.rim = d.rim;
        cache[id] = { state: 'ready', data };
      })
      .catch((err) => {
        console.warn('skin 3D "' + id + '" não carregou: o boneco usa o modelo padrão.', err);
        cache[id] = { state: 'error' };
      });
  }
  // dados prontos da skin, ou null (ainda carregando, erro ou inexistente)
  function get(id) {
    if (!DEFS[id]) return null;
    if (!cache[id]) load(id);
    return cache[id].state === 'ready' ? cache[id].data : null;
  }
  // no início só baixa as skins escolhidas no Visual; o robô do Ed vem quando a luta tem o Ed
  function preload(ids) {
    if (ids) return ids.forEach((id) => get(id));
    const cos = (FF.Save && FF.Save.data && FF.Save.data.costume) || {};
    for (const c in cos) if (String(cos[c]).indexOf('skin:') === 0) get(cos[c].slice(5));
  }
  const forChar = (charId) => Object.keys(DEFS).filter((k) => DEFS[k].char === charId && !DEFS[k].npc).map((k) => Object.assign({ id: k }, DEFS[k]));

  return { DEFS, BONES, BI, get, preload, forChar, parse };
})();
