[CmdletBinding()]
param(
    [ValidateSet("dev", "preview")]
    [string]$Mode = "dev",

    [switch]$EnableTailscaleServe
)

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$BackendDir = Join-Path $RepoRoot "backend"
$BackendEnvPath = Join-Path $BackendDir ".env"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$VenvSitePackages = Join-Path $BackendDir ".venv\Lib\site-packages"
$BackendPort = 8000
$FrontendPort = if ($Mode -eq "preview") { 4173 } else { 5173 }

function Resolve-TailscaleExecutable {
    $cmd = Get-Command tailscale -ErrorAction SilentlyContinue
    if ($cmd) {
        return $cmd.Source
    }
    $standardPath = "C:\Program Files\Tailscale\tailscale.exe"
    if (Test-Path $standardPath) {
        return $standardPath
    }
    return $null
}

function Assert-PortsAvailable {
    param([int[]]$Ports)

    $occupied = @()
    foreach ($port in $Ports) {
        $listeners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
        if ($listeners) {
            $ownerDetails = foreach ($ownerPid in ($listeners | Select-Object -ExpandProperty OwningProcess -Unique)) {
                $proc = Get-Process -Id $ownerPid -ErrorAction SilentlyContinue
                if ($proc) {
                    "$($proc.ProcessName) (PID $ownerPid)"
                } else {
                    "PID $ownerPid"
                }
            }
            $occupied += "Port $port is already in use by: $($ownerDetails -join ', ')"
        }
    }

    if ($occupied.Count -gt 0) {
        throw ($occupied -join [Environment]::NewLine) + [Environment]::NewLine +
            "Stop the existing listener(s) manually before running this script; existing processes are never killed automatically."
    }
}

function Get-ConfiguredOllamaBaseUrl {
    param([string]$EnvFilePath)

    $defaultUrl = "http://localhost:11434"
    if (-not (Test-Path $EnvFilePath)) {
        return $defaultUrl
    }
    foreach ($line in (Get-Content -Path $EnvFilePath -Encoding UTF8)) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith("#") -or ($trimmed -notmatch "=")) {
            continue
        }
        $parts = $trimmed.Split("=", 2)
        if ($parts[0].Trim() -eq "OLLAMA_BASE_URL") {
            $rawValue = $parts[1].Trim().Trim('"').Trim("'")
            if ($rawValue) {
                return $rawValue.TrimEnd("/")
            }
        }
    }
    return $defaultUrl
}

function Wait-HttpOk {
    param(
        [string]$Url,
        [int]$TimeoutSeconds = 30
    )

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 3
            if ($response.StatusCode -eq 200) {
                return $response
            }
        } catch {
            Start-Sleep -Milliseconds 500
        }
    }
    throw "Timed out waiting for HTTP 200 from $Url after $TimeoutSeconds seconds."
}

if (-not (Test-Path $BackendEnvPath)) {
    throw "Missing $BackendEnvPath. Copy backend/.env.example to backend/.env and configure DATABASE_URL first."
}

Assert-PortsAvailable -Ports @(8000, 5173, 4173)

$OllamaBaseUrl = Get-ConfiguredOllamaBaseUrl -EnvFilePath $BackendEnvPath
try {
    $null = Invoke-RestMethod -Uri "$OllamaBaseUrl/api/tags" -TimeoutSec 4
} catch {
    throw "Ollama is not reachable at $OllamaBaseUrl/api/tags. Start Ollama on this host before launching STASIS.ai."
}

$npmCmd = Get-Command "npm.cmd" -ErrorAction SilentlyContinue
if (-not $npmCmd) {
    throw "npm.cmd was not found on PATH. Install Node.js and npm first."
}

