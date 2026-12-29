# Migração do Fabricar Fighter para Three.js, uma fase por vez, com o Claude Code (Windows/PowerShell).
#
# Uso, na pasta do repositório:
#   .\scripts\migrar-threejs.ps1        # continua a próxima fase pendente
#   .\scripts\migrar-threejs.ps1 1      # roda a fase 1 (2, 3 ou 4 para as outras)
#
# Se o Windows bloquear o script: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
param([string]$Fase = '')
$ErrorActionPreference = 'Stop'
$Branch = 'migracao-threejs'

if ($Fase -and $Fase -notmatch '^[1-4]$') { throw "Fase inválida: '$Fase'. Use 1, 2, 3 ou 4 (ou nada para continuar)." }
foreach ($cmd in 'git', 'node', 'npm', 'claude') {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Falta o comando '$cmd'. Instale antes de continuar." }
}
$nodeMajor = [int](node -p "process.versions.node.split('.')[0]")
if ($nodeMajor -lt 18) { throw "Node $nodeMajor é antigo demais: use o Node 18 ou mais novo." }

Set-Location (git rev-parse --show-toplevel)
if (git status --porcelain) { git status --short; throw 'Há mudanças não commitadas. Faça commit ou git stash antes.' }

Write-Host '› Buscando novidades do GitHub...'
git fetch origin
git show-ref --verify --quiet "refs/heads/$Branch"
if ($LASTEXITCODE -eq 0) {
  git checkout $Branch
  git pull --ff-only origin $Branch 2>$null
} else {
  git ls-remote --exit-code --heads origin $Branch *> $null
  if ($LASTEXITCODE -eq 0) { git checkout -b $Branch --track "origin/$Branch" } else { git checkout -b $Branch origin/main }
}

Write-Host '› Trazendo o que entrou na main para a branch...'
git merge --no-edit origin/main
if ($LASTEXITCODE -ne 0) { throw "Conflito ao juntar a main na $Branch. Resolva e rode de novo." }

Write-Host '› Instalando dependências...'
npm install

Write-Host "› Abrindo o Claude Code na fase $(if ($Fase) { $Fase } else { 'seguinte' })..."
claude --permission-mode acceptEdits "/migrar-threejs $Fase"
