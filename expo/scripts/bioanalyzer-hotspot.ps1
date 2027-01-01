<#
.SYNOPSIS
    BioAnalyzer Windows + WSL + iPhone Hotspot diagnostic and startup script.

.DESCRIPTION
    Supports two modes:
      -CheckOnly (default): Read-only environment diagnosis (no system or process changes).
      -Start: Safely starts WSL FastAPI (8000), Expo Go Metro LAN (8081), and Expo Web (8082)
              if not already running, repairs stale portproxy rules (when run as Admin),
              and verifies all endpoints.

    Safety guarantees:
      - Never prints, logs, or modifies Supabase credentials or .env secrets.
      - Never modifies application source code, dependencies, or Git state.
      - Never disables Windows Firewall or creates unrestricted Public rules.

.EXAMPLE
    .\scripts\bioanalyzer-hotspot.ps1 -CheckOnly
    .\scripts\bioanalyzer-hotspot.ps1 -Start
#>
[CmdletBinding(DefaultParameterSetName = 'Check')]
param(
    [Parameter(ParameterSetName = 'Check')]
    [switch]$CheckOnly,

    [Parameter(ParameterSetName = 'Start')]
    [switch]$Start,

    [string]$WslDistro = 'Ubuntu',
    [string]$BackendDir = '/home/arshav_/BioAnalyzer-Backend',
    [string]$CondaPython = '/home/arshav_/miniconda3/envs/bioanalyzer-rosetta/bin/python',
    [string]$EnvSourcePath = (Join-Path $env:USERPROFILE 'Desktop\BioAnalyzer-Expo-SDK58\.env')
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not $Start) {
    $CheckOnly = $true
}

$ExpoDir = Split-Path -Parent $PSScriptRoot
$Results = New-Object System.Collections.Generic.List[object]

function Add-CheckResult {
    param(
        [ValidateSet('PASS', 'FAIL', 'ACTION REQUIRED')]
        [string]$Status,
        [string]$Check,
        [string]$Details
    )
    $Results.Add([PSCustomObject]@{
        Status  = $Status
        Check   = $Check
        Details = $Details
    })
}