if (Test-Path $VenvPython) {
    $backendPythonExe = $VenvPython
    $backendArgs = @("-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "$BackendPort")
    $useIsolatedSystemFallback = $false
} else {
    $globalPython = Get-Command "python" -ErrorAction SilentlyContinue
    if (-not $globalPython) {
        throw "Neither $VenvPython nor python on PATH is available."
    }
    if (-not (Test-Path $VenvSitePackages)) {
        throw "Missing backend virtual environment packages at $VenvSitePackages."
    }
    $backendPythonExe = $globalPython.Source
    # -S skips global site-packages (preventing mismatched system torchvision/torch conflicts)
    # while PYTHONPATH provides backend/ and backend/.venv/Lib/site-packages.
    $backendArgs = @("-S", "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "$BackendPort")
    $useIsolatedSystemFallback = $true
}

$envKeys = @("PYTHONNOUSERSITE", "PYTHONPATH", "VITE_STASIS_API_BASE_URL")
$savedEnv = @{}
foreach ($key in $envKeys) {
    $envItemPath = "Env:$key"
    if (Test-Path $envItemPath) {
        $savedEnv[$key] = @{ Exists = $true; Value = (Get-Item -Path $envItemPath).Value }
    } else {
        $savedEnv[$key] = @{ Exists = $false; Value = $null }
    }
}

$startedProcesses = New-Object System.Collections.Generic.List[System.Diagnostics.Process]

try {
    $env:VITE_STASIS_API_BASE_URL = "/api/v1"

    if ($Mode -eq "preview") {
        Write-Host "Building production frontend bundle with VITE_STASIS_API_BASE_URL='/api/v1'..."
        Push-Location $RepoRoot
        try {
            & $npmCmd.Source run build
            if ($LASTEXITCODE -ne 0) {
                throw "Frontend production build failed with exit code $LASTEXITCODE."
            }
        } finally {
            Pop-Location
        }
    }

    if ($useIsolatedSystemFallback) {
        $env:PYTHONNOUSERSITE = "1"
        $env:PYTHONPATH = "$BackendDir;$VenvSitePackages"
    }

    Write-Host "Starting FastAPI backend on http://127.0.0.1:$BackendPort..."
    $backendProc = Start-Process -FilePath $backendPythonExe -ArgumentList $backendArgs -WorkingDirectory $BackendDir -PassThru
    $startedProcesses.Add($backendProc)

    $null = Wait-HttpOk -Url "http://127.0.0.1:$BackendPort/api/v1/health" -TimeoutSeconds 25
    Write-Host "FastAPI health check passed on http://127.0.0.1:$BackendPort/api/v1/health (PID $($backendProc.Id))."

    if ($Mode -eq "preview") {
        Write-Host "Starting Vite preview server (dist/ intermediate preview) on http://127.0.0.1:$FrontendPort..."
        $frontendArgs = @("run", "preview", "--", "--host", "127.0.0.1", "--port", "$FrontendPort", "--strictPort", "--bypass-lock")
    } else {
        Write-Host "Starting Vite dev server on http://127.0.0.1:$FrontendPort..."
        $frontendArgs = @("run", "dev", "--", "--host", "127.0.0.1", "--port", "$FrontendPort", "--strictPort", "--bypass-lock")
    }

    $frontendProc = Start-Process -FilePath $npmCmd.Source -ArgumentList $frontendArgs -WorkingDirectory $RepoRoot -PassThru
    $startedProcesses.Add($frontendProc)

    $proxiedHealth = Wait-HttpOk -Url "http://127.0.0.1:$FrontendPort/api/v1/health" -TimeoutSeconds 30
    Write-Host "Frontend proxy health check passed on http://127.0.0.1:$FrontendPort/api/v1/health (PID $($frontendProc.Id))."
    Write-Host $proxiedHealth.Content

    if ($Mode -eq "preview") {
        Write-Host "Note: vite preview serves dist/ as an intermediate local preview server, not a final hardened production web server."
    }

    $tailscaleExe = Resolve-TailscaleExecutable
    if ($EnableTailscaleServe) {
        if (-not $tailscaleExe) {
            throw "Tailscale CLI was not found on PATH or at C:\Program Files\Tailscale\tailscale.exe."
        }
        $serveStatus = (& $tailscaleExe serve status 2>&1) -join [Environment]::NewLine
        if ($LASTEXITCODE -ne 0) {
            throw "Could not query Tailscale Serve status: $serveStatus"
        }
        if ($serveStatus.Trim() -ne "No serve config") {
            Write-Host "Existing Tailscale Serve configuration detected; preserving it unchanged:"
            Write-Host $serveStatus
        } else {
            Write-Host "Configuring private Tailscale Serve (never Funnel) to forward HTTPS -> http://127.0.0.1:$FrontendPort..."
            & $tailscaleExe serve --bg $FrontendPort
            if ($LASTEXITCODE -ne 0) {
                throw "tailscale serve --bg $FrontendPort failed with exit code $LASTEXITCODE."
            }
            & $tailscaleExe serve status
        }
    } else {
        $tailscaleCmdHint = if ($tailscaleExe) { "& `"$tailscaleExe`"" } else { "tailscale" }
        Write-Host "Tailscale Serve was not modified (opt-in via -EnableTailscaleServe)."
        Write-Host "To inspect or enable private HTTPS on your tailnet (do not use Funnel):"
        Write-Host "  $tailscaleCmdHint serve status"
        Write-Host "  $tailscaleCmdHint serve --bg $FrontendPort"
    }
} catch {
    foreach ($proc in $startedProcesses) {
        if ($proc -and -not $proc.HasExited) {
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        }
    }
    throw
} finally {
    foreach ($key in $envKeys) {
        $state = $savedEnv[$key]
        $envItemPath = "Env:$key"
        if ($state.Exists) {
            Set-Item -Path $envItemPath -Value $state.Value
        } elseif (Test-Path $envItemPath) {
            Remove-Item -Path $envItemPath -ErrorAction SilentlyContinue
        }
    }
}
