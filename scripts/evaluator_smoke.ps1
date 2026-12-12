<#
.SYNOPSIS
    Live smoke test for STASIS.ai Public Evaluator Mode (http://127.0.0.1:8001).

.DESCRIPTION
    Verifies a running Public Evaluator Mode server and read-only PostgreSQL demo database:
      1. Public health endpoints return strictly {"status":"ok"} and strict CSP headers are present.
      2. /docs and /openapi.json are disabled/blocked both unauthenticated and authenticated.
      3. Wrong password returns 401; real shared evaluator password returns 200 and sets HttpOnly session cookie.
      4. Authenticated GET /api/auth/session, GET /api/v1/documents/, GET /api/v1/documents/{id}/chunks,
         POST /api/v1/documents/compare, and a live POST /api/v1/copilot/ query succeed.
      5. Disabled/read-only routes return 403 (upload, delete, findings/compare).
      6. The configured STASIS_EVALUATOR_DATABASE_URL fails write/DDL attempts (SELECT-only Postgres role).
      7. Logout invalidates the session (subsequent /api/auth/session returns 401).

    Never logs or echoes passwords, cookies, or database credentials.

.EXAMPLE
    $env:STASIS_EVALUATOR_PASSWORD = "<20+-char password>"
    $env:STASIS_EVALUATOR_DATABASE_URL = "postgresql+psycopg://stasis_evaluator_ro:<pw>@127.0.0.1:5432/stasis_demo"
    .\scripts\evaluator_smoke.ps1
#>
[CmdletBinding()]
param(
    [string]$BaseUrl = "http://127.0.0.1:8001",
    [string]$Password = $env:STASIS_EVALUATOR_PASSWORD,
    [string]$EvaluatorDatabaseUrl = $env:STASIS_EVALUATOR_DATABASE_URL,
    [string]$CopilotQuery = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Net.Http

$NormalizedBase = $BaseUrl.TrimEnd("/")

function Read-SecretIfMissing {
    param([string]$CurrentValue, [string]$PromptLabel)
    if (-not [string]::IsNullOrWhiteSpace($CurrentValue)) {
        return $CurrentValue
    }
    $secure = Read-Host -Prompt $PromptLabel -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    }
    finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

$ResolvedPassword = Read-SecretIfMissing -CurrentValue $Password -PromptLabel "Enter STASIS_EVALUATOR_PASSWORD"
if ([string]::IsNullOrWhiteSpace($ResolvedPassword)) {
    throw "Evaluator password is required to run the smoke test."
}

$CookieContainer = New-Object System.Net.CookieContainer
$Handler = New-Object System.Net.Http.HttpClientHandler
$Handler.CookieContainer = $CookieContainer
$Handler.UseCookies = $true
$Handler.AllowAutoRedirect = $false

$Client = New-Object System.Net.Http.HttpClient($Handler)
$Client.Timeout = [TimeSpan]::FromSeconds(120)

$Passed = 0

function Invoke-SmokeRequest {
    param(
        [Parameter(Mandatory = $true)][string]$Method,
        [Parameter(Mandatory = $true)][string]$Path,
        [string]$JsonBody = "",
        [hashtable]$Headers = @{},
        [System.Net.Http.HttpContent]$RawContent = $null
    )

    $request = New-Object System.Net.Http.HttpRequestMessage(
        ([System.Net.Http.HttpMethod]::new($Method)),
        "$NormalizedBase$Path"
    )
    foreach ($key in $Headers.Keys) {
        [void]$request.Headers.TryAddWithoutValidation($key, $Headers[$key])
    }
    if ($null -ne $RawContent) {
        $request.Content = $RawContent
    }
    elseif (-not [string]::IsNullOrEmpty($JsonBody)) {
        $request.Content = New-Object System.Net.Http.StringContent(
            $JsonBody,
            [System.Text.Encoding]::UTF8,
            "application/json"
        )
    }

    $response = $Client.SendAsync($request).GetAwaiter().GetResult()
    $bodyText = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    return [PSCustomObject]@{
        StatusCode = [int]$response.StatusCode
        Headers    = $response.Headers
        Body       = $bodyText
    }
}

function Assert-Check {
    param(
        [Parameter(Mandatory = $true)][bool]$Condition,
        [Parameter(Mandatory = $true)][string]$Message
    )
    if (-not $Condition) {
        throw "SMOKE TEST FAILED: $Message"
    }
    $script:Passed++
    Write-Host "[PASS] $Message" -ForegroundColor Green
}

try {
    Write-Host "Running live STASIS.ai Evaluator Mode smoke tests against $NormalizedBase ..."

    # 1. Public UI & strict CSP headers
    $homeResp = Invoke-SmokeRequest -Method "GET" -Path "/"
    Assert-Check ($homeResp.StatusCode -eq 200) "GET / returned 200"
    [System.Collections.Generic.IEnumerable[string]]$cspValues = $null
    if ($homeResp.Headers.TryGetValues("Content-Security-Policy", [ref]$cspValues)) {
        $cspHeader = $cspValues -join "; "
    }
    else {
        $cspHeader = ""
    }
    Assert-Check ($cspHeader.Contains("style-src 'self'") -and -not $cspHeader.Contains("unsafe-inline")) "GET / enforces strict style-src 'self' CSP"

    # 2. Sanitized health endpoints
    foreach ($healthPath in @("/health", "/api/v1/health")) {
        $h = Invoke-SmokeRequest -Method "GET" -Path $healthPath
        Assert-Check ($h.StatusCode -eq 200) "GET $healthPath returned 200"
        $parsedHealth = $h.Body | ConvertFrom-Json
        $healthProps = @($parsedHealth.PSObject.Properties.Name)
        Assert-Check ($healthProps.Count -eq 1 -and $parsedHealth.status -eq "ok") "GET $healthPath returns strictly {status: ok}"
    }

    # 3. Unauthenticated /docs and /openapi.json disabled/blocked
    foreach ($docPath in @("/docs", "/openapi.json")) {
        $d = Invoke-SmokeRequest -Method "GET" -Path $docPath
        Assert-Check ($d.StatusCode -in @(401, 403, 404)) "Unauthenticated GET $docPath blocked ($($d.StatusCode))"
    }

    # 4. Login with wrong password -> 401
    $wrongBody = (@{ password = "invalid-smoke-password-0000" } | ConvertTo-Json -Compress)
    $wrongResp = Invoke-SmokeRequest -Method "POST" -Path "/api/auth/login" -JsonBody $wrongBody -Headers @{ "X-Requested-With" = "STASIS" }
    Assert-Check ($wrongResp.StatusCode -eq 401) "Wrong password rejected with 401"

    # 5. Login with valid password -> 200 + HttpOnly cookie + /api/auth/session
    $goodBody = (@{ password = $ResolvedPassword } | ConvertTo-Json -Compress)
    $goodResp = Invoke-SmokeRequest -Method "POST" -Path "/api/auth/login" -JsonBody $goodBody -Headers @{ "X-Requested-With" = "STASIS" }
    Assert-Check ($goodResp.StatusCode -eq 200) "Valid evaluator password login returned 200"

    [System.Collections.Generic.IEnumerable[string]]$setCookieValues = $null
    $hasHttpOnly = $false
    $hasSecureFlag = $false
    if ($goodResp.Headers.TryGetValues("Set-Cookie", [ref]$setCookieValues)) {
        $cookieLine = $setCookieValues -join "; "
        $hasHttpOnly = $cookieLine -match "HttpOnly"
        $hasSecureFlag = $cookieLine -match "(?i)\bSecure\b"
    }
    Assert-Check $hasHttpOnly "Login response sets HttpOnly session cookie"

    $sessionResp = Invoke-SmokeRequest -Method "GET" -Path "/api/auth/session"
    if ($sessionResp.StatusCode -eq 401 -and $hasSecureFlag -and $NormalizedBase.StartsWith("http://")) {
        throw "GET /api/auth/session returned 401 because the Secure cookie flag prevented HttpClient from sending the cookie over plain http://. Set STASIS_EVALUATOR_COOKIE_SECURE=false for local HTTP testing (and revert to true before Tailscale Funnel exposure)."
    }
    Assert-Check ($sessionResp.StatusCode -eq 200) "GET /api/auth/session authenticated returned 200"
    $sessionJson = $sessionResp.Body | ConvertFrom-Json
    Assert-Check ($sessionJson.role -eq "evaluator") "Session role equals 'evaluator'"

    # 6. Authenticated /docs and /openapi.json remain disabled/blocked
    foreach ($docPath in @("/docs", "/openapi.json")) {
        $dAuth = Invoke-SmokeRequest -Method "GET" -Path $docPath
        Assert-Check ($dAuth.StatusCode -in @(403, 404)) "Authenticated GET $docPath blocked ($($dAuth.StatusCode))"
    }

    # 7. Read-only document list & chunks
    $docsResp = Invoke-SmokeRequest -Method "GET" -Path "/api/v1/documents/"
    Assert-Check ($docsResp.StatusCode -eq 200) "GET /api/v1/documents/ returned 200"
    $docsJson = $docsResp.Body | ConvertFrom-Json
    $docItems = @($docsJson.items)
    Assert-Check ($docItems.Count -ge 1) "Demo database contains at least 1 document ($($docItems.Count) found)"

    $firstDoc = $docItems[0]
    $firstDocId = [string]$firstDoc.id
    $chunksResp = Invoke-SmokeRequest -Method "GET" -Path "/api/v1/documents/$firstDocId/chunks"
    Assert-Check ($chunksResp.StatusCode -eq 200) "GET /api/v1/documents/{id}/chunks returned 200"
    $chunksJson = $chunksResp.Body | ConvertFrom-Json
    Assert-Check (@($chunksJson.items).Count -ge 1) "Document '$($firstDoc.title)' has indexed chunks ($(@($chunksJson.items).Count))"

    # 8. Document comparison endpoint
    if ($docItems.Count -ge 2) {
        $comparePayload = (@{
            baseDocumentId   = [string]$docItems[0].id
            targetDocumentId = [string]$docItems[1].id
            includeUnchanged = $false
        } | ConvertTo-Json -Compress)
        $compareResp = Invoke-SmokeRequest -Method "POST" -Path "/api/v1/documents/compare" -JsonBody $comparePayload -Headers @{ "X-Requested-With" = "STASIS" }
        Assert-Check ($compareResp.StatusCode -eq 200) "POST /api/v1/documents/compare returned 200 across two demo documents"
    }
    else {
        $comparePayload = (@{
            baseDocumentId   = $firstDocId
            targetDocumentId = $firstDocId
            includeUnchanged = $false
        } | ConvertTo-Json -Compress)
        $compareResp = Invoke-SmokeRequest -Method "POST" -Path "/api/v1/documents/compare" -JsonBody $comparePayload -Headers @{ "X-Requested-With" = "STASIS" }
        Assert-Check ($compareResp.StatusCode -in @(200, 422)) "POST /api/v1/documents/compare reachable with single demo document (status=$($compareResp.StatusCode))"
    }

    # 9. Live Copilot query against real Postgres + Ollama
    $targetDomain = if ($firstDoc.domain) { [string]$firstDoc.domain } else { "legal" }
    $effectiveQuery = $CopilotQuery
    if ([string]::IsNullOrWhiteSpace($effectiveQuery)) {
        if ($targetDomain -eq "academic") {
            $effectiveQuery = "What is scaled dot-product attention?"
        }
        else {
            $effectiveQuery = "What are the key statutory provisions in this document?"
        }
    }
    $copilotPayload = (@{
        query       = $effectiveQuery
        domain      = $targetDomain
        documentIds = @($firstDocId)
    } | ConvertTo-Json -Compress)
    $copilotWatch = [System.Diagnostics.Stopwatch]::StartNew()
    $copilotResp = Invoke-SmokeRequest -Method "POST" -Path "/api/v1/copilot/" -JsonBody $copilotPayload -Headers @{ "X-Requested-With" = "STASIS" }
    $copilotWatch.Stop()
    Assert-Check ($copilotResp.StatusCode -eq 200) "POST /api/v1/copilot/ returned 200 in $([Math]::Round($copilotWatch.Elapsed.TotalSeconds, 2))s"
    $copilotJson = $copilotResp.Body | ConvertFrom-Json
    $citationCount = @($copilotJson.citations).Count
    Write-Host "      Copilot abstentionTriggered=$($copilotJson.abstentionTriggered) citations=$citationCount" -ForegroundColor Cyan

    # 10. Read-only enforcement: 403 on upload, delete, and findings/compare
    $boundary = "----StasisSmokeBoundary" + [Guid]::NewGuid().ToString("N")
    $multipartBody = "--$boundary`r`nContent-Disposition: form-data; name=`"file`"; filename=`"smoke.pdf`"`r`nContent-Type: application/pdf`r`n`r`n%PDF-1.4 smoke`r`n--$boundary--`r`n"
    $uploadContent = New-Object System.Net.Http.StringContent($multipartBody, [System.Text.Encoding]::ASCII)
    $uploadContent.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse("multipart/form-data; boundary=$boundary")
    $uploadResp = Invoke-SmokeRequest -Method "POST" -Path "/api/v1/documents/upload" -RawContent $uploadContent -Headers @{ "X-Requested-With" = "STASIS" }
    Assert-Check ($uploadResp.StatusCode -eq 403) "POST /api/v1/documents/upload blocked with 403"

    $deleteResp = Invoke-SmokeRequest -Method "DELETE" -Path "/api/v1/documents/$firstDocId" -Headers @{ "X-Requested-With" = "STASIS" }
    Assert-Check ($deleteResp.StatusCode -eq 403) "DELETE /api/v1/documents/{id} blocked with 403"

    $findingsCompareResp = Invoke-SmokeRequest -Method "POST" -Path "/api/v1/findings/compare" -JsonBody '{"left":{},"right":{}}' -Headers @{ "X-Requested-With" = "STASIS" }
    Assert-Check ($findingsCompareResp.StatusCode -eq 403) "POST /api/v1/findings/compare blocked with 403"

    # 11. Read-only Postgres role write-denial probe (never logs credentials)
    $ResolvedDbUrl = $EvaluatorDatabaseUrl
    if ([string]::IsNullOrWhiteSpace($ResolvedDbUrl)) {
        Write-Host "[SKIP] Read-only DB role write probe skipped (set STASIS_EVALUATOR_DATABASE_URL or -EvaluatorDatabaseUrl to verify)." -ForegroundColor Yellow
    }
    else {
        $repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
        $backendDir = Join-Path $repoRoot "backend"
        $venvSite = Join-Path $backendDir ".venv\Lib\site-packages"
        $prevNoUserSite = $env:PYTHONNOUSERSITE
        $prevPythonPath = $env:PYTHONPATH
        $prevCheckDb = $env:STASIS_SMOKE_DB_URL
        try {
            $env:PYTHONNOUSERSITE = "1"
            $env:PYTHONPATH = "$backendDir;$venvSite"
            $env:STASIS_SMOKE_DB_URL = $ResolvedDbUrl.Replace("postgresql+psycopg://", "postgresql://")
            $roProbeScript = @'
import os, sys
import psycopg
url = os.environ["STASIS_SMOKE_DB_URL"]
with psycopg.connect(url, connect_timeout=5) as conn:
    with conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) FROM documents;")
        doc_count = cur.fetchone()[0]
        try:
            cur.execute("CREATE TABLE _stasis_smoke_ro_probe (id INT);")
            print("UNEXPECTED_DDL_WRITE_SUCCEEDED")
            sys.exit(2)
        except psycopg.errors.InsufficientPrivilege:
            conn.rollback()
        try:
            cur.execute("DELETE FROM documents WHERE id = '__nonexistent_smoke_id__';")
            print("UNEXPECTED_DML_WRITE_SUCCEEDED")
            sys.exit(3)
        except psycopg.errors.InsufficientPrivilege:
            conn.rollback()
        print(f"READ_ONLY_VERIFIED docs={doc_count}")
'@
            $probeOutput = $roProbeScript | python -S -
            Assert-Check ($LASTEXITCODE -eq 0 -and ($probeOutput -match "READ_ONLY_VERIFIED")) "Read-only Postgres role allows SELECT and rejects CREATE/DELETE ($probeOutput)"
        }
        finally {
            $env:PYTHONNOUSERSITE = $prevNoUserSite
            $env:PYTHONPATH = $prevPythonPath
            if ($null -eq $prevCheckDb) {
                Remove-Item Env:STASIS_SMOKE_DB_URL -ErrorAction SilentlyContinue
            }
            else {
                $env:STASIS_SMOKE_DB_URL = $prevCheckDb
            }
        }
    }

    # 12. Logout invalidates session
    $logoutResp = Invoke-SmokeRequest -Method "POST" -Path "/api/auth/logout" -JsonBody "{}" -Headers @{ "X-Requested-With" = "STASIS" }
    Assert-Check ($logoutResp.StatusCode -eq 200) "POST /api/auth/logout returned 200"
    $afterLogoutResp = Invoke-SmokeRequest -Method "GET" -Path "/api/auth/session"
    Assert-Check ($afterLogoutResp.StatusCode -eq 401) "GET /api/auth/session after logout returns 401"

    Write-Host "`nAll $Passed live smoke checks passed." -ForegroundColor Green
}
finally {
    $ResolvedPassword = $null
    $Client.Dispose()
    $Handler.Dispose()
}