function Test-IsAdministrator {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-ListeningPortInfo {
    param([int]$Port)
    $lines = netstat -ano | Select-String -Pattern (":$Port\s+.*LISTENING")
    $items = @()
    foreach ($m in $lines) {
        $text = $m.Line.Trim()
        $parts = $text -split '\s+'
        if ($parts.Length -ge 5) {
            $items += [PSCustomObject]@{
                LocalEndpoint = $parts[1]
                Pid           = $parts[-1]
            }
        }
    }
    return $items
}

function Test-HttpEndpoint {
    param(
        [string]$Url,
        [string]$Method = 'GET',
        [hashtable]$Headers = @{},
        [int]$TimeoutSec = 4
    )
    try {
        $req = [System.Net.HttpWebRequest]::Create($Url)
        $req.Method = $Method
        $req.Timeout = $TimeoutSec * 1000
        foreach ($k in $Headers.Keys) {
            if ($k -eq 'Accept') { $req.Accept = $Headers[$k] }
            else { $req.Headers.Add($k, $Headers[$k]) }
        }
        $resp = [System.Net.HttpWebResponse]$req.GetResponse()
        $code = [int]$resp.StatusCode
        $acao = $resp.Headers['Access-Control-Allow-Origin']
        $resp.Close()
        return [PSCustomObject]@{ Ok = ($code -ge 200 -and $code -lt 400); StatusCode = $code; Acao = $acao; Error = $null }
    } catch [System.Net.WebException] {
        $webEx = $_.Exception
        if ($webEx.Response) {
            $resp = [System.Net.HttpWebResponse]$webEx.Response
            $code = [int]$resp.StatusCode
            $resp.Close()
            return [PSCustomObject]@{ Ok = $false; StatusCode = $code; Acao = $null; Error = "HTTP $code" }
        }
        return [PSCustomObject]@{ Ok = $false; StatusCode = 0; Acao = $null; Error = $webEx.Message }
    } catch {
        return [PSCustomObject]@{ Ok = $false; StatusCode = 0; Acao = $null; Error = $_.Exception.Message }
    }
}

$isAdmin = Test-IsAdministrator
$modeLabel = if ($Start) { 'START + VERIFY' } else { 'CHECK ONLY (READ-ONLY)' }
Write-Host ""
Write-Host "=== BioAnalyzer Hotspot Environment ($modeLabel) ===" -ForegroundColor Cyan
Write-Host "Expo Workspace : $ExpoDir"
Write-Host "WSL Backend    : [$WslDistro] $BackendDir"
Write-Host "Admin Shell    : $isAdmin"
Write-Host ""

# 1. Detect active Windows Wi-Fi adapter & iPhone Hotspot IPv4
$wifiIpObj = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.InterfaceAlias -eq 'Wi-Fi' -and $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
    Select-Object -First 1

$wifiProfile = Get-NetConnectionProfile -InterfaceAlias 'Wi-Fi' -ErrorAction SilentlyContinue | Select-Object -First 1
$hotspotIp = if ($wifiIpObj) { $wifiIpObj.IPAddress } else { $null }
$profileName = if ($wifiProfile) { $wifiProfile.Name } else { 'Unknown' }
$profileCat = if ($wifiProfile) { [string]$wifiProfile.NetworkCategory } else { 'Unknown' }

if (-not $hotspotIp) {
    Add-CheckResult 'FAIL' 'Wi-Fi IPv4' 'No active IPv4 address found on Wi-Fi adapter. Connect laptop to iPhone Personal Hotspot.'
} elseif ($hotspotIp -like '172.20.10.*' -or $profileName -match 'iPhone') {
    Add-CheckResult 'PASS' 'iPhone Hotspot Wi-Fi' "IPv4=$hotspotIp | SSID='$profileName' | Profile=$profileCat"
} else {
    Add-CheckResult 'ACTION REQUIRED' 'iPhone Hotspot Wi-Fi' "Wi-Fi IPv4=$hotspotIp (SSID='$profileName', Profile=$profileCat) does not look like an iPhone Personal Hotspot (expected 172.20.10.x)."
}

# 2. Discover current WSL IPv4 dynamically
$wslIp = $null
try {
    $wslRaw = (& wsl -d $WslDistro -- hostname -I 2>$null)
    if ($LASTEXITCODE -eq 0 -and $wslRaw) {
        $wslIp = ($wslRaw.Trim() -split '\s+')[0]
    }
} catch {}

if ($wslIp) {
    Add-CheckResult 'PASS' 'WSL IPv4' "Distro='$WslDistro' | IPv4=$wslIp"
} else {
    Add-CheckResult 'FAIL' 'WSL IPv4' "Could not query IPv4 from WSL distro '$WslDistro'."
}

# 3. Check IP Helper service (iphlpsvc)
$iphlp = Get-Service -Name iphlpsvc -ErrorAction SilentlyContinue
if ($iphlp -and $iphlp.Status -eq 'Running') {
    Add-CheckResult 'PASS' 'IP Helper (iphlpsvc)' "Status=$($iphlp.Status), StartType=$($iphlp.StartType)"
} else {
    Add-CheckResult 'ACTION REQUIRED' 'IP Helper (iphlpsvc)' "Service is not running. Run in Admin PowerShell: Start-Service iphlpsvc"
}

# 4. Inspect and (in -Start mode) repair Windows portproxy rule for port 8000
$proxyRaw = netsh interface portproxy show v4tov4 | Out-String
$existingRules = @()
foreach ($line in ($proxyRaw -split "`r?`n")) {
    if ($line -match '^\s*(\d+\.\d+\.\d+\.\d+)\s+8000\s+(\d+\.\d+\.\d+\.\d+)\s+8000\s*$') {
        $existingRules += [PSCustomObject]@{ ListenAddr = $Matches[1]; ConnectAddr = $Matches[2] }
    }
}

$exactRule = $existingRules | Where-Object { $hotspotIp -and $_.ListenAddr -eq $hotspotIp -and $wslIp -and $_.ConnectAddr -eq $wslIp }
$staleRules = $existingRules | Where-Object { -not ($hotspotIp -and $_.ListenAddr -eq $hotspotIp -and $wslIp -and $_.ConnectAddr -eq $wslIp) }

if ($hotspotIp -and $wslIp) {
    if ($exactRule -and -not $staleRules) {
        Add-CheckResult 'PASS' 'Portproxy (8000)' "${hotspotIp}:8000 -> ${wslIp}:8000"
    } elseif ($Start) {
        if ($isAdmin) {
            foreach ($r in $existingRules) {
                netsh interface portproxy delete v4tov4 listenaddress=$($r.ListenAddr) listenport=8000 | Out-Null
            }
            netsh interface portproxy add v4tov4 listenaddress=$hotspotIp listenport=8000 connectaddress=$wslIp connectport=8000 | Out-Null
            Restart-Service iphlpsvc -ErrorAction SilentlyContinue
            Add-CheckResult 'PASS' 'Portproxy (8000)' "Repaired: ${hotspotIp}:8000 -> ${wslIp}:8000 (iphlpsvc restarted)"
        } else {
            Add-CheckResult 'ACTION REQUIRED' 'Portproxy (8000)' "Rule missing/stale. Re-run with -Start in Administrator PowerShell (or run: netsh interface portproxy add v4tov4 listenaddress=$hotspotIp listenport=8000 connectaddress=$wslIp connectport=8000; Restart-Service iphlpsvc)"
        }
    } else {
        $summary = if ($existingRules) { ($existingRules | ForEach-Object { "$($_.ListenAddr):8000->$($_.ConnectAddr):8000" }) -join ', ' } else { 'none' }
        Add-CheckResult 'ACTION REQUIRED' 'Portproxy (8000)' "Current=[$summary], expected=[${hotspotIp}:8000->${wslIp}:8000]. Run -Start as Administrator to repair."
    }
}

# 5. Check Windows portproxy listener on 8000
if ($hotspotIp) {
    $l8000 = Get-ListeningPortInfo -Port 8000
    $hasHotspotListen = $l8000 | Where-Object { $_.LocalEndpoint -eq "${hotspotIp}:8000" }
    if ($hasHotspotListen) {
        Add-CheckResult 'PASS' 'Port 8000 Hotspot Bind' "Listening on ${hotspotIp}:8000 (PID $($hasHotspotListen.Pid))"
    } elseif ($Start -and $isAdmin) {
        Restart-Service iphlpsvc -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 1
        $l8000Retry = Get-ListeningPortInfo -Port 8000 | Where-Object { $_.LocalEndpoint -eq "${hotspotIp}:8000" }
        if ($l8000Retry) {
            Add-CheckResult 'PASS' 'Port 8000 Hotspot Bind' "Bound ${hotspotIp}:8000 after iphlpsvc restart"
        } else {
            Add-CheckResult 'ACTION REQUIRED' 'Port 8000 Hotspot Bind' "Not listening on ${hotspotIp}:8000. Verify portproxy and run: Restart-Service iphlpsvc (Admin)"
        }
    } else {
        Add-CheckResult 'ACTION REQUIRED' 'Port 8000 Hotspot Bind' "Not listening on ${hotspotIp}:8000. Run 'Restart-Service iphlpsvc' in Administrator PowerShell."
    }
}

# 6. Inspect Firewall rules (read-only)
$fwRaw = netsh advfirewall firewall show rule name=all | Out-String
$has8000Rule = $fwRaw -match 'BioAnalyzer iPhone Hotspot FastAPI' -or $fwRaw -match 'BioAnalyzer FastAPI LAN \(8000\)'
$has8081Rule = $fwRaw -match 'BioAnalyzer Expo Metro LAN \(8081\)'
if ($has8000Rule) {
    Add-CheckResult 'PASS' 'Firewall (8000)' 'Scoped BioAnalyzer inbound rule present for port 8000'
} else {
    Add-CheckResult 'ACTION REQUIRED' 'Firewall (8000)' "No scoped BioAnalyzer rule for port 8000 on $profileCat profile."
}
if ($has8081Rule) {
    if ($profileCat -eq 'Public' -and $fwRaw -notmatch 'BioAnalyzer iPhone Hotspot Metro') {
        Add-CheckResult 'ACTION REQUIRED' 'Firewall (8081)' "Wi-Fi profile is Public; existing 8081 rule is Private-only. If phone cannot load bundle, add scoped rule in Admin PowerShell: New-NetFirewallRule -DisplayName 'BioAnalyzer iPhone Hotspot Metro' -Direction Inbound -Protocol TCP -LocalPort 8081 -LocalAddress $hotspotIp -RemoteAddress 172.20.10.0/28 -Profile Public -Action Allow"
    } else {
        Add-CheckResult 'PASS' 'Firewall (8081)' 'Scoped BioAnalyzer inbound rule present for port 8081'
    }
}

# 7. Check & optionally start WSL FastAPI (8000), Expo Go (8081), Expo Web (8082)
$preHealth = Test-HttpEndpoint -Url 'http://127.0.0.1:8000/api/v1/docking/health' -TimeoutSec 2
$uvicornRunning = $preHealth.Ok -or [bool](Get-ListeningPortInfo -Port 8000 | Where-Object { $_.LocalEndpoint -eq '127.0.0.1:8000' })
if (-not $uvicornRunning) {
    try {
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        $psOut = & wsl -d $WslDistro -- pgrep -af '[u]vicorn api.fastapi_app:app' 2>$null
        $ErrorActionPreference = $prevEap
        if ($LASTEXITCODE -eq 0 -and $psOut) { $uvicornRunning = $true }
    } catch {}
}

if (-not $uvicornRunning -and $Start) {
    Write-Host "Starting WSL FastAPI backend in background..." -ForegroundColor Yellow
    $outLog = Join-Path $env:TEMP 'bioanalyzer-fastapi-out.log'
    $errLog = Join-Path $env:TEMP 'bioanalyzer-fastapi-err.log'
    $wslArgs = @(
        '-d', $WslDistro, '--',
        'setsid', '-f', $CondaPython,
        '-m', 'uvicorn', 'api.fastapi_app:app',
        '--host', '0.0.0.0', '--port', '8000',
        '--app-dir', $BackendDir
    )
    $proc = Start-Process -FilePath 'wsl.exe' -ArgumentList $wslArgs -RedirectStandardOutput $outLog -RedirectStandardError $errLog -WindowStyle Hidden -PassThru
    $proc.WaitForExit(5000) | Out-Null

    $deadline = (Get-Date).AddSeconds(15)
    $ready = $false
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 500
        $probe = Test-HttpEndpoint -Url 'http://127.0.0.1:8000/api/v1/docking/health' -TimeoutSec 2
        if ($probe.Ok) {
            $ready = $true
            break
        }
    }
    if ($ready) {
        Write-Host "FastAPI backend is healthy (HTTP 200 on 127.0.0.1:8000)." -ForegroundColor Green
    } else {
        Write-Host "FastAPI did not respond HTTP 200 within 15s. Recent sanitized log:" -ForegroundColor Red
        foreach ($logPath in @($errLog, $outLog)) {
            if (Test-Path $logPath) {
                Get-Content $logPath -Tail 20 | ForEach-Object {
                    $safe = ($_ -replace 'Bearer\s+[A-Za-z0-9\-_\.]+', 'Bearer [REDACTED]') -replace 'eyJ[A-Za-z0-9\-_\.]+', '[REDACTED_JWT]'
                    Write-Host "  $safe"
                }
            }
        }
    }
}

