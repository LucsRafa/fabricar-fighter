// ============================================================
// PROGRESSO — moeda (Commits), desbloqueios do Cofre, torre,
// história e visuais personalizados. Fica separado das
// configurações para não misturar preferência com conquista.
// ============================================================
FF.Save = (function () {
  const KEY = 'fabricar-fighter-progress-v1';
  const S = {
    data: null,
    defaults() {
      return {
        coins: 120,
        unlocked: {}, // id do Cofre -> true
        tower: {}, // lutador -> true (venceu a torre com ele)
        story: 0, // capítulos concluídos
        costume: {}, // lutador -> id do visual escolhido
        custom: {}, // lutador -> { main, pants, accent } (editor de visual)
        stats: { fights: 0, wins: 0, finishers: 0, bestChain: 0 },
      };
    },
    load() {
      let saved = null;
      try {
        // o Cigarrão tinha outro id: progresso, trajes e visuais salvos com o id antigo seguem valendo
        saved = JSON.parse((localStorage.getItem(KEY) || 'null').replace(/\bthi(ago)\b/g, 'cigarrao'));
      } catch (e) {
        saved = null;
      }
      const d = this.defaults();
      this.data = Object.assign(d, saved || {});
      this.data.stats = Object.assign(d.stats, (saved && saved.stats) || {});
    },
    save() {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.data));
      } catch (e) {
        /* armazenamento indisponível: segue sem persistir */
      }
    },
    addCoins(n) {
      this.data.coins = Math.max(0, Math.round(this.data.coins + n));
      this.save();
    },
    has(id) {
      return !!this.data.unlocked[id];
    },
    unlock(id) {
      this.data.unlocked[id] = true;
      this.save();
    },
  };
  return S;
})();
