// ============================================================
// RENDERIZADOR 3D (WebGL próprio, sem dependências externas)
// Monta cada lutador com volumes 3D (esferas, cilindros, toros,
// caixas) sobre o MESMO esqueleto 2D da jogabilidade: hitboxes,
// golpes e especiais continuam idênticos. Luz principal, preenchimento,
// brilho especular e luz de contorno dão o visual de jogo de luta 3D.
// ============================================================
FF.GL = (function () {
  // why: motivo de não estar em 3D (para o aviso e Configurações); renderer: placa de vídeo
  const G = { ok: false, yaw: 0.38, res: 1, why: '', renderer: '' };
  let batch = null;
  let canvas = null, gl = null, prog = null, L = {};
  const meshes = {};
  const colCache = {};
  const portraits = {};

  // ---------------- matrizes 4x4 (coluna-maior) ----------------
  const M = {
    id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++)
        for (let r = 0; r < 4; r++)
          o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      return o;
    },
    T: (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]),
    S: (x, y, z) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]),
    Rz(a) {
      const c = Math.cos(a), s = Math.sin(a);
      return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    },
    Ry(a) {
      const c = Math.cos(a), s = Math.sin(a);
      return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
    },
    Rx(a) {
      const c = Math.cos(a), s = Math.sin(a);
      return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
    },
    // inversa-transposta 3x3 (normais corretas com escala não uniforme e espelhamento)
    nrm(m) {
      const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
      const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
      const D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g);
      const Gg = b * f - c * e, H = -(a * f - c * d), I = a * e - b * d;
      let det = a * A + b * B + c * C;
      if (Math.abs(det) < 1e-9) det = 1e-9;
      const k = 1 / det;
      return new Float32Array([A * k, B * k, C * k, D * k, E * k, F * k, Gg * k, H * k, I * k]);
    },
    apply(m, v) {
      return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];
    },
  };
  G.M = M;

  // ---------------- shaders ----------------
  const VS = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol; attribute float aBone;
uniform mat4 uM; uniform mat4 uP; uniform mat3 uN;
// skins 3D: cada vértice segue um osso (14 no máximo)
// (a normal usa a própria matriz do osso: metade dos uniforms, cabe em placas fracas)
uniform float uSkin; uniform mat4 uB[14];
varying vec3 vN; varying vec3 vC;
void main(){
  vec4 p = vec4(aPos, 1.0); vec3 n = aNor;
  // aBone = osso1 + 16·osso2 + 256·peso (0–255) do osso2: dois ossos por vértice (skin de 1 osso: só osso1)
  if (uSkin > 0.5) { float fa = aBone + 0.5; float fwq = floor(fa / 256.0); float fr = fa - fwq * 256.0; float fb2 = floor(fr / 16.0); float fb1 = floor(fr - fb2 * 16.0); float fw = fwq / 255.0; mat4 BM = uB[int(fb1)] * (1.0 - fw) + uB[int(fb2)] * fw; p = BM * p; n = (BM * vec4(n, 0.0)).xyz; }
  vC = aCol;
  vN = normalize(uN * n); gl_Position = uP * (uM * p);
}`;
  const FS = `
