# LATRL One-Line Installer & Updater for Windows
# Usage: irm https://raw.githubusercontent.com/Gassling/latrl/main/install.ps1 | iex

$ErrorActionPreference = 'Stop'

$RepoUrl = 'https://github.com/Gassling/latrl.git'

function Write-Step($msg) {
  Write-Host ''
  Write-Host "==> $msg" -ForegroundColor Cyan
}

function Refresh-SessionPath {
  $machinePath = [System.Environment]::GetEnvironmentVariable('Path', 'Machine')
  $userPath = [System.Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$machinePath;$userPath"
}

function Ensure-Tool($cmdName, $friendlyName, $wingetId, $downloadUrl) {
  if (Get-Command $cmdName -ErrorAction SilentlyContinue) {
    return
  }

  Write-Host "$friendlyName is not installed yet." -ForegroundColor Yellow
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Write-Step "Installing $friendlyName via winget..."
    & winget install -e --id $wingetId --accept-package-agreements --accept-source-agreements --silent
    Refresh-SessionPath
  }

  if (-not (Get-Command $cmdName -ErrorAction SilentlyContinue)) {
    Write-Host ''
    Write-Host "Please install $friendlyName from: $downloadUrl" -ForegroundColor Red
    Write-Host 'Then open a fresh PowerShell window and run this command again.' -ForegroundColor Yellow
    throw "$friendlyName is required to install LATRL."
  }
}

Write-Host ''
Write-Host 'LATRL — One-Command Installer' -ForegroundColor White
Write-Host '------------------------------------------------------------'

Ensure-Tool 'git' 'Git' 'Git.Git' 'https://git-scm.com/downloads/win'
Ensure-Tool 'node' 'Node.js (LTS)' 'OpenJS.NodeJS.LTS' 'https://nodejs.org'

# Pick install directory: reuse current folder if already inside a LATRL checkout
$currentHasLatrl = (Test-Path (Join-Path (Get-Location) '.git')) -and (Test-Path (Join-Path (Get-Location) 'scripts\install-app.mjs'))
if ($env:LATRL_DIR) {
  $InstallDir = $env:LATRL_DIR
} elseif ($currentHasLatrl) {
  $InstallDir = (Get-Location).Path
} else {
  $InstallDir = Join-Path $env:USERPROFILE 'latrl'
}

if (Test-Path (Join-Path $InstallDir '.git')) {
  Write-Step "Updating existing LATRL installation in $InstallDir..."
  Push-Location $InstallDir
  try {
    $dirtyTracked = & git status --porcelain --untracked-files=no
    if ($dirtyTracked) {
      & git stash push --quiet -m 'latrl-pre-update-backup'
    }
    & git pull --ff-only
    if ($LASTEXITCODE -ne 0) {
      throw 'git pull failed. Please check your internet connection or Git status in that folder.'
    }
  } finally {
    Pop-Location
  }
} else {
  if (Test-Path $InstallDir) {
    throw "Folder $InstallDir already exists and is not a Git checkout. Set `$env:LATRL_DIR to another path and re-run."
  }
  Write-Step "Downloading LATRL into $InstallDir..."
  & git clone $RepoUrl $InstallDir
  if ($LASTEXITCODE -ne 0) {
    throw 'git clone failed.'
  }
}