# Prepare non-secret child startup helper for Expo (loads Supabase vars from .env in child memory without printing)
function Start-ExpoWindow {
    param([int]$Port, [string]$ExpoArgs, [string]$ApiUrl)
    $escapedExpoDir = $ExpoDir.Replace("'", "''")
    $escapedEnvFile = $EnvSourcePath.Replace("'", "''")
    $escapedApiUrl = $ApiUrl.Replace("'", "''")
    $psScript = @"
`$envFile = '$escapedEnvFile'
if (Test-Path `$envFile) {
  Get-Content `$envFile | ForEach-Object {
    if (`$_ -match '^\s*(EXPO_PUBLIC_SUPABASE_URL|EXPO_PUBLIC_SUPABASE_ANON_KEY)\s*=\s*(.+)\s*$') {
      [Environment]::SetEnvironmentVariable(`$Matches[1], `$Matches[2].Trim(), 'Process')
    }
  }
}
`$env:EXPO_PUBLIC_API_URL = '$escapedApiUrl'
Set-Location '$escapedExpoDir'
npx expo $ExpoArgs
"@
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($psScript))
    Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoExit', '-NoProfile', '-EncodedCommand', $encoded) | Out-Null
}

$apiUrlTarget = if ($hotspotIp) { "http://${hotspotIp}:8000" } else { 'http://127.0.0.1:8000' }
$webApiUrl = 'http://127.0.0.1:8000'

$l8081 = Get-ListeningPortInfo -Port 8081
if (-not $l8081 -and $Start) {
    Write-Host "Starting Expo Go Metro (LAN, port 8081) in new window..." -ForegroundColor Yellow
    Start-ExpoWindow -Port 8081 -ExpoArgs 'start --go --lan --port 8081' -ApiUrl $apiUrlTarget
    Start-Sleep -Seconds 4
}

$l8082 = Get-ListeningPortInfo -Port 8082
if (-not $l8082 -and $Start) {
    Write-Host "Starting Expo Web (port 8082) in new window..." -ForegroundColor Yellow
    Start-ExpoWindow -Port 8082 -ExpoArgs 'start --web --port 8082' -ApiUrl $webApiUrl
    Start-Sleep -Seconds 4
}

# 8. Verify HTTP endpoints & CORS preflight
$hLocal = Test-HttpEndpoint -Url 'http://127.0.0.1:8000/api/v1/docking/health'
if ($hLocal.Ok) {
    Add-CheckResult 'PASS' 'FastAPI Health (127.0.0.1:8000)' "HTTP $($hLocal.StatusCode)"
} else {
    Add-CheckResult 'FAIL' 'FastAPI Health (127.0.0.1:8000)' $hLocal.Error
}

if ($hotspotIp) {
    $hHotspot = Test-HttpEndpoint -Url "http://${hotspotIp}:8000/api/v1/docking/health"
    if ($hHotspot.Ok) {
        Add-CheckResult 'PASS' "FastAPI Health (${hotspotIp}:8000)" "HTTP $($hHotspot.StatusCode)"
    } else {
        Add-CheckResult 'FAIL' "FastAPI Health (${hotspotIp}:8000)" $hHotspot.Error
    }
}

$corsCheck = Test-HttpEndpoint -Url 'http://127.0.0.1:8000/api/v1/docking/prepare' -Method 'OPTIONS' -Headers @{
    'Origin'                         = 'http://localhost:8082'
    'Access-Control-Request-Method'  = 'POST'
    'Access-Control-Request-Headers' = 'authorization,content-type'
}
if ($corsCheck.Ok -and $corsCheck.Acao -eq 'http://localhost:8082') {
    Add-CheckResult 'PASS' 'Expo Web CORS Preflight' "HTTP $($corsCheck.StatusCode) | ACAO=$($corsCheck.Acao)"
} else {
    Add-CheckResult 'FAIL' 'Expo Web CORS Preflight' "Error=$($corsCheck.Error) | ACAO=$($corsCheck.Acao)"
}

$l8081After = Get-ListeningPortInfo -Port 8081
$expoGoUrl = if ($hotspotIp) { "http://${hotspotIp}:8081" } else { 'http://127.0.0.1:8081' }
$e8081 = Test-HttpEndpoint -Url $expoGoUrl -Headers @{ 'Accept' = 'application/json'; 'expo-platform' = 'ios' }
if ($l8081After -and $e8081.Ok) {
    Add-CheckResult 'PASS' 'Expo Go Metro (8081)' "Listening & HTTP $($e8081.StatusCode) at $expoGoUrl"
} else {
    Add-CheckResult 'FAIL' 'Expo Go Metro (8081)' "Not reachable ($($e8081.Error))"
}

$l8082After = Get-ListeningPortInfo -Port 8082
$e8082 = Test-HttpEndpoint -Url 'http://localhost:8082' -Headers @{ 'Accept' = 'text/html' }
if ($l8082After -and $e8082.Ok) {
    Add-CheckResult 'PASS' 'Expo Web (8082)' "Listening & HTTP $($e8082.StatusCode) at http://localhost:8082"
} else {
    Add-CheckResult 'FAIL' 'Expo Web (8082)' "Not reachable ($($e8082.Error))"
}

# 9. Print Report
Write-Host "=== Diagnostic & Service Report ===" -ForegroundColor Cyan
$Results | Format-Table -AutoSize -Wrap

$failCount = @($Results | Where-Object { $_.Status -eq 'FAIL' }).Count
$actionCount = @($Results | Where-Object { $_.Status -eq 'ACTION REQUIRED' }).Count

Write-Host "=== Connection URLs ===" -ForegroundColor Cyan
Write-Host "Laptop Expo Web : http://localhost:8082"
if ($hotspotIp) {
    Write-Host "iPhone Expo Go  : exp://${hotspotIp}:8081"
    Write-Host "Backend API URL : http://${hotspotIp}:8000"
} else {
    Write-Host "Backend API URL : http://127.0.0.1:8000"
}
Write-Host ""

if ($failCount -gt 0 -or $actionCount -gt 0) {
    Write-Host "Summary: $failCount FAIL, $actionCount ACTION REQUIRED. Review items above." -ForegroundColor Yellow
    if ($actionCount -gt 0 -and -not $isAdmin) {
        Write-Host "Tip: Run '.\scripts\bioanalyzer-hotspot.ps1 -Start' in an Administrator PowerShell if portproxy or iphlpsvc repair is needed." -ForegroundColor Yellow
    }
    exit 1
}

Write-Host "Summary: All checks PASSED." -ForegroundColor Green
exit 0