precision mediump float;
varying vec3 vN; varying vec3 vC;
uniform vec4 uColor; uniform vec3 uKey; uniform vec3 uKeyCol; uniform vec3 uFill; uniform vec3 uRim;
uniform float uShine; uniform float uEmit; uniform float uMode;
// lutadores (uMode = 1): luz de três pontos estilo cinema de jogo de luta
vec3 fighter(vec3 N, vec3 base){
  vec3 V = vec3(0.0, 0.0, 1.0);
  float nk = dot(N, uKey);
  // difusa com terminador suave (pele e tecido não ficam chapados)
  float dif = smoothstep(-0.35, 1.0, nk);
  // ambiente hemisférico: céu frio em cima, chão quente e escuro embaixo (oclusão falsa)
  float up = N.y * 0.5 + 0.5;
  vec3 amb = mix(vec3(0.16, 0.11, 0.12), vec3(0.36, 0.37, 0.46), up);
  float nv = max(dot(N, V), 0.0);
  // especular Blinn-Phong com Fresnel de Schlick
  vec3 H = normalize(uKey + V);
  float F = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  float spec = uShine > 1.0 ? pow(max(dot(N, H), 0.0), uShine) * (0.32 + F) * smoothstep(0.0, 0.1, nk) : 0.0;
  // dois contornos de luz: fogo atrás à direita, luz fria atrás à esquerda
  float edge = pow(1.0 - nv, 2.2);
  float warm = edge * smoothstep(-0.1, 0.7, dot(N.xy, normalize(vec2(0.8, 0.45))));
  float cool = edge * smoothstep(-0.1, 0.7, dot(N.xy, normalize(vec2(-0.85, 0.3))));
  float fill = max(dot(N, uFill), 0.0) * 0.18;
  vec3 c = base * (amb + 0.95 * dif * uKeyCol + fill) + spec * uKeyCol + warm * uRim * 0.9 + cool * vec3(0.30, 0.46, 0.85) * 0.55;
  // tonemap suave + um pouco mais de saturação
  c = c / (1.0 + c * 0.22) * 1.16;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  return mix(vec3(l), c, 1.12);
}
void main(){
  vec3 N = normalize(vN);
  if (uMode > 0.5) {
    vec3 bc = uColor.rgb * vC;
    vec3 cf = mix(fighter(N, bc), bc, uEmit);
    gl_FragColor = vec4(cf, uColor.a);
    return;
  }
  vec3 V = vec3(0.0, 0.0, 1.0);
  float nk = dot(N, uKey);
  float wrap = max((nk + 0.3) / 1.3, 0.0);
  float band = smoothstep(0.0, 0.08, nk);
  vec3 H = normalize(uKey + V);
  float spec = uShine > 1.0 ? pow(max(dot(N, H), 0.0), uShine) * 0.45 * band : 0.0;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6);
  float fill = max(dot(N, uFill), 0.0) * 0.28;
  vec3 base = uColor.rgb * vC;
  vec3 c = base * (0.30 + 0.82 * wrap * uKeyCol + fill) + spec * uKeyCol + rim * uRim * 0.65;
  c = mix(c, base, uEmit);
  gl_FragColor = vec4(c, uColor.a);
}`;

  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  // malhas comuns: cor branca constante e sem osso (a cor vem do uniform)
  function plainAttribs() {
    if (L.aCol >= 0) {
      gl.disableVertexAttribArray(L.aCol);
      gl.vertexAttrib3f(L.aCol, 1, 1, 1);
    }
    if (L.aBone >= 0) {
      gl.disableVertexAttribArray(L.aBone);
      gl.vertexAttrib1f(L.aBone, 0);
    }
    gl.uniform1f(L.uSkin, 0);
  }
  // malha de uma skin 3D (posição, normal, cor e osso por vértice), enviada uma vez
  function skinMesh(sk) {
    if (sk.gl) return sk.gl;
    const data = new Float32Array(sk.nv * 10);
    for (let i = 0; i < sk.nv; i++) {
      data.set(sk.pos.subarray(i * 3, i * 3 + 3), i * 10);
      data.set(sk.nor.subarray(i * 3, i * 3 + 3), i * 10 + 3);
      data.set((sk.colSRGB || sk.col).subarray(i * 3, i * 3 + 3), i * 10 + 6); // o FF.GL pinta em sRGB; o Three.js usa sk.col (linear)
      data[i * 10 + 9] = sk.bone[i];
    }
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    const big = sk.nv > 65535;
    const ext = big ? gl.getExtension('OES_element_index_uint') : null;
    if (big && !ext) throw new Error('skin grande demais para esta placa');
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? sk.idx : Uint16Array.from(sk.idx), gl.STATIC_DRAW);
    sk.gl = { vbo, ibo, n: sk.idx.length, skin: true, type: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    return sk.gl;
  }

  // ---------------- malhas ----------------
  function upload(pos, nor, idx) {
    const data = new Float32Array(pos.length * 2);
    for (let i = 0; i < pos.length / 3; i++) {
      data.set(pos.slice(i * 3, i * 3 + 3), i * 6);
      data.set(nor.slice(i * 3, i * 3 + 3), i * 6 + 3);
    }
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    // raw: os mesmos vértices, para o renderizador Three.js (render3d) montar as geometrias
    return { vbo, ibo, n: idx.length, raw: { pos, nor, idx } };
  }
  function sphere(lat, lon, phiMax) {
    const pos = [], nor = [], idx = [];
    phiMax = phiMax || Math.PI;
    for (let i = 0; i <= lat; i++) {
      const th = (i / lat) * phiMax;
      for (let j = 0; j <= lon; j++) {
        const ph = (j / lon) * Math.PI * 2;
        const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
        pos.push(x, y, z);
        nor.push(x, y, z);
      }
    }
    for (let i = 0; i < lat; i++)
      for (let j = 0; j < lon; j++) {
        const a = i * (lon + 1) + j, b = a + lon + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    return upload(pos, nor, idx);
  }
  // cilindro com ponta superior de raio "top" (inferior = 1), altura 1 centrada, com tampas
  function cylinder(top, seg) {
    const pos = [], nor = [], idx = [];
    seg = seg || 18;
    const slope = 1 - top;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const nl = Math.hypot(1, slope);
      pos.push(c, -0.5, s, c * top, 0.5, s * top);
      nor.push(c / nl, slope / nl, s / nl, c / nl, slope / nl, s / nl);
    }
    for (let j = 0; j < seg; j++) {
      const a = j * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const capBase = pos.length / 3;
    pos.push(0, 0.5, 0);
    nor.push(0, 1, 0);
    pos.push(0, -0.5, 0);
    nor.push(0, -1, 0);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(c * top, 0.5, s * top);
      nor.push(0, 1, 0);
      pos.push(c, -0.5, s);
      nor.push(0, -1, 0);
    }
    for (let j = 0; j < seg; j++) {
      const t = capBase + 2 + j * 2;
      idx.push(capBase, t, t + 2, capBase + 1, t + 3, t + 1);
    }
    return upload(pos, nor, idx);
  }
  function torus(r, seg, sides) {
    const pos = [], nor = [], idx = [];
    seg = seg || 24;
    sides = sides || 8;
    for (let i = 0; i <= seg; i++) {
      const u = (i / seg) * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j <= sides; j++) {
        const v = (j / sides) * Math.PI * 2, cv = Math.cos(v), sv = Math.sin(v);
        pos.push((1 + r * cv) * cu, (1 + r * cv) * su, r * sv);
        nor.push(cv * cu, cv * su, sv);
      }
    }
    for (let i = 0; i < seg; i++)
      for (let j = 0; j < sides; j++) {
        const a = i * (sides + 1) + j, b = a + sides + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    return upload(pos, nor, idx);
  }
  function box() {
    const pos = [], nor = [], idx = [];
    const faces = [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    ];
    faces.forEach((n, f) => {
      const u = [n[1], n[2], n[0]], v = [n[2], n[0], n[1]];
      const base = pos.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        pos.push(n[0] * 0.5 + (u[0] * a + v[0] * b) * 0.5, n[1] * 0.5 + (u[1] * a + v[1] * b) * 0.5, n[2] * 0.5 + (u[2] * a + v[2] * b) * 0.5);
        nor.push(n[0], n[1], n[2]);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      void f;
    });
    return upload(pos, nor, idx);
  }
  function cyl(top) {
    const k = 'c' + top.toFixed(2);
    if (!meshes[k]) {
      meshes[k] = cylinder(top);
      meshes[k].key = k;
    }
    return meshes[k];
  }

  G.init = function () {
    if (G.ok) return true;
    try {
      canvas = document.createElement('canvas');
      if (canvas.addEventListener) {
        canvas.addEventListener('webglcontextlost', (ev) => {
          ev.preventDefault();
          G.ok = false;
          G.why = 'contexto';
          FF.force2D = true;
          if (FF.notify) FF.notify('A placa de vídeo reiniciou o 3D: trocado para 2D nesta sessão.', 6000);
        });
      }
      canvas.width = 256;
      canvas.height = 256;
      // tenta com antialias; se a placa recusar, sem antialias; por fim o nome antigo do WebGL
      const base = { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true, depth: true };
      for (const [kind, aa] of [['webgl', true], ['webgl', false], ['experimental-webgl', false]]) {
        try {
          gl = canvas.getContext(kind, Object.assign({ antialias: aa }, base));
        } catch (e) {
          gl = null;
        }
        if (gl) break;
      }
      if (!gl) {
        G.why = 'sem-webgl';
        return false;
      }
      try {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        G.renderer = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
      } catch (e) {
        G.renderer = '';
      }
      prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(prog, 0, 'aPos'); // atributo 0 sempre ligado
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      ['uM', 'uP', 'uN', 'uColor', 'uKey', 'uKeyCol', 'uFill', 'uRim', 'uShine', 'uEmit', 'uMode'].forEach((n) => (L[n] = gl.getUniformLocation(prog, n)));
      L.aPos = gl.getAttribLocation(prog, 'aPos');
      L.aNor = gl.getAttribLocation(prog, 'aNor');
      L.aCol = gl.getAttribLocation(prog, 'aCol');
      L.aBone = gl.getAttribLocation(prog, 'aBone');
      ['uSkin', 'uB'].forEach((n) => (L[n] = gl.getUniformLocation(prog, n)));
      plainAttribs();
      meshes.sphere = sphere(12, 18);
      meshes.half = sphere(8, 18, Math.PI / 2);
      meshes.box = box();
      meshes.torus = torus(0.16);
      meshes.ring = torus(0.1, 28, 6);
      meshes.cyl = cylinder(1);
      for (const k in meshes) meshes[k].key = k; // nome da malha (render3d)
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);
      const k = [-0.38, 0.72, 0.58], kl = Math.hypot(...k);
      gl.uniform3f(L.uKey, k[0] / kl, k[1] / kl, k[2] / kl);
      gl.uniform3f(L.uKeyCol, 1.0, 0.96, 0.9);
      gl.uniform3f(L.uFill, 0.55, -0.1, 0.6);
      G.ok = true;
    } catch (e) {
      console.warn('3D indisponível, usando 2D', e && e.message);
      G.ok = false;
      G.why = 'shader';
    }
    return G.ok;
  };

  function hexRGB(h) {
    if (colCache[h]) return colCache[h];
    const n = parseInt(h.slice(1), 16);
    return (colCache[h] = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]);
  }

  // ---------------- montagem do boneco ----------------
  // retorna lista de peças {mesh, m (matriz no espaço do ator), col, a, shine}
  // rotação mínima que leva a direção u até v (matriz 4x4 coluna-maior)
  function rotTo(u, v) {
    const c = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    if (c < -0.9999) return M.Rz(Math.PI);
    const x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0];
    const k = 1 / (1 + c);
    return new Float32Array([
      1 - (y * y + z * z) * k, z + x * y * k, -y + x * z * k, 0,
      -z + x * y * k, 1 - (x * x + z * z) * k, x + y * z * k, 0,
      y + x * z * k, -x + y * z * k, 1 - (x * x + y * y) * k, 0,
      0, 0, 0, 1,
    ]);
  }
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const unit3 = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  // osso: leva o trecho a0→b0 do modelo (em repouso) até a1→b1 do esqueleto atual
  function boneMat(a0, b0, a1, b1, s, stretch) {
    const d0 = unit3(sub3(b0, a0)), d1 = unit3(sub3(b1, a1));
    const L0 = Math.hypot(...sub3(b0, a0)) * s, L1 = Math.hypot(...sub3(b1, a1));
    const k = stretch ? Math.max(0.5, Math.min(2.6, L1 / (L0 || 1))) : 1;
    // estica só ao longo do osso: I + (k-1)·d·dᵀ
    const q = k - 1;
    const Ax = new Float32Array([
      1 + q * d0[0] * d0[0], q * d0[1] * d0[0], q * d0[2] * d0[0], 0,
      q * d0[0] * d0[1], 1 + q * d0[1] * d0[1], q * d0[2] * d0[1], 0,
      q * d0[0] * d0[2], q * d0[1] * d0[2], 1 + q * d0[2] * d0[2], 0,
      0, 0, 0, 1,
    ]);
    return M.mul(M.mul(M.mul(M.T(a1[0], a1[1], a1[2]), rotTo(d0, d1)), Ax), M.mul(M.S(s, s, s), M.T(-a0[0], -a0[1], -a0[2])));
  }
  function buildSkinned(sk, f, J, P3, dm, A, ground) {
    const R = sk.J;
    // tronco do modelo = tronco do boneco; cabeça e grossura vêm do modelo,
    // mas a cabeça não passa de ~15% acima da altura original do personagem
    const sTorso = dm.torso / (sk.torsoLen || 1);
    const sHead = (dm.neck + dm.head * 2) / Math.max(0.1, sk.headTop - R.neck[1]);
    const s = Math.min(sTorso, sHead * 1.15);
    // juntas dos membros mantêm a largura do próprio modelo; o corpo esculpido diz a profundidade da luta
    // (no repouso dele os membros ficam afastados para a malha não ter buracos)
    const zj = sk.zJogo;
    const at = (q, rest, nome) => P3(q, zj && nome ? Math.sign(rest[2]) * zj[nome] : rest[2] * s);
    const hip3 = P3(J.hip, 0), neck3 = P3(J.neck, 0), head3 = P3(J.head, 0);
    const mats = {};
    mats.torso = boneMat(R.pelvis, R.neck, hip3, neck3, s, true);
    mats.head = boneMat(R.neck, R.head, neck3, head3, s, false);
    const side = (k, sh, el, hd, hp, kn, ft, ang) => {
      mats['up' + k] = boneMat(R['sh' + k], R['el' + k], at(sh, R['sh' + k], 'sh'), at(el, R['el' + k], 'el'), s, true);
      mats['lo' + k] = boneMat(R['el' + k], R['wr' + k], at(el, R['el' + k], 'el'), at(hd, R['wr' + k], 'wr'), s, true);
      const w1 = at(hd, R['wr' + k], 'wr'), e1 = at(el, R['el' + k], 'el');
      const w0 = R['wr' + k], e0 = R['el' + k];
      // pulso do modelo -> ponta do antebraço atual, na direção do antebraço, sem esticar
      mats['hd' + k] = boneMat(w0, [2 * w0[0] - e0[0], 2 * w0[1] - e0[1], 2 * w0[2] - e0[2]], w1, [2 * w1[0] - e1[0], 2 * w1[1] - e1[1], 2 * w1[2] - e1[2]], s, false);
      mats['th' + k] = boneMat(R['hp' + k], R['kn' + k], at(hp, R['hp' + k], 'hp'), at(kn, R['kn' + k], 'kn'), s, true);
      mats['sh' + k] = boneMat(R['kn' + k], R['an' + k], at(kn, R['kn' + k], 'kn'), at(ft, R['an' + k], 'an'), s, true);
      // pé: aponta para onde o pé do esqueleto aponta
      const fa = ((ang + 90) * Math.PI) / 180;
      const a1 = at(ft, R['an' + k], 'an');
      const an = R['an' + k];
      mats['ft' + k] = boneMat(an, [an[0] + 0.3, an[1], an[2]], a1, [a1[0] + Math.sin(fa), a1[1] - Math.cos(fa), a1[2]], s, false);
    };
    side('F', J.sf, J.fe, J.fh, J.hf, J.fk, J.ff, J.ang.ff);
    side('B', J.sb, J.be, J.bh, J.hb, J.bk, J.bf, J.ang.bf);
    const nb = FF.Skins.BONES.length;
    const bones = new Float32Array(16 * nb);
    FF.Skins.BONES.forEach((b, i) => bones.set(mats[b], i * 16));
    const mesh = skinMesh(sk);
    const item = { mesh, m: M.mul(A, M.id()), col: [1, 1, 1], a: 1, shine: 14, emit: 0, bones, rim: sk.rim || null, sk };
    return { item, chest: [(hip3[0] + neck3[0]) / 2, (hip3[1] + neck3[1]) / 2, 0] };
  }

  function buildActor(f, p, opts) {
    const def = FF.Chars[f.id];
    const dm = def.dims;
    const c = Object.assign({}, def.colors, f.altColor ? def.alt : {}, f.colors || {});
    if (f.pump > 0) {
      // em 6 tons: cada tom de pele é uma malha do corpo esculpido (cache pequeno)
      const pq = Math.ceil(f.pump * 6) / 6;
      c.skin = FF.Anim.mixHex(c.skin, '#E0604A', pq * 0.45);
      c.skinShade = FF.Anim.mixHex(c.skinShade, '#A8352A', pq * 0.45);
    }
    const peles = def.build === 'cigarro' ? null : [c.skin, c.skinShade];
    const J = FF.Anim.solve(dm, p);
    const ground = f.airborne || f.state === 'juggle' || f.state === 'thrown' ? FF.Anim.standHeight(f.id) : J.low;
    const items = [];
    const A = opts.actor; // ator: espelho + giro 3/4
    const P3 = (q, z) => [q.x, ground - q.y, z || 0];
    // peças de objetos de cena e da cabeça: o render3d as desenha junto com um modelo animado
    // (objetos na mão; a cabeça traz o rosto, que muda com a expressão)
    let naMao = false, naCabeca = false;
    // vivo: o lutador da luta neste quadro (cabelo e cordões com física); rastros, retratos e o assar não
    const vivo = !!(opts && opts.vivo && FF.Balanco && f.frameCount != null);
    let pular = false; // corpo esculpido: as peças primitivas do corpo não entram (cabeça, acessórios e objetos sim)
    const put = (mesh, local, col, o) => {
      if (pular) return;
      items.push({ mesh, m: M.mul(A, local), col: hexRGB(col), a: (o && o.a) || 1, shine: o && o.shine != null ? o.shine : 18, emit: (o && o.emit) || 0, prop: naMao, rosto: naCabeca, pele: !!peles && (col === peles[0] || col === peles[1]) });
    };
    const ell = (v, sx, sy, sz, col, o, rot) => put(meshes.sphere, M.mul(M.mul(M.T(v[0], v[1], v[2]), rot || M.id()), M.S(sx, sy, sz)), col, o);
    // cápsula entre dois pontos
    const capsule = (a, b, r, col, o, zs) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 0.01;
      const ang = Math.atan2(dy, dx) - Math.PI / 2;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      put(meshes.cyl, M.mul(M.mul(M.T(mid[0], mid[1], mid[2]), M.Rz(ang)), M.S(r, len, r * (zs || 1))), col, o);
      ell(a, r, r, r * (zs || 1), col, o);
      ell(b, r, r, r * (zs || 1), col, o);
    };
    const tapered = (a, b, rBot, rTop, depth, col, o) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 0.01;
      const ang = Math.atan2(dy, dx) - Math.PI / 2;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      put(cyl(rTop / rBot), M.mul(M.mul(M.T(mid[0], mid[1], mid[2]), M.Rz(ang)), M.S(rBot, len, rBot * depth)), col, o);
      return { ang, len, mid };
    };
    // membro afunilado (coxa grossa → joelho, antebraço → pulso) com juntas redondas
    const limb = (a, b, rA, rB, col, o, zs) => {
      const z = zs || 1;
      const t = tapered(a, b, rA, rB, z, col, o);
      ell(a, rA, rA, rA * z, col, o);
      ell(b, rB, rB, rB * z, col, o);
      return t;
    };
    const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    // anel em volta de um segmento (barra da calça, punho da manga)
    const cuff = (p, ang, r, col, o) => put(meshes.torus, M.mul(M.mul(M.T(p[0], p[1], p[2]), M.Rz(ang)), M.mul(M.Rx(Math.PI / 2), M.S(r, r, r))), col, o);

    const props = (zA) => {
      naMao = true;
      objetos(zA);
      naMao = false;
    };
    const objetos = (zA) => {
      // objetos de cena
      if (FF.Anim.hasRacket(f)) {
        // raquete de tamboréu: aro grosso de madeira + face lisa, virada para o rival
        const rp = FF.Anim.racketPos(J);
        const v = P3(rp, zA);
        const R0 = M.mul(M.T(v[0], v[1], v[2]), M.mul(M.Rz(-rp.ang), M.Ry(0.95)));
        put(meshes.torus, M.mul(R0, M.S(46, 46, 64)), '#B8541F', { shine: 60 });
        put(meshes.ring, M.mul(R0, M.S(38, 38, 38)), '#8A3C14', { shine: 40 });
        put(meshes.sphere, M.mul(R0, M.S(41, 41, 3)), '#E9B98C', { shine: 30 });
      }
      if (f.prop === 'phone') {
        // celular na mão da frente, tela virada para o rosto
        const v = P3({ x: J.fh.x + 16, y: J.fh.y - 22 }, zA + 14);
        const R0 = M.mul(M.T(v[0], v[1], v[2]), M.Rz(-0.2));
        put(meshes.box, M.mul(R0, M.S(10, 50, 28)), '#15151C', { shine: 80 });
        put(meshes.box, M.mul(R0, M.mul(M.T(-6, 1, 0), M.S(2, 42, 22))), '#7FE0FF', { emit: 1 });
      } else if (f.prop === 'oreo') {
        // bolacha recheada na mão
        const v = P3({ x: J.fh.x + 10, y: J.fh.y - 14 }, zA + 12);
        const R0 = M.mul(M.mul(M.T(v[0], v[1], v[2]), M.Ry(0.5)), M.Rx(Math.PI / 2)); // face da bolacha virada para a câmera
        put(meshes.cyl, M.mul(R0, M.mul(M.T(0, 5, 0), M.S(22, 4.5, 22))), '#2A1B17', { shine: 30 });
        put(meshes.cyl, M.mul(R0, M.S(20, 3.6, 20)), '#F4EFE6', { shine: 20 });
        put(meshes.cyl, M.mul(R0, M.mul(M.T(0, -5, 0), M.S(22, 4.5, 22))), '#2A1B17', { shine: 30 });
      } else if (f.prop === 'laptop') {
        const m = { x: (J.fh.x + J.bh.x) / 2 + 12, y: (J.fh.y + J.bh.y) / 2 + 4 };
        const v = P3(m, 0);
        put(meshes.box, M.mul(M.T(v[0], v[1], v[2]), M.S(90, 8, 60)), '#2A2F45', { shine: 60 });
        put(meshes.box, M.mul(M.mul(M.T(v[0] - 20, v[1] + 30, v[2]), M.Rz(-0.35)), M.S(6, 62, 60)), '#4DF3E8', { emit: 0.8 });
      } else if (f.prop === 'box') {
        const v = P3({ x: J.fh.x + 6, y: J.fh.y - 16 }, zA);
        put(meshes.box, M.mul(M.T(v[0], v[1], v[2]), M.S(56, 38, 26)), '#F3F6FF', { shine: 20 });
        put(meshes.box, M.mul(M.T(v[0], v[1] + 14, v[2]), M.S(58, 12, 28)), '#E8323C', { shine: 20 });
      }
    };
    // ---- Marcus enrolado como bola ----
    if (f.ballR > 24) {
      const R = f.ballR;
      const rot = M.Rz(-(f.rollAng || 0));
      const ctr = M.T(0, R, 0);
      put(meshes.sphere, M.mul(M.mul(ctr, rot), M.S(R, R, R)), c.main, { shine: 10 });
      put(meshes.half, M.mul(M.mul(M.mul(ctr, rot), M.Rz(Math.PI * 0.6)), M.S(R * 1.02, R * 1.02, R * 1.02)), c.pants, { shine: 8 });
      put(meshes.torus, M.mul(M.mul(ctr, rot), M.mul(M.Rx(Math.PI / 2), M.S(R * 0.62, R * 0.62, R * 0.9))), c.skin);
      const hp = M.mul(M.mul(ctr, rot), M.T(R * 0.55, R * 0.5, R * 0.3));
      put(meshes.sphere, M.mul(hp, M.S(R * 0.34, R * 0.36, R * 0.34)), c.skin, { shine: 40 });
      put(meshes.ring, M.mul(hp, M.mul(M.T(R * 0.28, R * 0.05, R * 0.12), M.mul(M.Ry(Math.PI / 2), M.S(R * 0.1, R * 0.1, R * 0.1)))), '#15151C');
      return { items, J: Object.assign(J, { ground: 0, head: { x: 0, y: -2 * R } }), ground: 0, ball: true };
    }

    // ---- skin 3D (.glb) presa ao esqueleto ----
    const sk = c.model3d && FF.Skins ? FF.Skins.get(c.model3d) : null;
    if (sk) {
      try {
        const out = buildSkinned(sk, f, J, P3, dm, A, ground);
        items.push(out.item);
        props(dm.chest * 0.32);
        return { items, J: Object.assign(J, { ground }), ground, chest: out.chest, chestR: dm.chest / 2, tDepth: 0.62, badge: null, skinned: true };
      } catch (err) {
        if (!sk.warned) console.warn('skin 3D falhou, usando o modelo padrão', err);
        sk.warned = true;
        items.length = 0;
      }
    }

    if (def.build === 'cigarro') return cigarro();

    // ---- Cigarrão: um cigarro inteiro como lutador (papel, filtro, ponta em brasa) ----
    function cigarro() {
      const r = dm.head * 1.3; // cabeça maior que a dos humanos: é o toco do cigarro
      const [uw, fw, tw, sw] = dm.limbW;
      const zA = dm.chest * 0.32, zL = dm.hipW * 0.42;
      const PAPEL = c.main, PAPEL2 = c.shade, QUEIMADO = c.skinShade, CINZA = '#3A302B';
      const BRASA = c.accent, FILTRO = c.filter || c.pants, FILTRO2 = c.filterShade || c.pantsShade;
      const t = f.frameCount || 0;
      const pulso = 0.75 + Math.sin(t * 0.21) * 0.15 + Math.sin(t * 0.53) * 0.1; // a brasa respira
      // segmento de papel: cilindro com as pontas chamuscadas (anéis escuros)
      const seg = (a, b, rr, col) => {
        const sgm = tapered(a, b, rr, rr * 0.96, 1, col, { shine: 14 });
        cuff(lerp3(a, b, 0.06), sgm.ang, rr * 1.0, QUEIMADO, { shine: 4 });
        cuff(lerp3(a, b, 0.94), sgm.ang, rr * 0.97, QUEIMADO, { shine: 4 });
        return sgm;
      };
      // junta: bolinha de papel queimado (dá a cara de boneco articulado)
      const junta = (v, rr) => ell(v, rr, rr, rr, QUEIMADO, { shine: 8 });
      // punho: bola de cinza com brasa acesa nas frestas
      const punho = (v, rr) => {
        rr *= 1.45;
        ell(v, rr * 1.0, rr * 1.0, rr * 1.0, CINZA, { shine: 6 });
        for (let i = 0; i < 6; i++) {
          const a = i * 2.1 + 0.4, b = i * 1.3;
          ell([v[0] + Math.cos(a) * rr * 0.95, v[1] + Math.sin(a) * rr * 0.95, v[2] + Math.sin(b) * rr * 0.6], rr * 0.32, rr * 0.32, rr * 0.32, BRASA, { emit: pulso, shine: 2 });
        }
      };
      const perna = (h, k, ft, ang, z, col) => {
        const H3 = P3(h, z), K3 = P3(k, z), F3 = P3(ft, z);
        seg(H3, K3, (tw / 2) * 0.92, col);
        junta(K3, (sw / 2) * 0.86);
        seg(K3, F3, (sw / 2) * 0.84, col);
        // pé: meia cúpula de papel (o "toco" do cigarro), ponta chamuscada
        const fa = ((ang + 90) * Math.PI) / 180;
        const dx3 = Math.sin(fa), dy3 = -Math.cos(fa);
        const base = M.mul(M.T(F3[0] + dx3 * 10, F3[1] - sw * 0.2, z), M.Rz(Math.atan2(dy3, dx3)));
        put(meshes.half, M.mul(base, M.S(sw * 0.95, sw * 0.7, sw * 0.8)), col, { shine: 14 });
        put(meshes.torus, M.mul(base, M.mul(M.Rx(Math.PI / 2), M.S(sw * 0.86, sw * 0.86, sw * 0.5))), QUEIMADO, { shine: 4 });
      };
      const braco = (sh, e, h, z, col) => {
        const S3 = P3(sh, z), E3 = P3(e, z), H3 = P3(h, z);
        junta(S3, (uw / 2) * 0.95);
        seg(S3, E3, (uw / 2) * 0.88, col);
        junta(E3, (fw / 2) * 0.86);
        seg(E3, H3, (fw / 2) * 0.82, col);
        punho(H3, (fw / 2) * 0.95);
      };
      perna(J.hb, J.bk, J.bf, J.ang.bf, -zL, c.pantsShade);
      braco(J.sb, J.be, J.bh, -zA, PAPEL2);
      // tronco: o corpo do cigarro, com o filtro laranja pintadinho embaixo
      const hip3 = P3(J.hip, 0), neck3 = P3(J.neck, 0);
      const R = (dm.chest / 2) * 0.82;
      const T0 = tapered(hip3, neck3, R, R, 1, PAPEL, { shine: 16 });
      const at = (k) => lerp3(hip3, neck3, k);
      const filtroTopo = at(0.34);
      tapered(lerp3(hip3, neck3, -0.06), filtroTopo, R * 1.03, R * 1.03, 1, FILTRO, { shine: 22 });
      cuff(filtroTopo, T0.ang, R * 1.03, FILTRO2, { shine: 10 });
      // pintinhas do filtro (o desenho da cortiça)
      for (let i = 0; i < 14; i++) {
        const k = 0.02 + ((i * 0.37) % 1) * 0.28, a = i * 2.4;
        const p0 = at(k);
        if (Math.cos(a) < -0.2) continue; // só do lado que aparece
        const nx = Math.cos(T0.ang), ny = Math.sin(T0.ang); // frente do tronco, como no along()
        ell([p0[0] + nx * Math.cos(a) * R * 1.0, p0[1] + ny * Math.cos(a) * R * 1.0, p0[2] + Math.sin(a) * R * 1.0], 4, 4, 4, '#F6C489', { shine: 10 });
      }
      cuff(at(0.97), T0.ang, R * 0.98, QUEIMADO, { shine: 4 });
      perna(J.hf, J.fk, J.ff, J.ang.ff, zL, c.pants);

      // ---- cabeça: um toco de cigarro com a ponta acesa ----
      const headC = P3(J.head, 0);
      const hang = (J.ang.sp - (J.ang.head || 0) * 0.5 - 180) * (Math.PI / 180);
      const HM = M.mul(M.mul(M.T(headC[0], headC[1], 0), M.Rz(-hang)), M.T(0, (r - dm.head) * 1.1, 0)); // cabeça maior sobe para não afundar no corpo
      const hp = (x, y, z) => [x * r, y * r, z * r];
      const hput = (mesh, local, col, o) => {
        naCabeca = true;
        put(mesh, M.mul(HM, local), col, o);
        naCabeca = false;
      };
      const hell = (v, sx, sy, sz, col, o, rot) => hput(meshes.sphere, M.mul(M.mul(M.T(...hp(...v)), rot || M.id()), M.S(sx * r, sy * r, sz * r)), col, o);
      const hbox = (v, sx, sy, sz, col, o, rot) => hput(meshes.box, M.mul(M.mul(M.T(...hp(...v)), rot || M.id()), M.S(sx * r, sy * r, sz * r)), col, o);
      const hcyl = (v, rr, h, col, o) => hput(meshes.cyl, M.mul(M.T(...hp(...v)), M.S(rr * r, h * r, rr * r)), col, o);
      hcyl([0, -0.1, 0], 0.8, 2.3, PAPEL, { shine: 16 }); // o toco
      hcyl([0, 1.0, 0], 0.82, 0.22, QUEIMADO, { shine: 4 }); // papel queimando na borda
      hcyl([0, 1.12, 0], 0.7, 0.12, CINZA, { shine: 2 }); // cinza
      // brasa no topo: pedrinhas acesas que pulsam
      for (let i = 0; i < 11; i++) {
        const a = i * 2.39, d = i === 0 ? 0 : 0.24 + (i % 3) * 0.16;
        const s0 = 0.2 + ((i * 7) % 5) * 0.03;
        hell([Math.cos(a) * d, 1.2 + (i % 2) * 0.06, Math.sin(a) * d], s0, s0 * 0.8, s0, i % 3 ? BRASA : '#FFD36A', { emit: pulso * (i % 3 ? 0.9 : 1), shine: 2 });
      }
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + 0.3;
        hell([Math.cos(a) * 0.64, 1.18, Math.sin(a) * 0.64], 0.16, 0.12, 0.16, CINZA, { shine: 2 });
      }
      cuff(P3(J.neck, 0), hang, r * 0.9, QUEIMADO, { shine: 4 }); // junta da cabeça
      // olhos de brasa, bravos (sobrancelha queimada em V)
      const face = f.face || 'normal';
      const fechado = face === 'sleep' || face === 'hurt';
      for (const z of [0.36, -0.36]) {
        if (fechado) hbox([0.8, 0.25, z], 0.05, 0.05, 0.26, CINZA);
        else {
          hell([0.74, 0.25, z], 0.13, face === 'shock' ? 0.24 : 0.17, 0.24, '#FF8A1E', { emit: 1, shine: 2 });
          hell([0.81, 0.25, z], 0.07, 0.1, 0.12, '#FFF3C4', { emit: 1, shine: 2 });
        }
        hbox([0.79, 0.5, z], 0.07, 0.07, 0.36, QUEIMADO, null, M.Rx(z > 0 ? 0.4 : -0.4));
      }
      // cigarrinho na boca (o cigarro fumando um cigarro), com a ponta acesa
      const cig = M.mul(M.T(...hp(0.8, -0.32, 0.12)), M.Rz(-Math.PI / 2 - 0.15));
      hput(meshes.cyl, M.mul(cig, M.mul(M.T(0, 0.28 * r, 0), M.S(0.1 * r, 0.56 * r, 0.1 * r))), PAPEL, { shine: 10 });
      hput(meshes.cyl, M.mul(cig, M.mul(M.T(0, 0.04 * r, 0), M.S(0.105 * r, 0.12 * r, 0.105 * r))), FILTRO, { shine: 14 });
      hput(meshes.sphere, M.mul(cig, M.mul(M.T(0, 0.58 * r, 0), M.S(0.11 * r, 0.08 * r, 0.11 * r))), face === 'drag' ? '#FFE16A' : BRASA, { emit: face === 'drag' ? 1 : pulso });
      if (face === 'shout' || face === 'hurt' || face === 'shock') hell([0.8, -0.55, -0.15], 0.06, 0.1, 0.18, '#2A1810');

      braco(J.sf, J.fe, J.fh, zA, PAPEL);
      props(zA);
      return { items, J: Object.assign(J, { ground }), ground, chest: at(0.55), chestR: R, tDepth: 1, badge: null };
    }

    const r = dm.head;
    const [uw, fw, tw, sw] = dm.limbW;
    const isM = def.build === 'muscle';
    const pump = 1 + (f.pump || 0) * 0.3;
    const zA = dm.chest * 0.32;
    const zL = dm.hipW * 0.42;
    const sleeveUpper = isM ? c.skin : c.main;
    const sleeveUpperBack = isM ? c.skinShade : c.shade;
    const foreFront = isM || def.sleeves !== 'long' ? c.skin : c.main;
    const foreBack = isM || def.sleeves !== 'long' ? c.skinShade : c.shade;

    // corpo esculpido (malha contínua presa ao esqueleto): substitui pernas, braços, tronco e pescoço
    const corpo = FF.Escultura && !FF.Escultura.off && !opts.primitivas ? FF.Escultura.get(f.id, c) : null;
    if (corpo) items.push(buildSkinned(corpo, f, J, P3, dm, A, ground).item);

    // pernas
    const leg = (h, k, ft, ang, z, colP, hemCol) => {
      const H3 = P3(h, z), K3 = P3(k, z), F3 = P3(ft, z);
      limb(H3, K3, (tw / 2) * 1.08, (sw / 2) * 0.96, colP, { shine: 6 });
      const sh = limb(K3, F3, (sw / 2) * 0.96, (sw / 2) * 0.74, colP, { shine: 6 });
      // barra da calça sobre o tênis
      cuff(lerp3(K3, F3, 0.9), sh.ang, (sw / 2) * 0.86, hemCol, { shine: 4 });
      // tênis orientado pelo pé
      const fa = ((ang + 90) * Math.PI) / 180;
      const len = isM ? 50 : 42;
      const dx3 = Math.sin(fa), dy3 = -Math.cos(fa);
      const f3 = P3(ft, z);
      const base = M.mul(M.T(f3[0] + dx3 * len * 0.3, f3[1] + dy3 * len * 0.3, z), M.Rz(Math.atan2(dy3, dx3)));
      put(meshes.box, M.mul(base, M.S(len, sw * 0.62, sw * 0.95)), c.shoe, { shine: 30 });
      put(meshes.box, M.mul(M.mul(base, M.T(0, -sw * 0.32, 0)), M.S(len * 1.04, 5, sw)), c.shoeAccent, { shine: 4 });
      // bico arredondado, calcanhar e cadarço
      put(meshes.sphere, M.mul(M.mul(base, M.T(len * 0.48, -sw * 0.04, 0)), M.S(len * 0.24, sw * 0.33, sw * 0.5)), c.shoe, { shine: 30 });
      put(meshes.sphere, M.mul(M.mul(base, M.T(-len * 0.46, 0, 0)), M.S(len * 0.14, sw * 0.32, sw * 0.47)), c.shoe, { shine: 30 });
      put(meshes.box, M.mul(M.mul(base, M.T(len * 0.06, sw * 0.31, 0)), M.S(len * 0.46, 3, sw * 0.42)), '#F3F6FF', { shine: 8 });
    };
    pular = !!corpo;
    leg(J.hb, J.bk, J.bf, J.ang.bf, -zL, c.pantsShade, FF.Anim.mixHex(c.pantsShade, '#000000', 0.25));
    // braço de trás
    const arm = (s, e, h, z, upCol, foreCol, handCol, cuffCol) => {
      const k = isM ? pump : 1;
      const S3 = P3(s, z), E3 = P3(e, z), H3 = P3(h, z);
      const ru = (uw / 2) * k, rf = (fw / 2) * k;
      const up = limb(S3, E3, ru * 1.06, rf * 1.04, upCol, { shine: isM ? 26 : 8 });
      const fo = limb(E3, H3, rf * 1.04, rf * 0.76, foreCol, { shine: isM ? 26 : 8 });
      if (isM) {
        // munhequeira
        tapered(lerp3(E3, H3, 0.74), H3, rf * 0.98, rf * 0.9, 1, c.accent, { shine: 40 });
      } else if (def.sleeves === 'long') cuff(lerp3(E3, H3, 0.84), fo.ang, rf * 0.86, cuffCol, { shine: 6 });
      else cuff(lerp3(S3, E3, 0.72), up.ang, ru * 1.08, cuffCol, { shine: 6 });
      // punho fechado: palma, nós dos dedos e polegar, alinhados ao antebraço
      const FM = M.mul(M.T(H3[0] + Math.cos(fo.ang + Math.PI / 2) * rf * 0.55, H3[1] + Math.sin(fo.ang + Math.PI / 2) * rf * 0.55, H3[2]), M.Rz(fo.ang));
      const side = z >= 0 ? 1 : -1;
      put(meshes.sphere, M.mul(FM, M.S(rf * 1.02, rf * 1.12, rf * 0.96)), handCol, { shine: 20 });
      put(meshes.sphere, M.mul(FM, M.mul(M.T(0, rf * 0.72, 0), M.S(rf * 0.98, rf * 0.5, rf * 0.92))), handCol, { shine: 28 });
      put(meshes.sphere, M.mul(FM, M.mul(M.T(rf * 0.5, rf * 0.15, side * rf * 0.62), M.S(rf * 0.32, rf * 0.46, rf * 0.32))), handCol, { shine: 20 });
    };
    arm(J.sb, J.be, J.bh, -zA, sleeveUpperBack, foreBack, c.skinShade, FF.Anim.mixHex(c.shade, '#000000', 0.25));
    // quadril
    ell(P3(J.hip, 0), dm.hipW * 0.62 + tw * 0.2, tw * 0.55, dm.hipW * 0.5 + tw * 0.3, c.pants, { shine: 6 });
    // tronco
    const tDepth = isM ? 0.72 : def.build === 'chubby' ? 0.85 : 0.62;
    const hip3 = P3(J.hip, 0), neck3 = P3(J.neck, 0);
    const chestR = (dm.chest / 2) * (isM ? 1 + (f.pump || 0) * 0.12 : 1);
    const T0 = tapered(hip3, neck3, dm.waist / 2, chestR, tDepth, isM ? c.skin : c.main, { shine: isM ? 26 : 8 });
    const along = (k, fwd) => {
      // ponto ao longo do tronco (k = 0 quadril → 1 pescoço), deslocado para frente
      const x = hip3[0] + (neck3[0] - hip3[0]) * k, y = hip3[1] + (neck3[1] - hip3[1]) * k;
      const nx = Math.cos(T0.ang), ny = Math.sin(T0.ang);
      return [x + nx * (fwd || 0), y + ny * (fwd || 0), 0];
    };
    if (isM) {
      // regata vermelha sobre o peitoral + cinto
      const top = along(0.82);
      const topR = (dm.waist / 2 + (chestR - dm.waist / 2) * 0.82) * 1.04;
      tapered(hip3, top, (dm.waist / 2) * 1.05, topR, tDepth * 1.05, c.main, { shine: 8 });
      const b0 = along(0.0), b1 = along(0.16);
      tapered(b0, b1, (dm.waist / 2) * 1.08, (dm.waist / 2) * 1.08, tDepth * 1.06, '#6B4226', { shine: 10 });
      ell(along(0.08, dm.waist / 2 * 1.05), 8, 8, 6, c.accent, { shine: 60 });
    }
    if (!isM) {
      // barra da camisa (faixa mais escura sobre o cós)
      tapered(along(0.0), along(0.09), (dm.waist / 2) * 1.07, (dm.waist / 2) * 1.07, tDepth * 1.07, c.shade, { shine: 6 });
    } else {
      // peitoral e trapézio aparecendo acima da regata
      for (const zz of [1, -1]) {
        const pc = along(0.8, chestR * 0.42);
        ell([pc[0], pc[1], zz * chestR * tDepth * 0.42], chestR * 0.52, chestR * 0.36, chestR * tDepth * 0.5, c.skin, { shine: 30 });
      }
      ell(along(0.97, -chestR * 0.1), chestR * 0.7, chestR * 0.3, chestR * tDepth * 0.9, c.skin, { shine: 26 });
    }
    // ombros arredondados no topo do tronco (tira a cara de "caixa")
    ell(along(0.93), chestR * 1.02, Math.max(20, chestR * 0.42), chestR * tDepth * 1.0, isM ? c.skin : c.main, { shine: isM ? 26 : 8 });
    ell(along(0.04), (dm.waist / 2) * 1.0, 16, (dm.waist / 2) * tDepth, isM ? c.skin : c.main, { shine: 8 });
    // ombros
    ell(P3(J.sf, zA * 0.9), (uw / 2) * 1.15 * (isM ? pump : 1), (uw / 2) * 1.1 * (isM ? pump : 1), (uw / 2) * 1.1, sleeveUpper, { shine: isM ? 26 : 8 });
    ell(P3(J.sb, -zA * 0.9), (uw / 2) * 1.1 * (isM ? pump : 1), (uw / 2) * 1.05 * (isM ? pump : 1), (uw / 2) * 1.05, sleeveUpperBack, { shine: 8 });
    // pescoço
    const headC = P3(J.head, 0);
    const neckR = { andinho: 9, marcelao: 19, jailson: 8, cigarrao: 12, marcus: 12, tom: 10, rodolfo: 14, ed: 12, lucas: 11 }[f.id] || 10;
    capsule(neck3, [headC[0] + (neck3[0] - headC[0]) * 0.4, headC[1] + (neck3[1] - headC[1]) * 0.4, 0], neckR, c.skin, { shine: 16 });
    pular = false;
    // corpo esculpido: os enfeites colados no tronco vão até a superfície dele (perfil medido na escultura),
    // não às medidas do tronco de primitivas. sup(k, z): quanto a superfície vai para a frente na altura k,
    // a z do meio; null sem o corpo esculpido.
    const perf = corpo && corpo.perfil;
    const lePerf = (arr, k) => {
      const n = arr.length - 1, x = Math.max(0, Math.min(n, k * n)), i = Math.min(n - 1, Math.floor(x)), t = x - i;
      return arr[i] + (arr[i + 1] - arr[i]) * t;
    };
    const sup = (k, z) => {
      if (!perf) return null;
      const fw = lePerf(perf.frente, k), sd = Math.max(1, lePerf(perf.lado, k));
      const q = Math.min(0.95, Math.abs(z || 0) / sd);
      return fw * Math.sqrt(1 - q * q);
    };
    const larg = (k) => (perf ? lePerf(perf.lado, k) : 0);
    if (corpo && isM) ell(along(0.08, sup(0.08, 0) + 2), 8, 8, 6, c.accent, { shine: 60 }); // fivela do cinto
    // acessórios do tronco
    if (f.id === 'andinho') {
      // capuz e fone dourado no pescoço
      put(meshes.torus, M.mul(M.mul(M.T(neck3[0] - 10, neck3[1] - 6, -6), M.Rx(Math.PI / 2)), M.S(24, 24, 40)), c.shade, { shine: 6 });
      put(meshes.torus, M.mul(M.mul(M.T(neck3[0] + 2, neck3[1] - 4, 0), M.Rx(Math.PI / 2 + 0.3)), M.S(16, 16, 16)), c.accent, { shine: 70 });
      if (vivo) {
        // cordões do capuz (Verlet), com a ponteira mais escura
        const fr = along(0.75, chestR * (corpo ? 1.02 : 0.86))[0];
        for (const zz of [1, -1]) {
          const pts = FF.Balanco.corda(f, 'capuz' + zz, [neck3[0] + 9, neck3[1] - 12, zz * 7], 4, 8, fr);
          for (let i = 1; i < pts.length; i++) capsule(pts[i - 1], pts[i], 1.7, c.light || '#FFFFFF', { shine: 10 });
          const t = pts[pts.length - 1];
          capsule([t[0], t[1], t[2]], [t[0], t[1] - 4, t[2]], 2.1, c.shade, { shine: 20 });
        }
      }
    }
    if (f.id === 'jailson' || f.id === 'cigarrao' || f.id === 'rodolfo' || f.id === 'marcus' || f.id === 'lucas') {
      // gola careca da camiseta
      put(meshes.torus, M.mul(M.mul(M.T(neck3[0], neck3[1] - 2, 0), M.Rx(Math.PI / 2 + 0.2)), M.S(neckR + 5, neckR + 5, (neckR + 5) * 1.3)), c.shade, { shine: 6 });
    }
    if (f.id === 'ed') {
      // cordão azul do crachá
      const bp = along(0.5, chestR * tDepth * 0.2);
      const a0 = corpo && vivo ? [bp[0] + chestR * 0.96, neck3[1] - 12, chestR * tDepth * 0.42] : [neck3[0] + 4, neck3[1] - 6, chestR * tDepth * 0.42], a1 = [bp[0] + chestR * 0.8, bp[1] + 14, chestR * tDepth * 0.52];
      if (vivo) {
        // cordão de verdade (Verlet): balança com o corpo e o crachá vai na ponta, sem entrar no peito
        const n = 5, elo = Math.max(5, Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) / (n - 1));
        const pts = FF.Balanco.corda(f, 'cracha', a0, n, elo, bp[0] + chestR * (corpo ? 1.0 : 0.76));
        for (let i = 1; i < n; i++) capsule(pts[i - 1], [pts[i][0], pts[i][1], a1[2]], 2.2, c.accent);
        const b = pts[n - 1], u = pts[n - 2], ang = Math.atan2(b[0] - u[0], u[1] - b[1]);
        put(meshes.box, M.mul(M.mul(M.T(b[0], b[1] - 14, chestR * tDepth * 0.55), M.Rz(-ang * 0.6)), M.S(5, 28, 22)), '#F3F6FF', { shine: 10 });
      } else {
        capsule(a0, a1, 2.2, c.accent);
        put(meshes.box, M.mul(M.T(bp[0] + chestR * 0.82, bp[1], chestR * tDepth * 0.55), M.S(5, 28, 22)), '#F3F6FF', { shine: 10 });
      }
    }
    if (c.outfit === 'noel') {
      // cinto preto com fivela dourada e barra branca no fim do casaco
      const wr = dm.waist / 2;
      const bf = perf ? sup(0.1, 0) + 1.5 : wr * 1.06, bl = perf ? larg(0.1) + 1.5 : wr * tDepth * 1.08;
      ell(along(0.1), bf, 10, bl, '#17171C', { shine: 30 });
      const bk = along(0.1, perf ? bf : wr * 1.04);
      put(meshes.box, M.mul(M.T(bk[0], bk[1], 0), M.S(6, 24, 30)), '#E6B422', { shine: 90 });
      ell(along(0.0), wr * 1.1, 9, wr * tDepth * 1.12, '#F4F4F6', { shine: 4 });
    }
    if (c.outfit === 'pijama') {
      // bolinhas brancas no pijama
      for (const [k, zs] of [[0.28, -0.35], [0.5, 0.3], [0.72, -0.2], [0.4, 0.05], [0.62, -0.45], [0.2, 0.4]]) {
        const rk = dm.waist / 2 + (chestR - dm.waist / 2) * k;
        const zb = perf ? larg(k) * zs * 0.9 : rk * tDepth * zs;
        const b = along(k, perf ? sup(k, zb) - 1.5 : rk * 0.9);
        ell([b[0], b[1], b[2] + zb], 4.5, 4.5, 4.5, '#FFFFFF', { shine: 10 });
      }
    }
    if (c.outfit === 'verdao') {
      // gola e listra brancas da camisa verde
      put(meshes.torus, M.mul(M.mul(M.T(neck3[0], neck3[1] - 2, 0), M.Rx(Math.PI / 2 + 0.2)), M.S(neckR + 6, neckR + 6, (neckR + 6) * 1.3)), '#FFFFFF', { shine: 6 });
      ell(along(0.7), chestR * 1.01, 6, chestR * tDepth * 1.02, '#FFFFFF', { shine: 6 });
    }
    if (f.id === 'lucas') {
      // correntinha prata com plaquinha no peito
      const bp = along(0.6, chestR * tDepth * 0.2);
      const cz = chestR * tDepth * 0.5;
      const ch = c.chain || '#D7DBE3';
      const fl = perf ? sup(0.6, cz) + 1.5 - chestR * tDepth * 0.2 : chestR * 0.82;
      const fn = perf ? sup(0.95, cz * 0.7) * 0.7 : 8;
      capsule([neck3[0] - 4, neck3[1] - 6, cz * 0.7], [bp[0] + fl, bp[1] + 4, cz], 1.6, ch, { shine: 90 });
      capsule([neck3[0] + fn, neck3[1] - 4, cz * 0.7], [bp[0] + fl, bp[1] + 4, cz], 1.6, ch, { shine: 90 });
      put(meshes.box, M.mul(M.T(bp[0] + fl + 1.5, bp[1] - 6, cz + 1), M.S(3, 12, 8)), ch, { shine: 90 });
    }
    if (f.id === 'tom' || f.id === 'ed') {
      // gola da camisa social + botões
      put(meshes.torus, M.mul(M.mul(M.T(neck3[0], neck3[1] - 4, 0), M.Rx(Math.PI / 2 + 0.25)), M.S(13, 13, 22)), c.light, { shine: 20 });
      for (const k of [0.22, 0.42, 0.62, 0.8]) {
        const rk = dm.waist / 2 + (chestR - dm.waist / 2) * k;
        const b = along(k, rk * 0.97);
        ell(b, 3.5, 3.5, 3.5, '#F3F6FF', { shine: 60 });
      }
    }
    if (f.id === 'jailson') {
      const bp = along(0.58, chestR * tDepth * 0.2);
      const zc = chestR * tDepth * 0.5, fj = perf ? sup(0.58, zc) + 3 - chestR * tDepth * 0.2 : chestR * 0.75;
      put(meshes.box, M.mul(M.T(bp[0] + fj, bp[1], zc), M.S(6, 26, 24)), '#F3F6FF', { shine: 10 });
      capsule([neck3[0] + (perf ? sup(0.95, chestR * tDepth * 0.4) * 0.6 : 6), neck3[1] - 4, chestR * tDepth * 0.4], [bp[0] + fj - 3, bp[1] + 12, zc], 2, '#E8323C');
    }
    // perna da frente
    pular = !!corpo;
    leg(J.hf, J.fk, J.ff, J.ang.ff, zL, c.pants, c.pantsShade);
    pular = false;

    // ---- cabeça ----
    const hang = (J.ang.sp - (J.ang.head || 0) * 0.5 - 180) * (Math.PI / 180);
    const HM = M.mul(M.T(headC[0], headC[1], 0), M.Rz(-hang));
    const hp = (x, y, z) => [x * r, y * r, z * r];
    const hput = (mesh, local, col, o) => {
      naCabeca = true;
      put(mesh, M.mul(HM, local), col, o);
      naCabeca = false;
    };
    // cabelo de cima balança (mola presa à cabeça); barba e costeletas ficam
    let cab = vivo ? FF.Balanco.cabelo(f, headC[0], headC[1]) : null;
    if (cab && !(Number.isFinite(cab[0]) && Number.isFinite(cab[1]))) cab = null; // nunca some com o cabelo
    const sobe = (v, col) => {
      if (!cab || col !== c.hair || v[1] < 0.2) return v;
      const w = Math.min(1, (v[1] - 0.2) / 0.7) / r;
      return [v[0] + cab[0] * w, v[1] + cab[1] * w, v[2]];
    };
    const hell = (v, sx, sy, sz, col, o, rot) => hput(meshes.sphere, M.mul(M.mul(M.T(...hp(...sobe(v, col))), rot || M.id()), M.S(sx * r, sy * r, sz * r)), col, o);
    const hbox = (v, sx, sy, sz, col, o, rot) => hput(meshes.box, M.mul(M.mul(M.T(...hp(...v)), rot || M.id()), M.S(sx * r, sy * r, sz * r)), col, o);
    const skull = { marcelao: [1.0, 1.04, 0.98], jailson: [0.98, 1.06, 0.96], marcus: [1.0, 1.04, 0.98], rodolfo: [1.0, 1.04, 0.98] }[f.id] || [0.95, 1.05, 0.92];
    hell([0, 0, 0], ...skull, c.skin, { shine: f.id === 'cigarrao' || f.id === 'marcus' || f.id === 'jailson' ? 55 : 22 });
    if (f.id === 'marcelao') hell([0.32, -0.5, 0], 0.62, 0.48, 0.82, c.skin, { shine: 18 });
    // orelhas
    const earS = f.id === 'jailson' ? 0.3 : 0.22;
    hell([-0.08, 0.02, 0.9], earS * 0.6, earS, earS * 0.5, c.skinShade);
    hell([-0.08, 0.02, -0.9], earS * 0.6, earS, earS * 0.5, c.skinShade);
    // queixo e maxilar (o rosto deixa de ser uma bola)
    if (f.id !== 'marcelao') hell([0.3, -0.46, 0], 0.62, 0.44, 0.8, c.skin, { shine: 18 });
    // nariz: ponte + ponta
    hell([0.9, 0.0, 0], 0.1, 0.22, 0.1, c.skin, { shine: 22 });
    hell([0.95, -0.08, 0], 0.18, 0.2, 0.16, c.skinShade, { shine: 20 });
    // olhos
    const face = f.face || 'normal';
    const closed = face === 'sleep' || face === 'hurt';
    for (const z of [0.38, -0.38]) {
      if (closed) hbox([0.86, 0.12, z], 0.05, 0.04, 0.22, '#1A1033');
      else {
        hell([0.8, 0.12, z], 0.12, face === 'shock' ? 0.19 : 0.155, 0.16, '#F7F7FB', { shine: 60 });
        if (def.eyeColor) hell([0.87, 0.12, z * 1.01], 0.07, 0.1, 0.105, def.eyeColor, { shine: 80 });
        hell([0.9, 0.12, z * 1.02], def.eyeColor ? 0.045 : 0.065, def.eyeColor ? 0.055 : 0.088, def.eyeColor ? 0.055 : 0.088, '#1A1033', { shine: 80 });
        hell([0.95, 0.17, z * 1.0 + 0.025], 0.025, 0.03, 0.03, '#FFFFFF', { emit: 1 });
        // pálpebra superior: dá expressão (franze na raiva, abre no susto)
        const lid = face === 'shout' || face === 'smug' ? 0.32 * (z > 0 ? 1 : -1) : 0;
        if (face !== 'shock') hbox([0.84, 0.27, z], 0.08, 0.05, 0.34, c.skinShade, null, M.Rx(lid));
      }
    }
    // boca
    if (face === 'shout' || face === 'hurt' || face === 'yawn' || face === 'shock') hell([0.84, -0.5, 0], 0.1, face === 'yawn' ? 0.2 : 0.13, 0.2, '#5A1020');
    else {
      hbox([0.88, -0.5, 0], 0.04, 0.04, 0.34, '#3A1A1A');
      hell([0.86, -0.6, 0], 0.07, 0.05, 0.22, c.skinShade, { shine: 30 });
    }
    // sobrancelhas
    const browCol = f.id === 'cigarrao' ? '#F3F6FF' : c.hair;
    const browH = f.id === 'marcelao' ? 0.1 : 0.06;
    for (const z of [0.38, -0.38]) hbox([0.84, 0.42, z], 0.1, browH * 1.15, 0.32, browCol, null, M.Rz(f.id === 'marcelao' ? -0.25 : 0.05));

    if (f.id === 'andinho') {
      hell([-0.12, 0.38, 0], 0.92, 0.68, 0.94, c.hair, { shine: 30 });
      [[-0.2, 0.95, 0.2], [0.15, 0.98, -0.1], [0.45, 0.85, 0.25], [-0.5, 0.78, -0.25]].forEach((v, i) => hell(v, 0.2, 0.34, 0.2, c.hair, { shine: 30 }, M.Rz(-0.3 - i * 0.12)));
      // óculos retangulares
      for (const z of [0.38, -0.38]) hput(meshes.ring, M.mul(M.T(...hp(0.96, 0.12, z)), M.mul(M.Ry(Math.PI / 2), M.S(0.28 * r, 0.2 * r, 0.2 * r))), '#15151C', { shine: 80 });
      hbox([0.98, 0.14, 0], 0.04, 0.04, 0.3, '#15151C');
      for (const z of [0.62, -0.62]) hbox([0.45, 0.16, z * 1.05], 0.9, 0.04, 0.04, '#15151C');
      hell([0.72, -0.8, 0], 0.22, 0.24, 0.26, c.hair, { shine: 10 });
    } else if (f.id === 'marcelao') {
      hell([-0.05, 0.5, 0], 1.0, 0.56, 1.0, c.hair, { shine: 40 });
      [[0.3, 0.85, 0.5], [-0.2, 0.9, 0.6], [0.1, 0.95, -0.5], [-0.45, 0.75, 0.3]].forEach((v) => hell(v, 0.16, 0.06, 0.16, '#A8AEB8', { shine: 40 }));
    } else if (f.id === 'jailson') {
      hell([-0.42, -0.05, 0], 0.62, 0.55, 0.98, c.hair, { shine: 20 });
      hell([0.7, -0.84, 0], 0.22, 0.24, 0.26, c.hair, { shine: 10 });
      hell([0.1, 1.0, 0.1], 0.04, 0.16, 0.04, c.hair, null, M.Rz(0.5));
    } else if (f.id === 'cigarrao') {
      // barba de fumaça (esferas translúcidas que se movem)
      const t = f.frameCount || 0;
      const strong = f.state === 'super' && def.super === 'fumada';
      const n = strong ? 16 : 11;
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1);
        const ang2 = -0.6 + k * 2.4;
        const x = 0.2 + Math.cos(ang2) * 0.55 + Math.sin(t * 0.08 + i) * 0.04;
        const y = -0.55 - Math.sin(k * Math.PI) * 0.35 - (strong ? k * 0.25 : 0);
        const z = Math.sin(ang2 * 1.7) * 0.7;
        const s = (0.22 + Math.sin(k * Math.PI) * 0.1) * (strong ? 1.3 : 1) * (1 + Math.sin(t * 0.12 + i * 1.7) * 0.08);
        hell([x, y, z], s, s, s, i % 2 ? '#F3F6FF' : '#DDE2EE', { a: 0.85, shine: 4, emit: 0.6 });
      }
      // cigarro + brasa
      const cig = M.mul(M.T(...hp(0.95, -0.45, 0.28)), M.Rz(-Math.PI / 2 - 0.2));
      hput(meshes.cyl, M.mul(cig, M.mul(M.T(0, 0.35 * r, 0), M.S(0.07 * r, 0.7 * r, 0.07 * r))), '#F3F6FF', { shine: 10 });
      hput(meshes.sphere, M.mul(cig, M.mul(M.T(0, 0.72 * r, 0), M.S(0.09 * r, 0.09 * r, 0.09 * r))), face === 'drag' ? '#FFE16A' : '#FF8A3D', { emit: 0.9 });
    } else if (f.id === 'tom') {
      // laterais raspadas (sombra de cabelo curtinho) + topete penteado para trás
      hell([-0.18, 0.02, 0], 0.84, 0.8, 0.99, '#8C7462', { shine: 4 });
      hell([-0.12, 0.62, 0], 0.96, 0.44, 0.86, c.hair, { shine: 80 });
      hell([-0.6, 0.45, 0], 0.5, 0.36, 0.74, c.hair, { shine: 80 });
      hell([0.42, 0.78, 0], 0.4, 0.22, 0.6, c.hair, { shine: 80 }, M.Rz(-0.3));
      // barba, costeletas e bigode bem ralos: camada fina e translúcida colada no rosto
      // (opaca e na cor entre pele e cabelo: translúcida virava uma bolha de vidro em volta do queixo)
      const stub = FF.Anim.mixHex(c.skin, c.hair, 0.4);
      hell([0.31, -0.5, 0], 0.64, 0.46, 0.83, stub, { shine: 2 });   // mandíbula e queixo
      hell([0.02, -0.08, 0.8], 0.2, 0.4, 0.14, stub, { shine: 2 });  // costeleta
      hell([0.02, -0.08, -0.8], 0.2, 0.4, 0.14, stub, { shine: 2 });
      hell([0.9, -0.33, 0], 0.09, 0.05, 0.32, FF.Anim.mixHex(c.skin, c.hair, 0.6), { shine: 2 }); // bigode
    } else if (f.id === 'rodolfo') {
      // laterais raspadas + topete só em cima, alto na frente
      hell([-0.2, 0.05, 0], 0.83, 0.8, 1.0, FF.Anim.mixHex(c.skin, '#5A4434', 0.55), { shine: 4 });
      hell([-0.05, 0.68, 0], 0.86, 0.38, 0.72, c.hair, { shine: 50 });
      hell([0.42, 0.92, 0], 0.48, 0.34, 0.6, c.hair, { shine: 50 }, M.Rz(-0.35));
      hell([0.72, 0.86, 0], 0.22, 0.2, 0.46, c.hair, { shine: 50 }, M.Rz(-0.6));
      // barba ralinha (barba por fazer): camada fina e translúcida + costeletas e bigode
      const stub = FF.Anim.mixHex(c.skin, c.hair, 0.45);
      hell([0.31, -0.5, 0], 0.64, 0.46, 0.83, stub, { shine: 2 });
      hell([0.02, -0.08, 0.8], 0.2, 0.4, 0.14, stub, { shine: 2 });
      hell([0.02, -0.08, -0.8], 0.2, 0.4, 0.14, stub, { shine: 2 });
      hell([0.9, -0.33, 0], 0.09, 0.05, 0.34, FF.Anim.mixHex(c.skin, c.hair, 0.65), { shine: 2 });
    } else if (f.id === 'marcus') {
      hell([0.35, -0.55, 0], 0.72, 0.6, 0.96, c.hair, { shine: 8 });
      hell([0.9, -0.3, 0], 0.16, 0.1, 0.42, c.hair, { shine: 8 });
      for (const z of [0.38, -0.38]) hput(meshes.ring, M.mul(M.T(...hp(0.97, 0.12, z)), M.mul(M.Ry(Math.PI / 2), M.S(0.24 * r, 0.24 * r, 0.24 * r))), '#15151C', { shine: 80 });
      hbox([0.99, 0.14, 0], 0.04, 0.04, 0.3, '#15151C');
      for (const z of [0.62, -0.62]) hbox([0.45, 0.16, z * 1.05], 0.9, 0.04, 0.04, '#15151C');
    } else if (f.id === 'ed') {
      // cabelo crespo curtinho: calota baixa com cachinhos
      hell([-0.14, 0.34, 0], 0.9, 0.7, 0.97, c.hair, { shine: 6 });
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        hell([-0.14 + Math.cos(a) * 0.62, 0.78 + Math.sin(i * 2.3) * 0.06, Math.sin(a) * 0.66], 0.2, 0.18, 0.2, c.hair, { shine: 6 });
      }
      hell([-0.1, 0.92, 0], 0.5, 0.2, 0.55, c.hair, { shine: 6 });
      // barba cheia (queixo, mandíbula e costeletas) e bigode
      hell([0.32, -0.56, 0], 0.7, 0.56, 1.0, c.hair, { shine: 4 });
      hell([0.62, -0.86, 0], 0.36, 0.3, 0.5, c.hair, { shine: 4 });
      hell([0.02, -0.12, 0.86], 0.22, 0.46, 0.15, c.hair, { shine: 4 });
      hell([0.02, -0.12, -0.86], 0.22, 0.46, 0.15, c.hair, { shine: 4 });
      hell([0.9, -0.32, 0], 0.1, 0.07, 0.36, c.hair, { shine: 4 });
      // sorriso aberto (dentes) por cima da barba
      if (face !== 'shout' && face !== 'hurt' && face !== 'yawn' && face !== 'shock') hell([0.9, -0.5, 0], 0.06, 0.06, 0.3, '#F7F7FB', { shine: 60 });
    } else if (f.id === 'lucas') {
      // cabelo baixinho nas laterais e nuca
      hell([-0.3, 0.0, 0], 0.7, 0.6, 0.99, c.hair, { shine: 8 });
      // boné virado pra trás: copa, faixa, aba apontando para a nuca e botão no topo
      const cap = c.accent || '#1A1A20';
      hell([-0.08, 0.5, 0], 0.98, 0.66, 1.02, cap, { shine: 14 });
      hell([-0.08, 0.36, 0], 1.0, 0.1, 1.04, cap, { shine: 14 });
      hbox([-1.22, 0.36, 0], 0.8, 0.08, 1.3, cap, { shine: 10 }, M.Rz(0.12));
      hell([-0.06, 1.08, 0], 0.12, 0.07, 0.12, cap, { shine: 20 });
      // barba rala e bigodinho
      const stub = FF.Anim.mixHex(c.skin, c.hair, 0.38);
      hell([0.3, -0.66, 0], 0.6, 0.3, 0.88, stub, { shine: 2 });
      hell([0.9, -0.33, 0], 0.07, 0.04, 0.3, FF.Anim.mixHex(c.skin, c.hair, 0.55), { shine: 2 });
      if (face !== 'shout' && face !== 'hurt' && face !== 'yawn' && face !== 'shock') hell([0.9, -0.5, 0], 0.05, 0.05, 0.26, '#F7F7FB', { shine: 60 });
    } else if (f.id === 'vitor') {
      // cabelo do Jailson (laterais e nuca baixinhos), com um pouco mais em cima
      hell([-0.42, -0.05, 0], 0.62, 0.55, 0.98, c.hair, { shine: 20 });
      hell([0.7, -0.84, 0], 0.22, 0.24, 0.26, c.hair, { shine: 10 });
      hell([-0.08, 0.5, 0], 0.9, 0.5, 0.97, c.hair, { shine: 18 });
      hell([0.38, 0.72, 0], 0.5, 0.26, 0.8, c.hair, { shine: 18 });
    }

    // trajes temáticos: gorro do Papai Noel e touca de dormir do pijama
    if (c.outfit === 'noel' || c.outfit === 'pijama') {
      const noel = c.outfit === 'noel';
      const col = noel ? '#C8102E' : '#5F86C4';
      hell([-0.06, 0.62, 0], 1.02, 0.2, 1.06, noel ? '#F4F4F6' : '#FFFFFF', { shine: 4 });
      hell([-0.14, 0.86, 0], 0.9, 0.42, 0.92, col, { shine: 12 });
      hell([-0.42, 1.2, 0], 0.62, 0.34, 0.64, col, { shine: 12 });
      if (noel) {
        hell([-0.82, 1.4, 0], 0.4, 0.24, 0.42, col, { shine: 12 });
        hell([-1.2, 1.36, 0], 0.26, 0.26, 0.26, '#F4F4F6', { shine: 4 });
      } else {
        // touca comprida caindo pra trás
        hell([-0.86, 1.12, 0], 0.42, 0.24, 0.44, col, { shine: 12 });
        hell([-1.22, 0.82, 0], 0.3, 0.22, 0.32, col, { shine: 12 });
        hell([-1.42, 0.5, 0], 0.24, 0.24, 0.24, c.accent || '#FFE14D', { shine: 20 });
      }
    }

    // braço da frente (por cima do corpo)
    pular = !!corpo;
    arm(J.sf, J.fe, J.fh, zA, sleeveUpper, foreFront, c.skin, c.shade);
    pular = false;

    props(zA);
    return { items, J: Object.assign(J, { ground }), ground, chest: along(0.5, chestR * 0.2), chestR, tDepth, badge: f.id === 'jailson' ? along(0.58) : null, skinned: !!corpo, esculpido: !!corpo };
  }

  function ensureSize(w, h) {
    w = Math.max(256, w | 0);
    h = Math.max(256, h | 0);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  // desenha as peças numa região do canvas WebGL
  function renderItems(items, fx, fy, s, rx, ry, rw, rh, rim) {
    const H = canvas.height;
    gl.viewport(rx, H - ry - rh, rw, rh);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(rx, H - ry - rh, rw, rh);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const P = new Float32Array([
      (2 * s) / rw, 0, 0, 0,
      0, (2 * s) / rh, 0, 0,
      0, 0, -1 / 3000, 0,
      (2 * (fx - rx)) / rw - 1, 1 - (2 * (fy - ry)) / rh, 0, 1,
    ]);
    gl.uniformMatrix4fv(L.uP, false, P);
    gl.uniform3f(L.uRim, rim[0], rim[1], rim[2]);
    gl.uniform1f(L.uMode, 1);
    plainAttribs();
    let bound = null;
    const draw = (it) => {
      if (bound !== it.mesh) {
        const sk = !!it.mesh.skin;
        const stride = sk ? 40 : 24;
        gl.bindBuffer(gl.ARRAY_BUFFER, it.mesh.vbo);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, it.mesh.ibo);
        gl.enableVertexAttribArray(L.aPos);
        gl.enableVertexAttribArray(L.aNor);
        gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, stride, 0);
        gl.vertexAttribPointer(L.aNor, 3, gl.FLOAT, false, stride, 12);
        if (sk) {
          gl.enableVertexAttribArray(L.aCol);
          gl.vertexAttribPointer(L.aCol, 3, gl.FLOAT, false, stride, 24);
          gl.enableVertexAttribArray(L.aBone);
          gl.vertexAttribPointer(L.aBone, 1, gl.FLOAT, false, stride, 36);
        } else if (bound && bound.skin) plainAttribs();
        bound = it.mesh;
      }
      if (it.bones) {
        gl.uniform1f(L.uSkin, 1);
        gl.uniformMatrix4fv(L.uB, false, it.bones);
      }
      gl.uniformMatrix4fv(L.uM, false, it.m);
      gl.uniformMatrix3fv(L.uN, false, M.nrm(it.m));
      gl.uniform4f(L.uColor, it.col[0], it.col[1], it.col[2], it.a);
      gl.uniform1f(L.uShine, it.shine);
      gl.uniform1f(L.uEmit, it.emit);
      if (it.rim) gl.uniform3f(L.uRim, it.rim[0], it.rim[1], it.rim[2]); // contorno próprio (robô GLPI: azul)
      gl.drawElements(gl.TRIANGLES, it.mesh.n, it.mesh.type || gl.UNSIGNED_SHORT, 0);
      if (it.bones) gl.uniform1f(L.uSkin, 0);
      if (it.rim) gl.uniform3f(L.uRim, rim[0], rim[1], rim[2]);
    };
    gl.disable(gl.BLEND);
    for (const it of items) if (it.a >= 1) draw(it);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const it of items) if (it.a < 1) draw(it);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    plainAttribs();
  }

  const RIM = [1.0, 0.56, 0.26]; // contorno de fogo

  // ---------------- API: desenhar o lutador no contexto 2D ----------------
  // G.begin() / G.flush(ctx): junta os lutadores e renderiza tudo numa passada só
  // (o buffer de profundidade resolve quem fica na frente de quem)
  G.begin = function () {
    batch = G.ok ? [] : null;
  };
  G.flush = function (ctx) {
    const b = batch;
    batch = null;
    if (b && b.length) renderBatch(ctx, b);
  };
  G.drawActor = function (ctx, f, p, flash) {
    if (!G.ok) return null;
    const m = ctx.getTransform();
    const facing = m.a < 0 ? -1 : 1;
    // spinZ: o Ed usado de espada gira em volta dos pés
    const actor = M.mul(M.mul(M.Ry(-G.yaw * facing), M.S(facing, 1, 1)), f.spinZ ? M.Rz(f.spinZ) : M.id());
    const built = buildActor(f, p, { actor, vivo: true });
    if (flash) for (const it of built.items) {
      it.col = [1, 1, 1];
      it.emit = 0.75;
    }
    // transparência vai em cada peça: num lote, cada boneco tem a sua
    const ga = ctx.globalAlpha == null ? 1 : ctx.globalAlpha;
    if (ga < 1) for (const it of built.items) it.a *= ga;
    const e = { f, built, actor, flash, fx: m.e, fy: m.f, s: Math.abs(m.d) || 1, alpha: 1 };
    if (batch) batch.push(e);
    else renderBatch(ctx, [e]);
    return built.J;
  };
  function renderBatch(ctx, list) {
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    const gs = G.res;
    ensureSize(Math.ceil(cw * gs), Math.ceil(ch * gs));
    const ref = list[0];
    const s = ref.s;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const items = [];
    list.forEach((e, i) => {
      const h = FF.Chars[e.f.id].height;
      const ext = h * (e.f.spinZ ? 1.25 : 1.05);
      x0 = Math.min(x0, e.fx - ext * e.s);
      x1 = Math.max(x1, e.fx + ext * e.s);
      y0 = Math.min(y0, e.fy - h * 1.45 * e.s);
      y1 = Math.max(y1, e.fy + h * (e.f.spinZ ? 1.25 : 0.15) * e.s); // girado, o corpo passa abaixo dos pés
      const O = M.mul(M.T((e.fx - ref.fx) / s, -(e.fy - ref.fy) / s, i * 160), M.S(e.s / s, e.s / s, e.s / s));
      for (const it of e.built.items) {
        it.m = M.mul(O, it.m);
        items.push(it);
      }
    });
    x0 = Math.max(0, Math.floor(x0));
    y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(cw, Math.ceil(x1));
    y1 = Math.min(ch, Math.ceil(y1));
    if (x1 <= x0 || y1 <= y0) return;
    const gx = Math.floor(x0 * gs), gy = Math.floor(y0 * gs), gw = Math.max(1, Math.ceil((x1 - x0) * gs)), gh = Math.max(1, Math.ceil((y1 - y0) * gs));
    renderItems(items, ref.fx * gs, ref.fy * gs, s * gs, gx, gy, gw, gh, RIM);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = ref.alpha == null ? 1 : ref.alpha;
    ctx.drawImage(canvas, gx, gy, gw, gh, x0, y0, x1 - x0, y1 - y0);
    // estampas (texto nunca espelhado)
    for (const e of list) {
      if (e.flash) continue;
      for (const d of decals(e.f, e.built)) {
        const w = M.apply(e.actor, d.v);
        FF.text(ctx, d.txt, e.fx + w[0] * e.s, e.fy - w[1] * e.s, { size: d.size * e.s, color: d.col, stroke: '#1A1033', lw: 4 * e.s });
      }
    }
    ctx.restore();
  }
  // estampas do peito (no espaço do boneco): o texto é desenhado no 2D por cima
  function decals(f, built) {
    if (built.ball || (built.skinned && !built.esculpido)) return []; // skin .glb: outro peito; o esculpido tem o mesmo
    const out = [];
    const front = [built.chest[0] + built.chestR * 0.25, built.chest[1], built.chestR * built.tDepth * 0.95];
    if (f.id === 'andinho') out.push({ txt: '</>', v: front, size: 20, col: '#5FE0D2' });
    if (f.id === 'rodolfo') out.push({ txt: '{ }', v: [front[0], front[1] + 12, front[2]], size: 24, col: '#D8F04A' });
    if (f.id === 'cigarrao') out.push({ txt: 'PHP', v: [front[0], front[1] + 14, front[2]], size: 22, col: '#8A4B22' }); // marca impressa no papel
    if (f.id === 'jailson' && built.badge) out.push({ txt: 'QA', v: [built.badge[0] + built.chestR * 0.78, built.badge[1], built.chestR * built.tDepth * 0.6], size: 12, col: '#E8323C' });
    return out;
  }
  G.decals = decals;
  G.buildActor = buildActor;
  G.mesh = (k) => meshes[k] || (k[0] === 'c' && k.length > 1 && k !== 'cyl' ? cyl(Number(k.slice(1))) : null);

  // ---------------- arena 3D (perspectiva de verdade) ----------------
  // items: { mesh, base (matriz no mundo), pre/sc (peças que giram), col, a, shine, emit, blink }
  G.drawArena = function (ctx, items, V, P, clear, time) {
    if (!G.ok) return false;
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    // o cenário é fundo: 80% da resolução dos bonecos não aparece e alivia a placa de vídeo
    const gs = Math.min(1, G.res) * 0.8;
    const gw = Math.max(256, Math.ceil(cw * gs)), gh = Math.max(256, Math.ceil(ch * gs));
    ensureSize(Math.max(canvas.width, gw), Math.max(canvas.height, gh));
    const H = canvas.height;
    gl.viewport(0, H - gh, gw, gh);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, H - gh, gw, gh);
    const cc = hexRGB(clear);
    gl.clearColor(cc[0], cc[1], cc[2], 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(L.uP, false, P);
    gl.uniform3f(L.uRim, 0.12, 0.1, 0.22);
    gl.uniform1f(L.uMode, 0);
    plainAttribs();
    let bound = null;
    const trans = [];
    const draw = (it, m) => {
      const mesh = meshes[it.mesh] || meshes.box;
      if (bound !== mesh) {
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
        gl.enableVertexAttribArray(L.aPos);
        gl.enableVertexAttribArray(L.aNor);
        gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(L.aNor, 3, gl.FLOAT, false, 24, 12);
        bound = mesh;
      }
      gl.uniformMatrix4fv(L.uM, false, m);
      gl.uniformMatrix3fv(L.uN, false, M.nrm(m));
      let emit = it.emit;
      if (it.blink && Math.floor(time / it.blink) % 3 === 0) emit *= 0.25;
      gl.uniform4f(L.uColor, it.col[0], it.col[1], it.col[2], it.a);
      gl.uniform1f(L.uShine, it.shine);
      gl.uniform1f(L.uEmit, emit);
      gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0);
    };
    gl.disable(gl.BLEND);
    for (const it of items) {
      // profundidade do centro: tira o que fica entre a câmera e a luta
      const p = it.pos;
      const dz = -(V[2] * p[0] + V[6] * p[1] + V[10] * p[2] + V[14]);
      if (dz < 760) continue;
      // fora do campo de visão (com folga do raio do objeto): nem envia à placa
      if (it.r) {
        const vx = V[0] * p[0] + V[4] * p[1] + V[8] * p[2] + V[12];
        const vy = V[1] * p[0] + V[5] * p[1] + V[9] * p[2] + V[13];
        const nx = (P[0] * vx - P[8] * dz) / dz, ny = (P[5] * vy - P[9] * dz) / dz;
        const zr = dz - it.r; // borda do objeto mais perto da câmera que o centro
        if (zr > 1) {
          const rx = (Math.abs(P[0]) * it.r) / zr, ry = (Math.abs(P[5]) * it.r) / zr;
          if (nx - rx > 1.02 || nx + rx < -1.02 || ny - ry > 1.02 || ny + ry < -1.02) continue;
        }
      }
      const base = it.pre ? M.mul(M.mul(it.pre, M.Rz(time * 0.25)), it.sc) : it.base;
      const m = M.mul(V, base);
      if (it.a < 1) trans.push([it, m]);
      else draw(it, m);
    }
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const [it, m] of trans) draw(it, m);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(canvas, 0, 0, gw, gh, 0, 0, cw, ch);
    ctx.restore();
    gl.disable(gl.SCISSOR_TEST);
    return true;
  };

  // ---------------- carro do Uber (especial do Marcelão) ----------------
  // ctx já posicionado no centro do carro, no chão, com escala do mundo (x espelhado = virado)
  G.drawCar = function (ctx, car) {
    if (!G.ok || FF.force2D) return false;
    const m = ctx.getTransform();
    const facing = m.a < 0 ? -1 : 1;
    const A = M.mul(M.Ry(-G.yaw * facing * 0.7), M.S(facing, 1, 1));
    const items = carItems(car, A);
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    const gs = G.res;
    ensureSize(Math.ceil(cw * gs), Math.ceil(ch * gs));
    const s = Math.abs(m.d) || 1;
    const x0 = Math.max(0, Math.floor(m.e - 300 * s)), x1 = Math.min(cw, Math.ceil(m.e + 300 * s));
    const y0 = Math.max(0, Math.floor(m.f - 260 * s)), y1 = Math.min(ch, Math.ceil(m.f + 40 * s));
    if (x1 <= x0 || y1 <= y0) return true;
    const gx = Math.floor(x0 * gs), gy = Math.floor(y0 * gs), gw = Math.max(1, Math.ceil((x1 - x0) * gs)), gh = Math.max(1, Math.ceil((y1 - y0) * gs));
    renderItems(items, m.e * gs, m.f * gs, s * gs, gx, gy, gw, gh, RIM);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(canvas, gx, gy, gw, gh, x0, y0, x1 - x0, y1 - y0);
    ctx.restore();
    return true;
  };
  // peças do carro no espaço dele (A: espelho + giro), também usadas pelo render3d
  function carItems(car, A, mola) {
    const items = [];
    // suspensão (só visual, render3d): a carroceria inclina com a aceleração (mola.tilt) e quica (mola.bob);
    // as rodas ficam no chão
    const susp = mola && (mola.tilt || mola.bob) ? M.mul(M.T(0, 36 + mola.bob, 0), M.mul(M.Rz(mola.tilt), M.T(0, -36, 0))) : null;
    let rodas = false;
    const put = (mesh, local, col, o) => items.push({ mesh, m: M.mul(A, susp && !rodas ? M.mul(susp, local) : local), col: hexRGB(col), a: 1, shine: o && o.shine != null ? o.shine : 30, emit: (o && o.emit) || 0 });
    const box = (x, y, z, sx, sy, sz, col, o, rot) => put(meshes.box, M.mul(M.mul(M.T(x, y, z), rot || M.id()), M.S(sx, sy, sz)), col, o);
    const ball = (x, y, z, sx, sy, sz, col, o) => put(meshes.sphere, M.mul(M.T(x, y, z), M.S(sx, sy, sz)), col, o);
    const body = '#17181F', glass = '#5FA8D8';
    // carroceria: parte de baixo, capô e porta-malas arredondados, cabine
    box(0, 62, 0, 430, 70, 190, body, { shine: 60 });
    ball(186, 62, 0, 46, 38, 94, body, { shine: 60 });
    ball(-190, 64, 0, 40, 38, 94, body, { shine: 60 });
    box(-18, 128, 0, 240, 64, 168, body, { shine: 60 });
    // vidros (laterais, para-brisa e traseiro inclinados)
    box(-18, 130, 85, 220, 46, 3, glass, { shine: 90 });
    box(-18, 130, -85, 220, 46, 3, glass, { shine: 90 });
    box(103, 130, 0, 4, 46, 150, glass, { shine: 90 });
    box(-139, 130, 0, 4, 44, 150, glass, { shine: 90 });
    // Marcelão (na frente) e Vitor (atrás) aparecendo pelas janelas
    ball(30, 138, 40, 24, 26, 24, '#F4CDB2', { shine: 20 });
    ball(26, 156, 40, 22, 12, 22, '#17171C', { shine: 30 });
    ball(-70, 138, -40, 23, 25, 23, '#E3B48F', { shine: 20 });
    ball(-72, 158, -40, 24, 11, 24, '#1F8A5B', { shine: 30 });
    // placa no teto e luzes
    box(-18, 172, 0, 70, 20, 36, '#F3F6FF', { emit: 0.6 });
    for (const z of [62, -62]) {
      ball(214, 70, z, 10, 12, 20, '#FFF3B0', { emit: 1 });
      ball(-214, 72, z, 8, 10, 18, '#FF3B3B', { emit: 0.9 });
    }
    box(0, 30, 0, 440, 12, 196, '#0C0C10', { shine: 10 });
    // rodas girando
    rodas = true;
    for (const x of [130, -132])
      for (const z of [92, -92]) {
        const W0 = M.mul(M.mul(M.T(x, 36, z), M.Rz(-(car.roll || 0))), M.Rx(Math.PI / 2));
        put(meshes.cyl, M.mul(W0, M.S(36, 26, 36)), '#101014', { shine: 20 });
        put(meshes.cyl, M.mul(W0, M.mul(M.T(0, z > 0 ? 8 : -8, 0), M.S(18, 14, 18))), '#C9CEDB', { shine: 80 });
        put(meshes.box, M.mul(W0, M.S(30, 30, 6)), '#7E8494', { shine: 60 });
      }
    return items;
  }
  G.carItems = carItems;

  // ---------------- retratos (cabeça e ombros, em cache) ----------------
  // colors: só trajes temáticos mudam o retrato (um retrato guardado por traje)
  G.portrait = function (id, alt, colors) {
    if (!G.ok) return null;
    const outfit = colors && colors.outfit ? colors : null;
    const key = id + (alt ? '-alt' : '') + (outfit ? '-' + outfit.outfit : '');
    if (portraits[key]) return portraits[key];
    const def = FF.Chars[id];
    const mockF = { id, state: 'idle', stateFrame: 0, frameCount: 40, facing: 1, pump: 0, altColor: !!alt, face: 'normal', prop: null, airborne: false, blocking: false, walkPhase: 0, vy: 0, jumpDir: 0, def, colors: outfit };
    const pose = Object.assign({}, FF.Anim.BASE[id].stance, { fa1: 10, fa2: 10, ba1: 6, ba2: 10, lean: 0, head: 0 });
    const yaw = 0.62;
    const actor = M.mul(M.Ry(-yaw), M.S(1, 1, 1));
    const built = buildActor(mockF, pose, { actor });
    const headW = M.apply(actor, [built.J.head.x, built.ground - built.J.head.y, 0]);
    const S = 512; // retrato em alta para ficar nítido em telas grandes
    ensureSize(Math.max(canvas.width, S), Math.max(canvas.height, S));
    const s = S / 160;
    const fx = S / 2 - headW[0] * s;
    const fy = S / 2 + headW[1] * s - 6 * s;
    renderItems(built.items, fx, fy, s, 0, 0, S, S, [1.0, 0.6, 0.3]);
    const out = document.createElement('canvas');
    out.width = out.height = S;
    const o = out.getContext('2d');
    o.drawImage(canvas, 0, 0, S, S, 0, 0, S, S);
    if (id === 'cigarrao') FF.text(o, 'PHP', S / 2 + 6, S - 18, { size: 20, color: '#8A4B22', lw: 4 });
    portraits[key] = out;
    return out;
  };

  return G;
})();