Push-Location $InstallDir
try {
  Write-Step 'Installing packages from https://registry.npmjs.org/...'
  $tmpNpmDir = Join-Path ([System.IO.Path]::GetTempPath()) ("latrl-npm-" + [System.Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tmpNpmDir -Force | Out-Null
  $tmpUserNpmrc = Join-Path $tmpNpmDir 'user.npmrc'
  $tmpGlobalNpmrc = Join-Path $tmpNpmDir 'global.npmrc'
  Set-Content -Path $tmpUserNpmrc -Value '' -Encoding ASCII
  Set-Content -Path $tmpGlobalNpmrc -Value '' -Encoding ASCII

  $savedNpmEnv = @{}
  foreach ($item in Get-ChildItem Env:) {
    if ($item.Name -match '^npm_config_') {
      $savedNpmEnv[$item.Name] = $item.Value
      Remove-Item "Env:$($item.Name)" -ErrorAction SilentlyContinue
    }
  }

  try {
    & npm install "--userconfig=$tmpUserNpmrc" "--globalconfig=$tmpGlobalNpmrc" '--registry=https://registry.npmjs.org/' --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) {
      throw 'npm install failed.'
    }
  } finally {
    foreach ($k in $savedNpmEnv.Keys) {
      Set-Item "Env:$k" $savedNpmEnv[$k]
    }
    Remove-Item -Path $tmpNpmDir -Recurse -Force -ErrorAction SilentlyContinue
  }

  # Prompt for Gemini API key once if not already saved in .env
  $envFile = Join-Path $InstallDir '.env'
  $hasKey = $false
  if (Test-Path $envFile) {
    $envText = Get-Content $envFile -Raw -ErrorAction SilentlyContinue
    if ($envText -match '(?m)^\s*GEMINI_API_KEY\s*=\s*"?([^"\r\n]+)"?\s*$') {
      $val = $Matches[1].Trim()
      if ($val -and $val -ne 'MY_GEMINI_API_KEY') {
        $hasKey = $true
      }
    }
  }

  if (-not $hasKey) {
    Write-Host ''
    Write-Host 'Add your Gemini API key (kept private in your local .env):' -ForegroundColor Cyan
    Write-Host '  1. Open https://aistudio.google.com/apikey'
    Write-Host '  2. Create or copy your key (starts with AIza...)'
    Write-Host '  (Free keys work for Helium, Flash Lite & Build mode; add a paid plan to unlock Nano Banana, Neon & Carbon)'
    Write-Host ''
    $rawKey = Read-Host 'Paste your Gemini API key (or press Enter to skip for later)'
    if ($rawKey) {
      $cleanKey = $rawKey.Trim().Trim('"').Trim("'")
      if ($cleanKey -and $cleanKey -ne 'MY_GEMINI_API_KEY') {
        $lines = @()
        if (Test-Path $envFile) {
          $lines = (Get-Content $envFile) | Where-Object { $_ -notmatch '^\s*GEMINI_API_KEY=' }
        }
        $lines += "GEMINI_API_KEY=`"$cleanKey`""
        Set-Content -Path $envFile -Value $lines -Encoding UTF8
        Write-Host 'Saved GEMINI_API_KEY to .env.' -ForegroundColor Green
      }
    }
  }

  Write-Step 'Building app and installing Start Menu & Desktop icon...'
  & node (Join-Path $InstallDir 'scripts\install-app.mjs') --no-prompt
  if ($LASTEXITCODE -ne 0) {
    throw 'Could not install the LATRL desktop icon.'
  }

  Write-Step 'Restarting LATRL with latest updates...'
  try {
    $conns = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
    foreach ($c in $conns) {
      $proc = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue
      if ($proc -and $proc.ProcessName -eq 'node') {
        Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
      }
    }
    Start-Sleep -Milliseconds 300
  } catch {
    # Non-fatal
  }

  $sysRoot = if ($env:SystemRoot) { $env:SystemRoot } else { 'C:\Windows' }
  $wscriptExe = Join-Path $sysRoot 'System32\wscript.exe'
  $vbsPath = Join-Path $InstallDir 'scripts\launch-latrl.vbs'
  Start-Process -FilePath $wscriptExe -ArgumentList "//B //Nologo `"$vbsPath`"" -WorkingDirectory $InstallDir

  Write-Host ''
  Write-Host 'LATRL is ready! Open it anytime from your Start Menu or Desktop icon.' -ForegroundColor Green
  Write-Host 'Tip: Run this same one-line command again whenever you want to update.' -ForegroundColor DarkGray
  Write-Host ''
} finally {
  Pop-Location
}
