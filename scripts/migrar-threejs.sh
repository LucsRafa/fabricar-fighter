#!/usr/bin/env bash
# Migração do Fabricar Fighter para Three.js, uma fase por vez, com o Claude Code.
#
# Uso (WSL, Linux ou macOS, na pasta do repositório):
#   ./scripts/migrar-threejs.sh        # continua a próxima fase pendente
#   ./scripts/migrar-threejs.sh 1      # roda a fase 1 (2, 3 ou 4 para as outras)
#
# O que faz: confere as ferramentas, vai para a branch migracao-threejs (cria se não existir),
# traz as novidades da main, instala as dependências e abre o Claude Code já rodando
# /migrar-threejs <fase>. A main (que está no ar) nunca é alterada por este script.
set -euo pipefail

FASE="${1:-}"
BRANCH="migracao-threejs"

if [[ -n "$FASE" && ! "$FASE" =~ ^[1-4]$ ]]; then
  echo "Fase inválida: '$FASE'. Use 1, 2, 3 ou 4 (ou nada para continuar)." >&2
  exit 1
fi

for cmd in git node npm claude; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "Falta o comando '$cmd'. Instale antes de continuar." >&2; exit 1; }
done
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if (( NODE_MAJOR < 18 )); then
  echo "Node $NODE_MAJOR é antigo demais: use o Node 18 ou mais novo." >&2
  exit 1
fi

cd "$(git rev-parse --show-toplevel)"

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Há mudanças não commitadas. Faça commit ou 'git stash' antes de rodar a migração." >&2
  git status --short
  exit 1
fi

echo "› Buscando novidades do GitHub..."
git fetch origin

if git show-ref --verify --quiet "refs/heads/$BRANCH"; then
  git checkout "$BRANCH"
  git pull --ff-only origin "$BRANCH" 2>/dev/null || true
elif git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null 2>&1; then
  git checkout -b "$BRANCH" --track "origin/$BRANCH"
else
  git checkout -b "$BRANCH" origin/main
fi

echo "› Trazendo o que entrou na main para a branch..."
if ! git merge --no-edit origin/main; then
  echo "Conflito ao juntar a main na $BRANCH. Resolva os conflitos (ou rode 'claude' e peça ajuda) e rode o script de novo." >&2
  exit 1
fi

echo "› Instalando dependências..."
npm install

echo "› Abrindo o Claude Code na fase ${FASE:-seguinte}..."
# acceptEdits: aceita as edições de arquivo sozinho e pergunta antes de rodar comandos.
# Troque por --permission-mode default para aprovar cada edição também.
exec claude --permission-mode acceptEdits "/migrar-threejs ${FASE}"
