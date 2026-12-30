// ============================================================
// BALANÇO — cabelo e panos que seguem o movimento (só o desenho)
//
// Cabelo: o topo do cabelo é uma massa presa por mola à cabeça. A aceleração
// da cabeça no mundo (pulo, golpe, pancada) empurra a massa, que balança e
// volta amortecida.
// Panos e cordões: correntes de pontos (Verlet) com gravidade, inércia do
// lutador e comprimento fixo entre os pontos; a ponta de cima vai presa ao
// corpo e os pontos não entram no peito.
//
// Avança um passo por quadro da luta (`f.frameCount`): respeita hitstop,
// câmera lenta e pausa. O estado fica num WeakMap por lutador, fora da Battle:
// não é estado da luta e a lógica nunca lê isto. Volta ao repouso quando o
// tempo volta (rollback, replay) ou pula (troca de round, teleporte).
// ============================================================
FF.Balanco = (function () {
  const EST = new WeakMap();

  function estado(f) {
    let e = EST.get(f);
    if (!e) EST.set(f, (e = { cab: null, cordas: {} }));
    return e;
  }
  // passos desde o último desenho desta peça (cada cabelo e cordão conta o seu); null = recomeça do repouso
  function passos(f, o) {
    const fc = f.frameCount || 0;
    if (!o || fc < o.fc || fc - o.fc > 6) return null;
    const n = Math.min(3, fc - o.fc);
    o.fc = fc;
    return n;
  }
  // ponto do boneco (x para a frente, y para cima) -> mundo (x da arena, y para baixo)
  // bonecos de menu (seleção, retratos) não têm x/y de luta: valem 0, senão tudo vira NaN e o cabelo some
  const fx = (f) => (Number.isFinite(f.x) ? f.x : 0);
  const fy = (f) => (Number.isFinite(f.y) ? f.y : 0);
  const mundo = (f, x, y) => [fx(f) + (f.facing || 1) * x, fy(f) - y];
  const local = (f, X, Y) => [(X - fx(f)) * (f.facing || 1), fy(f) - Y];

  /**
   * Deslocamento do topo do cabelo (no espaço do boneco, em unidades da cabeça × r) para a cabeça
   * no ponto `hx, hy` do boneco. Chamar uma vez por quadro de desenho (o passo só anda com o quadro da luta).
   */
  function cabelo(f, hx, hy) {
    const e = estado(f);
    const [X, Y] = mundo(f, hx, hy);
    let c = e.cab;
    let n = passos(f, c);
    if (n == null) {
      c = e.cab = { fc: f.frameCount || 0, X, Y, vX: 0, vY: 0, ox: 0, oy: 0, vx: 0, vy: 0 };
      n = 0;
    }
    for (let i = 0; i < n; i++) {
      const vX = (X - c.X) / n, vY = (Y - c.Y) / n;
      const aX = vX - c.vX, aY = vY - c.vY;
      c.vX = vX;
      c.vY = vY;
      // a massa fica para trás da aceleração (no espaço do boneco) e a mola a puxa de volta
      const ax = aX * (f.facing || 1), ay = -aY;
      c.vx += -0.28 * c.ox - 0.22 * c.vx - ax * 0.55;
      c.vy += -0.28 * c.oy - 0.22 * c.vy - ay * 0.55;
      c.ox = Math.max(-9, Math.min(9, c.ox + c.vx));
      c.oy = Math.max(-7, Math.min(7, c.oy + c.vy));
    }
    c.X = X;
    c.Y = Y;
    return [c.ox, c.oy];
  }

  /**
   * Corrente de `n` pontos pendurada em `a` (ponto do boneco, [x, y, z]), cada elo com `elo` de
   * comprimento. `frente`: x mínimo (o pano não entra no peito). Devolve os pontos no espaço do boneco.
   */
  function corda(f, nome, a, n, elo, frente) {
    const e = estado(f);
    let c = e.cordas[nome];
    const [AX, AY] = mundo(f, a[0], a[1]);
    let ps = c && c.n === n ? passos(f, c) : null;
    if (ps == null) {
      ps = 0;
      c = e.cordas[nome] = { n, fc: f.frameCount || 0, P: [], Q: [] };
      for (let i = 0; i < n; i++) {
        c.P.push([AX, AY + i * elo, a[2]]);
        c.Q.push([AX, AY + i * elo, a[2]]);
      }
    }
    for (let s = 0; s < ps; s++) {
      for (let i = 1; i < n; i++) {
        const p = c.P[i], q = c.Q[i];
        const vx = (p[0] - q[0]) * 0.94, vy = (p[1] - q[1]) * 0.94, vz = (p[2] - q[2]) * 0.9;
        q[0] = p[0];
        q[1] = p[1];
        q[2] = p[2];
        p[0] += vx;
        p[1] += vy + 0.9; // gravidade (y para baixo)
        p[2] += vz;
      }
      c.P[0][0] = c.Q[0][0] = AX;
      c.P[0][1] = c.Q[0][1] = AY;
      c.P[0][2] = c.Q[0][2] = a[2];
      for (let it = 0; it < 3; it++)
        for (let i = 1; i < n; i++) {
          const p = c.P[i - 1], q = c.P[i];
          const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
          const d = Math.hypot(dx, dy, dz) || 1e-6;
          const k = (d - elo) / d;
          if (i === 1) {
            q[0] -= dx * k;
            q[1] -= dy * k;
            q[2] -= dz * k;
          } else {
            p[0] += dx * k * 0.5;
            p[1] += dy * k * 0.5;
            p[2] += dz * k * 0.5;
            q[0] -= dx * k * 0.5;
            q[1] -= dy * k * 0.5;
            q[2] -= dz * k * 0.5;
          }
          // não entra no peito: empurra para a frente do corpo
          if (frente != null) {
            const l = local(f, q[0], q[1]);
            if (l[0] < frente) {
              const w = mundo(f, frente, l[1]);
              q[0] = w[0];
            }
          }
        }
    }
    // primeiro quadro da corda sem passo: ainda segue a âncora
    c.P[0][0] = AX;
    c.P[0][1] = AY;
    return c.P.map((p) => {
      const l = local(f, p[0], p[1]);
      return [l[0], l[1], p[2]];
    });
  }

  return { cabelo, corda };
})();
