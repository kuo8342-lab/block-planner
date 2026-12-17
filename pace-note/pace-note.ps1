# 步調 Pace・桌面便利貼
# 直接讀你的同步帳號（Firebase），顯示今天的行程和這週任務。
# 更新時機：開啟時、點一下便利貼、每 5 分鐘。不需要開著瀏覽器，也不需要 AI 排程。
# 連結方式：步調 → 設定 → 同步 → 「連結電腦桌面便利貼」，再點一下這張便利貼。
param([switch]$Sync, [switch]$Live, [switch]$Update, [string]$Act, [string]$Snapshot, [string]$FakeNow, [string]$Skin, [string]$DataDir)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$self = $MyInvocation.MyCommand.Path
$dir = if ($DataDir) { $DataDir } else { Join-Path $env:APPDATA 'PaceNote' }
if (-not (Test-Path $dir)) { [void](New-Item -ItemType Directory -Force $dir) }
$dataPath = Join-Path $dir 'data.json'      # last good copy of today's data
$statusPath = Join-Path $dir 'status.json'  # how the last sync went
$linkPath = Join-Path $dir 'link.dat'       # the sign-in, encrypted for this Windows user only
$posPath = Join-Path $dir 'position.json'
$livePath = Join-Path $dir 'live.json'       # the website's live state: open or not, last change, running focus timer
$tokenPath = Join-Path $dir 'token.dat'     # short-lived sign-in token, reused for an hour so quick checks cost one request
$keepPath = Join-Path $dir 'keep-open'     # present = 一直開著: pace-note.vbs starts the note again whenever it closes
$appUrl = 'https://block-planner-beta.vercel.app'
$apiKey = 'AIzaSyADaHf4Xhn6JyGLfaxINxWlwDQV2Vei-Ew'   # the public web config of the Pace Firebase project
$project = 'pace-planner-83998'
$tokenUrl = if ($env:PACE_NOTE_TOKEN_URL) { $env:PACE_NOTE_TOKEN_URL } else { 'https://securetoken.googleapis.com/v1/token' }
$fsUrl = if ($env:PACE_NOTE_FS_URL) { $env:PACE_NOTE_FS_URL } else { 'https://firestore.googleapis.com/v1' }
$syncEvery = 300   # seconds

function Now { if ($FakeNow) { [datetime]::Parse($FakeNow) } else { Get-Date } }
function MondayKey($now) { $now.Date.AddDays(-(([int]$now.DayOfWeek + 6) % 7)).ToString('yyyy-MM-dd') }
function Write-Json($path, $obj) { [System.IO.File]::WriteAllText($path, ($obj | ConvertTo-Json -Depth 30 -Compress), (New-Object System.Text.UTF8Encoding $false)) }
function Read-Json($path) { if (Test-Path $path) { try { return [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8) | ConvertFrom-Json } catch {} }; $null }

# ---------- the sign-in (a Firebase refresh token), kept encrypted with Windows DPAPI ----------
Add-Type -AssemblyName System.Security
function Save-Link([string]$rt, [string]$uid) {
    $plain = [System.Text.Encoding]::UTF8.GetBytes((@{ rt = $rt; uid = $uid } | ConvertTo-Json -Compress))
    [System.IO.File]::WriteAllBytes($linkPath, [System.Security.Cryptography.ProtectedData]::Protect($plain, $null, 'CurrentUser'))
}
function Read-Link {
    if (-not (Test-Path $linkPath)) { return $null }
    try { [System.Text.Encoding]::UTF8.GetString([System.Security.Cryptography.ProtectedData]::Unprotect([System.IO.File]::ReadAllBytes($linkPath), $null, 'CurrentUser')) | ConvertFrom-Json } catch { $null }
}

# ---------- sync worker: runs as its own hidden process so the note never freezes ----------
function Http([string]$url, [string]$method, [string]$body, [string]$contentType, [string]$bearer) {
    $r = [System.Net.HttpWebRequest]::Create($url); $r.Method = $method; $r.Timeout = 20000; $r.ReadWriteTimeout = 20000
    if ($bearer) { $r.Headers.Add('Authorization', "Bearer $bearer") }
    if ($body) { $bytes = [System.Text.Encoding]::UTF8.GetBytes($body); $r.ContentType = $contentType; $r.ContentLength = $bytes.Length; $s = $r.GetRequestStream(); $s.Write($bytes, 0, $bytes.Length); $s.Close() }
    $code = 0; $resp = $null
    try { $resp = $r.GetResponse() } catch [System.Net.WebException] { $resp = $_.Exception.Response; if (-not $resp) { throw } }
    $code = [int]$resp.StatusCode
    $reader = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8); $text = $reader.ReadToEnd(); $reader.Close(); $resp.Close()
    @{ code = $code; text = $text }
}
# Firestore REST value → plain value
function FV($v) {
    if ($null -eq $v) { return $null }
    $n = @($v.PSObject.Properties.Name)
    if ($n -contains 'stringValue') { return [string]$v.stringValue }
    if ($n -contains 'booleanValue') { return [bool]$v.booleanValue }
    if ($n -contains 'integerValue') { return [long]$v.integerValue }
    if ($n -contains 'doubleValue') { return [double]$v.doubleValue }
    if ($n -contains 'timestampValue') { return [string]$v.timestampValue }
    if ($n -contains 'arrayValue') {
        $list = New-Object System.Collections.ArrayList
        if ($v.arrayValue.PSObject.Properties.Name -contains 'values') { foreach ($x in $v.arrayValue.values) { [void]$list.Add((FV $x)) } }
        return , $list.ToArray()
    }
    if ($n -contains 'mapValue') {
        $o = [ordered]@{}
        if ($v.mapValue.PSObject.Properties.Name -contains 'fields') { foreach ($p in $v.mapValue.fields.PSObject.Properties) { $o[$p.Name] = FV $p.Value } }
        return $o
    }
    $null
}
# one synced document → its data (null when missing or deleted)
function DocData($doc) {
    if (-not $doc -or -not ($doc.PSObject.Properties.Name -contains 'fields')) { return $null }
    $f = $doc.fields
    if (($f.PSObject.Properties.Name -contains 'del') -and (FV $f.del)) { return $null }
    if (-not ($f.PSObject.Properties.Name -contains 'd')) { return $null }
    FV $f.d
}
function Arr($x) { if ($null -eq $x) { , @() } else { , @($x) } }

# a sign-in token for Firestore: reuse the saved one while it has 5 minutes left, otherwise trade the link for a new one.
# Returns 'unlinked' / 'relink' when there is nothing to sign in with.
function Get-Auth([bool]$fresh) {
    $link = Read-Link
    if (-not $link -or -not $link.rt -or -not $link.uid) { return 'unlinked' }
    if (-not $fresh -and (Test-Path $tokenPath)) {
        try {
            $c = [System.Text.Encoding]::UTF8.GetString([System.Security.Cryptography.ProtectedData]::Unprotect([System.IO.File]::ReadAllBytes($tokenPath), $null, 'CurrentUser')) | ConvertFrom-Json
            if ($c.uid -eq $link.uid -and [long]$c.exp -gt [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + 300000) { return @{ id = "$($c.id)"; uid = "$($link.uid)" } }
        } catch {}
    }
    $t = Http "$tokenUrl`?key=$apiKey" 'POST' ('grant_type=refresh_token&refresh_token=' + [uri]::EscapeDataString($link.rt)) 'application/x-www-form-urlencoded' $null
    if ($t.code -ge 400 -and $t.code -lt 500) { Remove-Item -Force -ErrorAction SilentlyContinue $tokenPath; return 'relink' }   # signed out, password changed or account deleted
    if ($t.code -ge 500) { throw "token $($t.code)" }
    $tok = $t.text | ConvertFrom-Json
    if ($tok.refresh_token -and $tok.refresh_token -ne $link.rt) { Save-Link $tok.refresh_token $link.uid }
    $exp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + ([int]$tok.expires_in) * 1000
    try { [System.IO.File]::WriteAllBytes($tokenPath, [System.Security.Cryptography.ProtectedData]::Protect([System.Text.Encoding]::UTF8.GetBytes((@{ id = $tok.id_token; exp = $exp; uid = $link.uid } | ConvertTo-Json -Compress)), $null, 'CurrentUser')) } catch {}
    @{ id = "$($tok.id_token)"; uid = "$($link.uid)" }
}
function Get-Doc($auth, [string]$name) {
    $r = Http "$fsUrl/projects/$project/databases/(default)/documents/users/$($auth.uid)/docs/$name" 'GET' $null $null $auth.id
    if ($r.code -eq 404) { return $null }
    if ($r.code -ge 400) { throw "read $name $($r.code)" }
    $r.text | ConvertFrom-Json
}
# the website's live/state document → live.json (plain JSON, so the note can read it quickly)
function Save-Live($doc) {
    $d = $null
    if ($doc -and ($doc.PSObject.Properties.Name -contains 'fields') -and ($doc.fields.PSObject.Properties.Name -contains 'd')) { $d = FV $doc.fields.d }
    Write-Json $livePath ([ordered]@{ fetchedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); d = $d })
}
function Do-Live {
    try {
        $auth = Get-Auth $false; if ($auth -is [string]) { return }
        try { $doc = Get-Doc $auth 'live~state' } catch { if ("$_" -match ' 40[13]$') { $auth = Get-Auth $true; $doc = Get-Doc $auth 'live~state' } else { throw } }
        Save-Live $doc
    } catch {}
}
function Do-Sync {
    $status = @{ state = 'ok'; at = (Get-Date).ToString('o') }
    try {
        $auth = Get-Auth $true
        if ($auth -is [string]) { $status.state = $auth; return }
        $id = $auth.id; $base = "$fsUrl/projects/$project/databases/(default)/documents/users/$($auth.uid)"
        $get = { param($name) DocData (Get-Doc $auth $name) }
        try { Save-Live (Get-Doc $auth 'live~state') } catch {}
        $now = Now; $key = MondayKey $now
        $cfg = & $get 'config~main'
        $week = & $get "weeks~$key"
        # tasks are separate documents: every one whose path starts with tasks/
        $q = @{ structuredQuery = @{ from = @(@{ collectionId = 'docs' }); where = @{ compositeFilter = @{ op = 'AND'; filters = @(
                            @{ fieldFilter = @{ field = @{ fieldPath = 'p' }; op = 'GREATER_THAN_OR_EQUAL'; value = @{ stringValue = 'tasks/' } } },
                            @{ fieldFilter = @{ field = @{ fieldPath = 'p' }; op = 'LESS_THAN'; value = @{ stringValue = 'tasks0' } } }) } } } } | ConvertTo-Json -Depth 12 -Compress
        $r = Http "$base`:runQuery" 'POST' $q 'application/json' $id
        if ($r.code -ge 400) { throw "tasks $($r.code)" }
        $tasks = New-Object System.Collections.ArrayList
        $rows = $r.text | ConvertFrom-Json
        foreach ($row in $rows) {
            if (-not ($row.PSObject.Properties.Name -contains 'document')) { continue }
            $d = DocData $row.document
            if ($d -and -not $d['done']) { [void]$tasks.Add([ordered]@{ title = "$($d['title'])"; due = "$($d['due'])"; showFrom = "$($d['showFrom'])" }) }
        }
        $out = [ordered]@{
            syncedAt = (Get-Date).ToString('o'); weekKey = $key
            skin = if ($cfg) { "$($cfg['skin'])" } else { '' }
            fixed = Arr $(if ($cfg) { $cfg['fixed'] }); special = Arr $(if ($cfg) { $cfg['special'] }); holidays = Arr $(if ($cfg) { $cfg['holidays'] })
            hasWeek = [bool]$week
            blocks = Arr $(if ($week) { $week['blocks'] }); skipFixed = Arr $(if ($week) { $week['skipFixed'] })
            tasks = $tasks.ToArray()
        }
        Write-Json $dataPath $out
    } catch { $status.state = 'offline'; $status.error = "$($_.Exception.Message)" }
    finally { Write-Json $statusPath $status }
}
# ---------- writing from the note: quick add, tick a block, control the focus timer ----------
# plain value → Firestore REST value
function TV($x) {
    if ($null -eq $x) { return @{ nullValue = $null } }
    if ($x -is [string]) { return @{ stringValue = $x } }
    if ($x -is [bool]) { return @{ booleanValue = $x } }
    if ($x -is [int] -or $x -is [long]) { return @{ integerValue = "$x" } }
    if ($x -is [double] -or $x -is [decimal] -or $x -is [single]) {
        if ([math]::Floor([double]$x) -eq [double]$x -and [math]::Abs([double]$x) -lt 9e15) { return @{ integerValue = ([long]$x).ToString() } }
        return @{ doubleValue = [double]$x }
    }
    if ($x -is [System.Collections.IDictionary]) { $f = [ordered]@{}; foreach ($k in @($x.Keys)) { $f["$k"] = TV $x[$k] }; return @{ mapValue = @{ fields = $f } } }
    if ($x -is [pscustomobject]) { $f = [ordered]@{}; foreach ($p in $x.PSObject.Properties) { $f[$p.Name] = TV $p.Value }; return @{ mapValue = @{ fields = $f } } }
    if ($x -is [System.Collections.IEnumerable]) { $vals = New-Object System.Collections.ArrayList; foreach ($y in $x) { [void]$vals.Add((TV $y)) }; return @{ arrayValue = @{ values = $vals.ToArray() } } }
    @{ stringValue = "$x" }
}
# write fields of one synced document; with a mask only those fields change (dotted paths reach inside d)
function Patch-Doc($auth, [string]$name, $fields, [string[]]$mask) {
    $f = [ordered]@{}; foreach ($k in @($fields.Keys)) { $f[$k] = TV $fields[$k] }
    $q = if ($mask) { '?' + (($mask | ForEach-Object { 'updateMask.fieldPaths=' + [uri]::EscapeDataString($_) }) -join '&') } else { '' }
    $r = Http "$fsUrl/projects/$project/databases/(default)/documents/users/$($auth.uid)/docs/$name$q" 'PATCH' (@{ fields = $f } | ConvertTo-Json -Depth 40 -Compress) 'application/json' $auth.id
    if ($r.code -ge 400) { throw "write $name $($r.code)" }
}
function NowMs { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
function NewId { -join ((1..8) | ForEach-Object { '0123456789abcdefghijklmnopqrstuvwxyz'[(Get-Random -Maximum 36)] }) }
function G($o, [string]$k) { if ($null -eq $o) { return $null }; if ($o -is [System.Collections.IDictionary]) { return $o[$k] }; $o.$k }

# the focus timer, same rules as the website: work and break take turns until the work adds up to total;
# with a plan (fitted into a block's time) each round has its own length
function Focus-At($f, [double]$t) {
    $plan = @(); $pl = G $f 'plan'; if ($pl) { $plan = @($pl | ForEach-Object { [double]$_ }) }
    $s = @{ total = [double](G $f 'total'); work = [double](G $f 'work'); brk = [double](G $f 'brk'); single = "$(G $f 'mode')" -eq 'single'; plan = $plan
        phase = "$(G $f 'phase')"; round = [int](G $f 'round'); segStart = [double](G $f 'segStart'); segEnd = [double](G $f 'segEnd'); doneMs = [double](G $f 'doneMs'); finished = $false }
    $guard = 0
    while ($t -ge $s.segEnd -and $guard -lt 300) {
        $guard++
        if ($s.phase -eq 'work') {
            $s.doneMs += $s.segEnd - $s.segStart
            if ($s.doneMs -ge $s.total - 1000) { $s.finished = $true; $s.segStart = $s.segEnd; break }
            $s.phase = 'break'; $s.segStart = $s.segEnd; $s.segEnd = $s.segStart + $s.brk
        } else { $s.round++; $s.phase = 'work'; $s.segStart = $s.segEnd; $s.segEnd = $s.segStart + (Focus-SegLen $s) }
    }
    $s.workMs = $s.doneMs + $(if ($s.phase -eq 'work' -and -not $s.finished) { [math]::Max(0.0, [math]::Min($t, $s.segEnd) - $s.segStart) } else { 0 })
    $s.rounds = if ($plan.Count) { $plan.Count } elseif ($s.single) { 1 } else { [math]::Ceiling($s.total / [math]::Max(1, $s.work)) }
    $s
}
function Focus-SegLen($s) { $left = $s.total - $s.doneMs; $b = if ($s.plan.Count) { if ($s.round -le $s.plan.Count) { $s.plan[$s.round - 1] } else { $left } } elseif ($s.single) { $s.total } else { $s.work }; [math]::Min($b, $left) }
function Focus-Eta($s) {
    $eta = $s.segEnd
    if ($s.plan.Count) { for ($r = $s.round + 1; $r -le $s.plan.Count; $r++) { $eta += $(if ($s.phase -eq 'break' -and $r -eq $s.round + 1) { 0 } else { $s.brk }) + $s.plan[$r - 1] } }
    else { $left = $s.total - $s.doneMs - $(if ($s.phase -eq 'work') { $s.segEnd - $s.segStart } else { 0 }); while ($left -gt 0) { $w = [math]::Min($(if ($s.single) { $s.total } else { $s.work }), $left); $eta += $s.brk + $w; $left -= $w } }
    $eta
}
# 方塊有時段時，專注＋休息都排在這段時間裡（跟網站一樣）
function Focus-Plan([double]$win, $p) {
    $work = [double]$p.work * 60000; $brk = [double]$p.brk * 60000
    if ("$($p.mode)" -eq 'single') { return , @($win) }
    $plan = New-Object System.Collections.ArrayList; $left = $win
    while ($left -gt 0) { $w = [math]::Min($work, $left); $left -= $w; if ($left -lt $brk + 300000) { [void]$plan.Add($w + $left); break }; [void]$plan.Add($w); $left -= $brk }
    , $plan.ToArray()
}

function Act-Result([bool]$ok, [string]$msg) { Write-Json (Join-Path $dir 'act.json') @{ ok = $ok; msg = $msg; at = (NowMs) } }
# record focus minutes on the block (or task), once per timer (focusDone keeps the timer starts already counted)
function Record-Focus($auth, $f, [int]$mins, [bool]$done) {
    $start = [double](G $f 'start'); $id = "$(G $f 'id')"; $taskId = "$(G $f 'taskId')"; $week = "$(G $f 'week')"
    $mark = {
        param($b)
        $log = @(); if ($b['focusDone']) { $log = @($b['focusDone'] | ForEach-Object { [double]$_ }) }
        if ($log -notcontains $start) { if ($mins -gt 0) { $b['actual'] = [long](G $b 'actual') + $mins }; $b['focusDone'] = @(@($log) + $start | Select-Object -Last 5) }
        if ($done) { $b['done'] = $true; foreach ($k in 'skipped', 'failed') { if ($b.Contains($k)) { $b.Remove($k) } } }
    }
    if ($id -and $week) {
        $raw = Get-Doc $auth "weeks~$week"; $d = DocData $raw; if (-not $d) { return }
        $b = @($d['blocks']) | Where-Object { $_ -and "$($_['id'])" -eq $id } | Select-Object -First 1
        if (-not $b) { return }
        & $mark $b
        Patch-Doc $auth "weeks~$week" ([ordered]@{ p = "weeks/$week"; t = (NowMs); d = $d; del = $false }) $null
    } elseif ($taskId) {
        $raw = Get-Doc $auth "tasks~$taskId"; $d = DocData $raw; if (-not $d) { return }
        & $mark $d
        Patch-Doc $auth "tasks~$taskId" ([ordered]@{ p = "tasks/$taskId"; t = (NowMs); d = $d; del = $false }) $null
    }
}
function Guess-Cat([string]$s) {
    if ($s -match '英文|英檢|德文') { return 'lang' }
    if ($s -match '(?i)程式|python|kibo|innoserve|apcs|自主學習|kotlin') { return 'code' }
    if ($s -match '休息|放空|自由|散步') { return 'rest' }
    'study'
}
function Do-Act([string]$b64) {
    try {
        $a = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64)) | ConvertFrom-Json
        $auth = Get-Auth $false; if ($auth -is [string]) { Act-Result $false '請先連結步調'; return }
        $now = [double](NowMs)
        switch ("$($a.op)") {
            'addTask' {
                $id = NewId; $d = [ordered]@{ title = "$($a.title)"; minutes = [int]$a.minutes; cat = (Guess-Cat "$($a.title)"); showFrom = (Now).ToString('yyyy-MM-dd'); due = "$($a.due)"; done = $false; createdAt = (Get-Date).ToUniversalTime().ToString('o') }
                Patch-Doc $auth "tasks~$id" ([ordered]@{ p = "tasks/$id"; t = [long]$now; d = $d; del = $false }) $null
                Act-Result $true "已加入任務「$($a.title)」"
            }
            'addGoal' {
                $id = NewId; $due = "$($a.due)"; $days = 0; if ($due) { $days = [math]::Max(1, [int](([datetime]$due) - (Now).Date).TotalDays) }
                $d = [ordered]@{ title = "$($a.title)"; due = $due; createdAt = (Get-Date).ToUniversalTime().ToString('o'); totalDays = $days }
                Patch-Doc $auth "goals~$id" ([ordered]@{ p = "goals/$id"; t = [long]$now; d = $d; del = $false }) $null
                Act-Result $true "已建立目標「$($a.title)」，步驟可以在步調裡加"
            }
            'blockDone' {
                $raw = Get-Doc $auth "weeks~$($a.week)"; $d = DocData $raw
                $b = @($d['blocks']) | Where-Object { $_ -and "$($_['id'])" -eq "$($a.id)" } | Select-Object -First 1
                if (-not $b) { Act-Result $false '找不到這個方塊，可能已經改過了'; break }
                $b['done'] = $true; foreach ($k in 'skipped', 'failed') { if ($b.Contains($k)) { $b.Remove($k) } }
                Patch-Doc $auth "weeks~$($a.week)" ([ordered]@{ p = "weeks/$($a.week)"; t = [long]$now; d = $d; del = $false }) $null
                Act-Result $true "完成「$($b['name'])」"
            }
            default {
                # focus timer: read the newest state first, then write only the timer fields of live/state
                $live = DocData (Get-Doc $auth 'live~state'); $f = $null; if ($live) { $f = $live['focus'] }
                $active = $false; if ($f) { $active = -not (Focus-At $f $(if ($f['paused']) { [double]$f['paused'] } else { $now })).finished }
                $op = "$($a.op)"; $new = $f; $msg = ''
                if ($op -eq 'start') {
                    if ($active) { Act-Result $false '已經有一個專注在進行'; return }
                    $p = @{ mode = 'split'; work = 25; brk = 10 }; if ($live -and $live['pomo']) { $pp = $live['pomo']; $p = @{ mode = "$($pp['mode'])"; work = [double]$pp['work']; brk = [double]$pp['brk'] } }
                    $mon = [datetime]::ParseExact("$($a.week)", 'yyyy-MM-dd', $null); $hh = "$($a.start)".Split(':')
                    $bs = [DateTimeOffset]::new($mon.AddDays([int]$a.day).AddHours([int]$hh[0]).AddMinutes([int]$hh[1])).ToUnixTimeMilliseconds()
                    $len = [double]$a.minutes * 60000; $win = [math]::Min($len, $bs + $len - $now)
                    $new = [ordered]@{ id = "$($a.id)"; week = "$($a.week)"; taskId = $null; name = "$($a.name)"; mode = "$($p.mode)"; phase = 'work'; round = 1; total = $len
                        work = $p.work * 60000; brk = $p.brk * 60000; doneMs = 0; start = $now; segStart = $now; segEnd = $now; end = $now; plan = $null; paused = $null }
                    if ($win -ge 600000) { $new.plan = Focus-Plan $win $p; $new.total = ($new.plan | Measure-Object -Sum).Sum }
                    $s = Focus-At $new $now; $s.segEnd = $now + (Focus-SegLen $s); $new.segEnd = $s.segEnd; $new.end = Focus-Eta $s
                    $msg = "開始專注「$($a.name)」"
                } elseif (-not $f) { Act-Result $false '目前沒有在專注'; return }
                elseif ($op -eq 'pause' -and -not $f['paused']) {
                    $s = Focus-At $f $now
                    foreach ($k in 'phase', 'round', 'segStart', 'segEnd', 'doneMs') { $f[$k] = $s[$k] }; $f['paused'] = $now; $msg = '已暫停'
                } elseif ($op -eq 'resume' -and $f['paused']) {
                    $dur = $now - [double]$f['paused']
                    foreach ($k in 'start', 'segStart', 'segEnd', 'end') { $f[$k] = [double]$f[$k] + $dur }; $f['paused'] = $null; $msg = '繼續專注'
                } elseif ($op -eq 'skip') {
                    $s = Focus-At $f $now
                    if ($s.phase -eq 'break') { $s.segEnd = $now; $s = Focus-At ([ordered]@{ total = $s.total; work = $s.work; brk = $s.brk; mode = $f['mode']; plan = $f['plan']; phase = $s.phase; round = $s.round; segStart = $s.segStart; segEnd = $s.segEnd; doneMs = $s.doneMs }) $now }
                    foreach ($k in 'phase', 'round', 'segStart', 'segEnd', 'doneMs') { $f[$k] = $s[$k] }; $f['end'] = Focus-Eta $s; $msg = '跳過休息'
                } elseif ($op -in 'stop', 'done', 'finish') {
                    if ($op -eq 'finish' -and [double]$f['start'] -ne [double]$a.start) { return }   # someone else already ended it
                    $t = if ($f['paused']) { [double]$f['paused'] } else { $now }
                    $s = Focus-At $f $t; $mins = [int][math]::Round($s.workMs / 60000)
                    Record-Focus $auth $f $mins ($op -eq 'done')
                    $new = $null; $msg = $(if ($op -eq 'done') { "完成「$($f['name'])」，專注了 $mins 分鐘" } else { "已停止，記下 $mins 分鐘" })
                } else { Act-Result $true ''; return }
                Patch-Doc $auth 'live~state' ([ordered]@{ p = 'live/state'; t = [long]$now; del = $false; d = [ordered]@{ focus = $new; focusBy = 'note'; focusRev = [long]$now } }) @('p', 't', 'del', 'd.focus', 'd.focusBy', 'd.focusRev')
                try { Save-Live (Get-Doc $auth 'live~state') } catch {}
                Act-Result $true $msg
            }
        }
        if ("$($a.op)" -in 'addTask', 'addGoal', 'blockDone', 'stop', 'done', 'finish') { Do-Sync }
    } catch { Act-Result $false "沒有成功：$($_.Exception.Message)" }
}
# ---------- updating itself: the website publishes note/version.json with every release ----------
$updatePath = Join-Path $dir 'update.json'
$noteFiles = 'pace-note.ps1', 'pace-note.vbs'
# one short code for both files; line endings do not count (git and the web server may change them)
function Get-NoteVersion([string]$ps1, [string]$vbs) {
    $latin = [System.Text.Encoding]::GetEncoding(28591)
    $text = $latin.GetString([System.IO.File]::ReadAllBytes($ps1)).Replace("`r", '') + [char]0 + $latin.GetString([System.IO.File]::ReadAllBytes($vbs)).Replace("`r", '')
    $sha = [System.Security.Cryptography.SHA256]::Create()
    (($sha.ComputeHash($latin.GetBytes($text)) | ForEach-Object { $_.ToString('x2') }) -join '').Substring(0, 16)
}
function Do-Update {
    $new = @($noteFiles | ForEach-Object { Join-Path $here ($_ + '.new') })
    try {
        $base = if ($env:PACE_NOTE_BASE) { $env:PACE_NOTE_BASE } else { "$appUrl/note/" }
        $stamp = [DateTime]::UtcNow.Ticks
        $want = "$((Http "$($base)version.json?t=$stamp" 'GET' $null $null $null).text | ConvertFrom-Json | ForEach-Object { $_.version })"
        if ($want -notmatch '^[0-9a-f]{16}$') { throw 'no version' }
        if ($want -eq (Get-NoteVersion (Join-Path $here $noteFiles[0]) (Join-Path $here $noteFiles[1]))) { Write-Json $updatePath @{ state = 'same'; version = $want }; return }
        $web = New-Object Net.WebClient
        for ($i = 0; $i -lt 2; $i++) { $web.DownloadFile("$base$($noteFiles[$i])?t=$stamp", $new[$i]) }
        # only a complete download that matches the published code and is a valid script replaces the running version
        if ((Get-NoteVersion $new[0] $new[1]) -ne $want) { throw 'files do not match version.json yet' }
        $errs = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($new[0], [ref]$null, [ref]$errs)
        if ($errs.Count) { throw 'the new script does not parse' }
        for ($i = 0; $i -lt 2; $i++) { Move-Item -Force $new[$i] (Join-Path $here $noteFiles[$i]) }
        Write-Json $updatePath @{ state = 'updated'; version = $want }
    } catch { Write-Json $updatePath @{ state = 'failed'; error = "$($_.Exception.Message)" } }
    finally { Remove-Item -Force -ErrorAction SilentlyContinue $new }
}
if ($Update) { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12; Do-Update; return }
if ($Sync -or $Live -or $Act) { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12; if ($Act) { Do-Act $Act } elseif ($Sync) { Do-Sync } else { Do-Live }; return }

# ---------- the note ----------
if (-not $Snapshot) {
    $created = $false
    $script:mutex = New-Object System.Threading.Mutex($true, $(if ($DataDir) { 'PaceDesktopNoteTest' } else { 'PaceDesktopNote' }), [ref]$created)
    if (-not $created) { exit 3 }   # already open; 3 tells pace-note.vbs not to keep retrying
}
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml

# every theme of the app: background gradient, text, muted text, accent, second accent, dark or light
$palettes = @{
    default  = @{ bg1 = '#FFFFFF'; bg2 = '#E8EFFA'; fg = '#1E2633'; sub = '#5B6575'; accent = '#2F62C9'; accent2 = '#4FA3F7'; dark = $false }
    night    = @{ bg1 = '#1C2550'; bg2 = '#0A0F1F'; fg = '#EEF1FF'; sub = '#AEB8E6'; accent = '#9DB2FF'; accent2 = '#F1DD8D'; dark = $true }
    sakura   = @{ bg1 = '#FFF7F9'; bg2 = '#FDDCE6'; fg = '#4A2832'; sub = '#8F5A69'; accent = '#DC5A7B'; accent2 = '#F59AB5'; dark = $false }
    ocean    = @{ bg1 = '#F2FBFF'; bg2 = '#BCE3F6'; fg = '#0F3346'; sub = '#3F6A82'; accent = '#0A74B4'; accent2 = '#38BDF8'; dark = $false }
    matcha   = @{ bg1 = '#FAFCF2'; bg2 = '#DDEBCB'; fg = '#2B3921'; sub = '#5E6F4E'; accent = '#4E7A38'; accent2 = '#84CC16'; dark = $false }
    neon     = @{ bg1 = '#151527'; bg2 = '#06060C'; fg = '#E9FBFF'; sub = '#86A0B5'; accent = '#00E5FF'; accent2 = '#FF3D81'; dark = $true }
    sunset   = @{ bg1 = '#FFF8F1'; bg2 = '#FFCDB8'; fg = '#3A2418'; sub = '#7F5F4C'; accent = '#E0603A'; accent2 = '#F59E0B'; dark = $false }
    forest   = @{ bg1 = '#1B3A2B'; bg2 = '#0B1511'; fg = '#E4F1E6'; sub = '#95B09C'; accent = '#7FD18B'; accent2 = '#E8D96A'; dark = $true }
    lavender = @{ bg1 = '#FFFDFF'; bg2 = '#E6D8FF'; fg = '#2E2542'; sub = '#695F82'; accent = '#8A63D2'; accent2 = '#F472B6'; dark = $false }
    aurora   = @{ bg1 = '#0F2A35'; bg2 = '#050D16'; fg = '#E6F6F2'; sub = '#8FB4B4'; accent = '#5EEAD4'; accent2 = '#A78BFA'; dark = $true }
    snow     = @{ bg1 = '#FFFFFF'; bg2 = '#D9E9F7'; fg = '#1D2B3A'; sub = '#546677'; accent = '#3B82C4'; accent2 = '#7DD3FC'; dark = $false }
    coffee   = @{ bg1 = '#FFFAF3'; bg2 = '#E7CFAF'; fg = '#3B2A1F'; sub = '#705D4E'; accent = '#9A6A3F'; accent2 = '#D97706'; dark = $false }
    desert   = @{ bg1 = '#FFFAF0'; bg2 = '#F4D7A2'; fg = '#3D2B17'; sub = '#75603F'; accent = '#C2641F'; accent2 = '#10B981'; dark = $false }
    candy    = @{ bg1 = '#FFFFFF'; bg2 = '#FFD3E7'; fg = '#3A2232'; sub = '#7D5A70'; accent = '#E0559B'; accent2 = '#38BDF8'; dark = $false }
    galaxy   = @{ bg1 = '#1F1340'; bg2 = '#0A0618'; fg = '#ECE6FF'; sub = '#A99BCF'; accent = '#C084FC'; accent2 = '#7DD3FC'; dark = $true }
    autumn   = @{ bg1 = '#FFFAF4'; bg2 = '#F9CF9F'; fg = '#3B2216'; sub = '#7A5A45'; accent = '#C2410C'; accent2 = '#EAB308'; dark = $false }
    rain     = @{ bg1 = '#1A2735'; bg2 = '#0D141C'; fg = '#E1EBF5'; sub = '#8EA3B8'; accent = '#7FB2E5'; accent2 = '#FDE047'; dark = $true }
    ink      = @{ bg1 = '#FDFCF9'; bg2 = '#E4DFD3'; fg = '#1F1F1F'; sub = '#66625A'; accent = '#2B2B2B'; accent2 = '#DC2626'; dark = $false }
}
$catColor = @{ study = '#3A78D6'; preview = '#1F9E84'; code = '#7656D6'; lang = '#E0782D'; exam = '#D9493C'; class = '#A8733F'; swim = '#2A9CCC'; rest = '#4AA83C'; buffer = '#D4AD1C'; care = '#D4598A'; life = '#94A0AE'; school = '#6B7A8A' }
$dayNames = '一', '二', '三', '四', '五', '六', '日'
function ToMin([string]$t) { $p = $t.Split(':'); [int]$p[0] * 60 + [int]$p[1] }
function HM([int]$m) { '{0:00}:{1:00}' -f ([math]::Floor($m / 60) % 24), ($m % 60) }
function Col([string]$c) { [System.Windows.Media.ColorConverter]::ConvertFromString($c) }
function Brush([string]$c) { New-Object System.Windows.Media.SolidColorBrush (Col $c) }
function Alpha([string]$c, [int]$a) { $x = Col $c; Brush ('#{0:X2}{1:X2}{2:X2}{3:X2}' -f $a, $x.R, $x.G, $x.B) }
function Grad([string]$a, [string]$b, [double]$angle) {
    $g = New-Object System.Windows.Media.LinearGradientBrush; $g.StartPoint = '0,0'; $g.EndPoint = $(if ($angle -gt 45) { '0,1' } else { '1,1' })
    [void]$g.GradientStops.Add((New-Object System.Windows.Media.GradientStop (Col $a), 0)); [void]$g.GradientStops.Add((New-Object System.Windows.Media.GradientStop (Col $b), 1)); $g
}

$script:data = $null; $script:dataStamp = [datetime]::MinValue; $script:hint = ''
function Load-Data {
    if (-not (Test-Path $dataPath)) { $script:data = $null; $script:dataStamp = [datetime]::MinValue; return }
    $stamp = (Get-Item $dataPath).LastWriteTimeUtc
    if ($stamp -ne $script:dataStamp) { $script:data = Read-Json $dataPath; $script:dataStamp = $stamp }
}
function Get-Today {
    $d = $script:data; $now = Now
    $dayIdx = ([int]$now.DayOfWeek + 6) % 7
    $key = MondayKey $now; $date = $now.ToString('yyyy-MM-dd')
    $thisWeek = ("$($d.weekKey)" -eq $key)   # a copy from last week only tells us the fixed times
    $blocks = if ($thisWeek) { @($d.blocks) } else { @() }
    $skips = if ($thisWeek) { @($d.skipFixed) } else { @() }
    $hol = @($d.holidays | Where-Object { $_.date -eq $date }) | Select-Object -First 1
    $specials = @($d.special | Where-Object { $_.date -eq $date })
    $replaced = @($specials | ForEach-Object { $_.replaces })
    $items = New-Object System.Collections.ArrayList
    $add = { param($x, $done, $fixed) try { $s = ToMin "$($x.start)"; $e = if ($x.PSObject.Properties.Name -contains 'end' -and $x.end) { ToMin "$($x.end)" } else { $s + [int]$x.minutes }; [void]$items.Add([pscustomobject]@{ s = $s; e = $e; name = "$($x.name)"; cat = "$($x.cat)"; done = $done; fixed = $fixed; id = "$($x.id)"; start = "$($x.start)"; minutes = [int]$x.minutes; day = $dayIdx }) } catch {} }
    foreach ($f in @($d.fixed)) {
        if ($null -eq $f -or $f.day -ne $dayIdx -or $replaced -contains $f.id -or $skips -contains $f.id) { continue }
        if ($hol -and ($f.cat -in 'school', 'care' -or ($f.cat -eq 'life' -and (ToMin "$($f.start)") -lt 1080))) { continue }
        & $add $f $false $true
    }
    foreach ($f in $specials) { if ($skips -notcontains $f.id) { & $add $f $false $true } }
    foreach ($b in $blocks) { if ($null -ne $b -and $b.day -eq $dayIdx -and -not $b.skipped) { & $add $b ([bool]$b.done) $false } }
    $weekEnd = $now.Date.AddDays(6 - $dayIdx).ToString('yyyy-MM-dd')
    $tasks = @($d.tasks | Where-Object { $_ -and "$($_.showFrom)" -le $weekEnd } | Sort-Object { if ($_.due) { $_.due } else { '9999' } })
    [pscustomobject]@{ now = $now; nowMin = $now.Hour * 60 + $now.Minute; items = @($items | Sort-Object s); tasks = $tasks; holiday = $hol; noPlan = (-not $thisWeek -or -not $d.hasWeek); week = $key }
}

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="步調便利貼" Width="344" SizeToContent="Height" WindowStyle="None" AllowsTransparency="True" Background="Transparent"
        ShowInTaskbar="False" ResizeMode="NoResize" Topmost="False" FontFamily="Microsoft JhengHei UI" UseLayoutRounding="True">
  <Window.Resources>
    <Style x:Key="Pill" TargetType="Button">
      <Setter Property="Cursor" Value="Hand"/><Setter Property="Padding" Value="12,0"/><Setter Property="MinHeight" Value="32"/><Setter Property="Margin" Value="0"/><Setter Property="FontSize" Value="12.5"/><Setter Property="FontWeight" Value="SemiBold"/><Setter Property="BorderThickness" Value="0"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border x:Name="B" CornerRadius="10" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}" Padding="{TemplateBinding Padding}" SnapsToDevicePixels="True" RenderTransformOrigin="0.5,0.5">
          <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/></Border>
        <ControlTemplate.Triggers>
          <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="B" Property="Opacity" Value="0.88"/></Trigger>
          <Trigger Property="IsPressed" Value="True"><Setter TargetName="B" Property="RenderTransform"><Setter.Value><ScaleTransform ScaleX="0.96" ScaleY="0.96"/></Setter.Value></Setter></Trigger>
        </ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter>
    </Style>
  </Window.Resources>
  <Grid x:Name="Root" Margin="12,12,12,18">
    <Grid.RenderTransform><TranslateTransform x:Name="Slide" Y="0"/></Grid.RenderTransform>
    <Border x:Name="Note" CornerRadius="20" BorderThickness="1">
      <Border.Effect><DropShadowEffect x:Name="NoteShadow" BlurRadius="22" ShadowDepth="6" Direction="270" Opacity="0.28"/></Border.Effect>
      <Grid>
        <Border x:Name="Glow" CornerRadius="20" Height="140" VerticalAlignment="Top" IsHitTestVisible="False"/>
        <StackPanel Margin="16,14,16,12">
          <DockPanel x:Name="Head" Background="Transparent">
            <Button x:Name="FoldAll" DockPanel.Dock="Right" Style="{StaticResource Pill}" Width="32" Height="32" Padding="0" VerticalAlignment="Top" ToolTip="收起／展開">
              <TextBlock Text="&#xE70D;" FontFamily="Segoe Fluent Icons, Segoe MDL2 Assets" FontSize="12" RenderTransformOrigin="0.5,0.5"><TextBlock.RenderTransform><RotateTransform x:Name="FoldRot" Angle="0"/></TextBlock.RenderTransform></TextBlock>
            </Button>
            <StackPanel Orientation="Horizontal" VerticalAlignment="Bottom">
              <TextBlock x:Name="Clock" FontSize="34" FontWeight="Bold" FontFamily="Segoe UI Semibold"/>
              <StackPanel Margin="10,0,0,5" VerticalAlignment="Bottom">
                <TextBlock x:Name="DateText" FontSize="12.5" FontWeight="Bold"/>
                <TextBlock x:Name="Brand" Text="步調 · PACE" FontSize="9.5" FontWeight="Bold" Opacity="0.75"/>
              </StackPanel>
            </StackPanel>
          </DockPanel>
          <Border x:Name="Accent" Height="3" CornerRadius="2" Margin="0,8,0,0" HorizontalAlignment="Left" Width="64"/>
          <TextBlock x:Name="Holiday" FontSize="12" FontWeight="Bold" Margin="0,8,0,0" Visibility="Collapsed"/>
          <Border x:Name="FocusCard" CornerRadius="16" Padding="14,12" Margin="0,12,0,0" BorderThickness="1" Visibility="Collapsed">
            <Border.Effect><DropShadowEffect x:Name="FocusGlow" BlurRadius="14" ShadowDepth="1" Direction="270" Opacity="0.16"/></Border.Effect>
            <StackPanel>
              <DockPanel>
                <TextBlock x:Name="FRound" DockPanel.Dock="Right" FontSize="11" FontWeight="Bold" Foreground="#DDFFFFFF" VerticalAlignment="Center"/>
                <TextBlock x:Name="FLabel" FontSize="11" FontWeight="Bold" Foreground="#EEFFFFFF"/>
              </DockPanel>
              <TextBlock x:Name="FName" FontSize="15" FontWeight="Bold" Foreground="White" TextWrapping="Wrap" Margin="0,3,0,0"/>
              <TextBlock x:Name="FTime" FontSize="42" FontWeight="Bold" FontFamily="Segoe UI Semibold" Foreground="White" Margin="0,0,0,4"/>
              <Grid Height="6"><Border x:Name="FTrack" CornerRadius="3"/><Border x:Name="FBar" HorizontalAlignment="Left" CornerRadius="3" Background="White" Width="0"/></Grid>
              <TextBlock x:Name="FAll" FontSize="11" Foreground="#E6FFFFFF" Margin="0,7,0,0" TextWrapping="Wrap"/>
              <UniformGrid x:Name="FActs" Rows="1" Margin="-3,12,-3,0"/>
            </StackPanel>
          </Border>
          <Border x:Name="NowCard" CornerRadius="16" Margin="0,10,0,0" ClipToBounds="True">
            <DockPanel>
              <Border x:Name="NowStrip" DockPanel.Dock="Left" Width="5"/>
              <StackPanel Margin="12,10,12,11">
                <TextBlock x:Name="NowLabel" FontSize="10.5" FontWeight="Bold"/>
                <TextBlock x:Name="NowName" FontSize="17" FontWeight="Bold" TextWrapping="Wrap" Margin="0,2,0,0"/>
                <TextBlock x:Name="NowLeft" FontSize="11.5" Margin="0,3,0,0" TextWrapping="Wrap"/>
                <Grid x:Name="NowBarBox" Height="4" Margin="0,8,0,0"><Border x:Name="NowTrack" CornerRadius="2"/><Border x:Name="NowBar" HorizontalAlignment="Left" CornerRadius="2" Width="0"/></Grid>
                <UniformGrid x:Name="NowActs" Rows="1" Margin="-3,10,-3,0"/>
              </StackPanel>
            </DockPanel>
          </Border>
          <StackPanel x:Name="Body">
            <StackPanel.LayoutTransform><ScaleTransform x:Name="BodyScale" ScaleY="1"/></StackPanel.LayoutTransform>
            <DockPanel x:Name="NextHead" Margin="2,14,2,6" Background="Transparent" Cursor="Hand">
              <TextBlock x:Name="NextChev" DockPanel.Dock="Right" Text="&#xE70D;" FontFamily="Segoe Fluent Icons, Segoe MDL2 Assets" FontSize="10" VerticalAlignment="Center" RenderTransformOrigin="0.5,0.5"><TextBlock.RenderTransform><RotateTransform x:Name="NextRot"/></TextBlock.RenderTransform></TextBlock>
              <StackPanel Orientation="Horizontal"><TextBlock x:Name="NextTitle" Text="今天接下來" FontSize="12" FontWeight="Bold"/><Border x:Name="NextBadge" CornerRadius="8" Padding="6,0" Margin="7,0,0,0"><TextBlock x:Name="NextCount" FontSize="10.5" FontWeight="Bold"/></Border></StackPanel>
            </DockPanel>
            <StackPanel x:Name="NextList"><StackPanel.LayoutTransform><ScaleTransform x:Name="NextScale" ScaleY="1"/></StackPanel.LayoutTransform></StackPanel>
            <DockPanel x:Name="TaskHead" Margin="2,12,2,6" Background="Transparent" Cursor="Hand">
              <TextBlock x:Name="TaskChev" DockPanel.Dock="Right" Text="&#xE70D;" FontFamily="Segoe Fluent Icons, Segoe MDL2 Assets" FontSize="10" VerticalAlignment="Center" RenderTransformOrigin="0.5,0.5"><TextBlock.RenderTransform><RotateTransform x:Name="TaskRot"/></TextBlock.RenderTransform></TextBlock>
              <StackPanel Orientation="Horizontal"><TextBlock x:Name="TaskTitle" Text="這週任務" FontSize="12" FontWeight="Bold"/><Border x:Name="TaskBadge" CornerRadius="8" Padding="6,0" Margin="7,0,0,0"><TextBlock x:Name="TaskCount" FontSize="10.5" FontWeight="Bold"/></Border></StackPanel>
            </DockPanel>
            <StackPanel x:Name="TaskList"><StackPanel.LayoutTransform><ScaleTransform x:Name="TaskScale" ScaleY="1"/></StackPanel.LayoutTransform></StackPanel>
            <Border x:Name="AddBox" CornerRadius="14" Margin="0,14,0,0" Padding="5" BorderThickness="1">
              <DockPanel>
                <Button x:Name="AddMode" DockPanel.Dock="Left" Style="{StaticResource Pill}" MinHeight="30" Padding="10,0" ToolTip="切換：任務／目標"><StackPanel Orientation="Horizontal"><TextBlock x:Name="AddModeIcon" Text="&#xE73A;" FontFamily="Segoe Fluent Icons, Segoe MDL2 Assets" FontSize="12" Margin="0,0,6,0" VerticalAlignment="Center"/><TextBlock x:Name="AddModeText" Text="任務" VerticalAlignment="Center"/><TextBlock Text="&#xE70D;" FontFamily="Segoe Fluent Icons, Segoe MDL2 Assets" FontSize="8" Margin="5,1,0,0" VerticalAlignment="Center" Opacity="0.7"/></StackPanel></Button>
                <Button x:Name="AddGo" DockPanel.Dock="Right" Style="{StaticResource Pill}" Width="30" Height="30" MinHeight="30" Padding="0" Margin="6,0,0,0" ToolTip="加入"><TextBlock Text="&#xE710;" FontFamily="Segoe Fluent Icons, Segoe MDL2 Assets" FontSize="13"/></Button>
                <Grid>
                  <TextBox x:Name="AddText" BorderThickness="0" Background="Transparent" FontSize="12.5" VerticalContentAlignment="Center" Padding="2,3"/>
                  <TextBlock x:Name="AddHint" Text="想到什麼？例：英文單字 30分 12/20" FontSize="12" Margin="5,0,0,0" VerticalAlignment="Center" IsHitTestVisible="False" Opacity="0.6"/>
                </Grid>
              </DockPanel>
            </Border>
          </StackPanel>
          <TextBlock x:Name="Foot" FontSize="10" Margin="0,12,0,0" HorizontalAlignment="Center" TextWrapping="Wrap" TextAlignment="Center" Opacity="0.85"/>
        </StackPanel>
      </Grid>
    </Border>
  </Grid>
</Window>
'@
$win = [Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
$ui = @{}; foreach ($n in 'Root', 'Slide', 'Note', 'NoteShadow', 'Glow', 'Head', 'FoldAll', 'FoldRot', 'Clock', 'DateText', 'Brand', 'Accent', 'Holiday', 'FocusCard', 'FocusGlow', 'FLabel', 'FName', 'FRound', 'FTime', 'FTrack', 'FBar', 'FAll', 'FActs',
        'NowCard', 'NowStrip', 'NowLabel', 'NowName', 'NowLeft', 'NowBarBox', 'NowTrack', 'NowBar', 'NowActs', 'Body', 'BodyScale', 'NextHead', 'NextChev', 'NextRot', 'NextTitle', 'NextBadge', 'NextCount', 'NextList', 'NextScale',
        'TaskHead', 'TaskChev', 'TaskRot', 'TaskTitle', 'TaskBadge', 'TaskCount', 'TaskList', 'TaskScale', 'AddBox', 'AddMode', 'AddGo', 'AddText', 'AddHint', 'Foot') { $ui[$n] = $win.FindName($n) }

# ---------- animation helpers ----------
function Ease { $e = New-Object System.Windows.Media.Animation.CubicEase; $e.EasingMode = 'EaseOut'; $e }
function Anim($target, $prop, [double]$to, [int]$ms) {
    $a = New-Object System.Windows.Media.Animation.DoubleAnimation; $a.To = $to; $a.Duration = [TimeSpan]::FromMilliseconds($ms); $a.EasingFunction = (Ease)
    $target.BeginAnimation($prop, $a)
}
# fold or unfold a section: its height shrinks smoothly (a layout scale), it fades, and the arrow turns
function Fold($scale, $panel, $rot, [bool]$open, [bool]$instant) {
    if ($instant) {
        $scale.BeginAnimation([System.Windows.Media.ScaleTransform]::ScaleYProperty, $null); $scale.ScaleY = $(if ($open) { 1 } else { 0 })
        $panel.BeginAnimation([System.Windows.UIElement]::OpacityProperty, $null); $panel.Opacity = $(if ($open) { 1 } else { 0 })
        if ($rot) { $rot.BeginAnimation([System.Windows.Media.RotateTransform]::AngleProperty, $null); $rot.Angle = $(if ($open) { 0 } else { -90 }) }
        return
    }
    $ms = 280
    Anim $scale ([System.Windows.Media.ScaleTransform]::ScaleYProperty) $(if ($open) { 1 } else { 0 }) $ms
    Anim $panel ([System.Windows.UIElement]::OpacityProperty) $(if ($open) { 1 } else { 0 }) $ms
    if ($rot) { Anim $rot ([System.Windows.Media.RotateTransform]::AngleProperty) $(if ($open) { 0 } else { -90 }) $ms }
}
$uiPath = Join-Path $dir 'ui.json'
$script:fold = @{ all = $false; next = $false; tasks = $false }
$saved = Read-Json $uiPath; if ($saved) { foreach ($k in 'all', 'next', 'tasks') { if ($saved.PSObject.Properties.Name -contains $k) { $script:fold[$k] = [bool]$saved.$k } } }
function Apply-Folds([bool]$instant) {
    Fold $ui.BodyScale $ui.Body $ui.FoldRot (-not $script:fold.all) $instant
    Fold $ui.NextScale $ui.NextList $ui.NextRot (-not $script:fold.next) $instant
    Fold $ui.TaskScale $ui.TaskList $ui.TaskRot (-not $script:fold.tasks) $instant
}
function Toggle-Fold([string]$k) { $script:fold[$k] = -not $script:fold[$k]; Write-Json $uiPath $script:fold; Apply-Folds $false }

function New-Btn([string]$icon, [string]$text, $bg, $fg, [string]$glow, [scriptblock]$onClick) {
    $b = New-Object System.Windows.Controls.Button; $b.Style = $win.FindResource('Pill'); $b.Background = $bg; $b.Foreground = $fg; $b.Margin = '3,0'; $b.Padding = '8,0'; $b.MinHeight = 34
    $sp = New-Object System.Windows.Controls.StackPanel; $sp.Orientation = 'Horizontal'; $sp.HorizontalAlignment = 'Center'
    $i = New-Object System.Windows.Controls.TextBlock; $i.Text = $icon; $i.FontFamily = 'Segoe Fluent Icons, Segoe MDL2 Assets'; $i.FontSize = 12; $i.VerticalAlignment = 'Center'; $i.Margin = $(if ($text) { '0,0,6,0' } else { '0' }); [void]$sp.Children.Add($i)
    if ($text) { $l = New-Object System.Windows.Controls.TextBlock; $l.Text = $text; $l.VerticalAlignment = 'Center'; [void]$sp.Children.Add($l) }
    $b.Content = $sp
    if ($glow) { $e = New-Object System.Windows.Media.Effects.DropShadowEffect; $e.Color = Col $glow; $e.BlurRadius = 12; $e.ShadowDepth = 2; $e.Direction = 270; $e.Opacity = 0.35; $b.Effect = $e }
    $b.Add_Click($onClick); $b
}
$IC = @{ play = [string][char]0xE768; pause = [string][char]0xE769; stop = [string][char]0xE71A; check = [string][char]0xE73E; next = [string][char]0xE893 }
function Add-Row($panel, [string]$dot, [string]$left, [string]$right, $p, [bool]$strike) {
    $b = New-Object System.Windows.Controls.Border; $b.CornerRadius = 11; $b.Padding = '10,6'; $b.Margin = '0,0,0,5'
    $b.Background = $(if ($p.dark) { Alpha '#FFFFFF' 0x14 } else { Alpha '#FFFFFF' 0x9C }); $b.BorderBrush = Alpha $p.accent 0x22; $b.BorderThickness = 1
    $g = New-Object System.Windows.Controls.DockPanel
    $e = New-Object System.Windows.Controls.Border; $e.Width = 4; $e.Height = 16; $e.CornerRadius = 2; $e.Background = Brush $dot; $e.Margin = '0,0,9,0'; $e.VerticalAlignment = 'Center'
    [System.Windows.Controls.DockPanel]::SetDock($e, 'Left'); [void]$g.Children.Add($e)
    if ($left) {
        $t1 = New-Object System.Windows.Controls.TextBlock; $t1.Text = $left; $t1.FontFamily = 'Segoe UI'; $t1.FontSize = 11.5; $t1.Width = 82; $t1.Foreground = Brush $p.sub; $t1.VerticalAlignment = 'Center'
        [System.Windows.Controls.DockPanel]::SetDock($t1, 'Left'); [void]$g.Children.Add($t1)
    }
    $t2 = New-Object System.Windows.Controls.TextBlock; $t2.Text = $right; $t2.FontSize = 12.5; $t2.TextWrapping = 'Wrap'; $t2.Foreground = Brush $p.fg; $t2.VerticalAlignment = 'Center'
    if ($strike) { $t2.TextDecorations = [System.Windows.TextDecorations]::Strikethrough; $t2.Opacity = 0.5 }
    [void]$g.Children.Add($t2); $b.Child = $g
    $b.Add_MouseEnter({ param($s) $s.BorderBrush = Alpha $script:palette.accent 0x66 }); $b.Add_MouseLeave({ param($s) $s.BorderBrush = Alpha $script:palette.accent 0x22 })
    [void]$panel.Children.Add($b)
}

# the running focus timer, worked out from the times the website or the note saved
function Get-FocusView {
    $l = Read-Json $livePath
    if (-not $l -or -not $l.d -or -not $l.d.focus) { return $null }
    $f = $l.d.focus; $nowMs = [double](NowMs)
    $paused = $f.paused -and [double]$f.paused -gt 0
    $t = if ($paused) { [double]$f.paused } else { $nowMs }
    $s = Focus-At $f $t
    if ($s.finished) { return [pscustomobject]@{ finished = $true; start = [double]$f.start; endedAgo = $nowMs - $s.segStart; openUntil = [double]$l.d.openUntil } }
    $eta = (Focus-Eta $s) + $(if ($paused) { $nowMs - $t } else { 0 })
    [pscustomobject]@{ finished = $false; name = "$($f.name)"; phase = $s.phase; round = $s.round; rounds = $s.rounds; single = $s.single; paused = $paused
        left = [math]::Max(0.0, $s.segEnd - $t); seg = [math]::Max(1, $s.segEnd - $s.segStart); workMs = $s.workMs; total = $s.total; brk = $s.brk; start = [double]$f.start
        eta = [DateTimeOffset]::FromUnixTimeMilliseconds([long]$eta).LocalDateTime }
}
$script:focusSig = ''
function Render-Focus($p) {
    if (-not $p) { return }
    $v = if ($script:linkedOk) { Get-FocusView } else { $null }
    if ($v -and $v.finished) {
        # time is up and the website is closed: the note ends it and records the minutes (the website does it itself when open)
        if ($v.endedAgo -gt 60000 -and $v.openUntil -lt (NowMs) -and -not $script:actWorker) { Start-Act @{ op = 'finish'; start = $v.start } }
        $v = $null
    }
    $script:focusOn = [bool]$v
    if (-not $v) { if ($ui.FocusCard.Visibility -eq 'Visible') { $ui.FocusCard.Visibility = 'Collapsed'; $script:focusSig = '' }; return }
    $brk = $v.phase -eq 'break'
    $sig = "$brk|$($v.paused)|$($p.accent)"
    if ($sig -ne $script:focusSig) {
        $script:focusSig = $sig
        # same idea as the website's timer: a quiet panel in the theme's tint; the accent marks only the progress and the main button. A break is a deeper tint.
        $tint = if ($brk) { 0.17 } else { 0.05 }; $base = Col $(if ($p.dark) { $p.bg1 } else { '#FFFFFF' }); $ac = Col $p.accent
        $ui.FocusCard.Background = Brush ('#{0:X2}{1:X2}{2:X2}' -f [int]($base.R + ($ac.R - $base.R) * $tint), [int]($base.G + ($ac.G - $base.G) * $tint), [int]($base.B + ($ac.B - $base.B) * $tint)); $ui.FocusCard.BorderBrush = Alpha $p.accent 0x3C
        $ui.FocusGlow.Color = Col $(if ($p.dark) { '#000000' } else { $p.accent })
        $ui.FActs.Children.Clear()
        $ui.FLabel.Foreground = Brush $p.accent; $ui.FName.Foreground = Brush $p.fg; $ui.FTime.Foreground = Brush $(if ($brk) { $p.accent } else { $p.fg }); foreach ($n in 'FRound', 'FAll') { $ui[$n].Foreground = Brush $p.sub }
        $ui.FBar.Background = Brush $p.accent; $ui.FTrack.Background = Alpha $p.accent 0x2B
        $pb = Alpha $p.accent 0x1C; $pf = Brush $p.fg
        if ($v.paused) { [void]$ui.FActs.Children.Add((New-Btn $IC.play '繼續' $pb $pf '' { Start-Act @{ op = 'resume' } })) } else { [void]$ui.FActs.Children.Add((New-Btn $IC.pause '暫停' $pb $pf '' { Start-Act @{ op = 'pause' } })) }
        if ($brk -and -not $v.paused) { [void]$ui.FActs.Children.Add((New-Btn $IC.next '跳過' $pb $pf '' { Start-Act @{ op = 'skip' } })) }
        $done = New-Btn $IC.check '完成' (Brush $p.accent) (Brush $(if ($p.dark) { $p.bg2 } else { '#FFFFFF' })) '#000000' { Start-Act @{ op = 'done' } }; $done.Effect.Opacity = 0.18; [void]$ui.FActs.Children.Add($done)
        [void]$ui.FActs.Children.Add((New-Btn $IC.stop '停止' $pb $pf '' { Start-Act @{ op = 'stop' } }))
        # a slow breathing glow while the timer runs
        if ($v.paused) { $ui.FocusGlow.BeginAnimation([System.Windows.Media.Effects.DropShadowEffect]::OpacityProperty, $null); $ui.FocusGlow.Opacity = 0.15 }
        else {
            $a = New-Object System.Windows.Media.Animation.DoubleAnimation; $a.From = 0.25; $a.To = 0.75; $a.Duration = [TimeSpan]::FromSeconds(2.2); $a.AutoReverse = $true; $a.RepeatBehavior = [System.Windows.Media.Animation.RepeatBehavior]::Forever
            $ui.FocusGlow.BeginAnimation([System.Windows.Media.Effects.DropShadowEffect]::OpacityProperty, $a)
        }
    }
    if ($ui.FocusCard.Visibility -ne 'Visible') { $ui.FocusCard.Opacity = 0; $ui.FocusCard.Visibility = 'Visible'; Anim $ui.FocusCard ([System.Windows.UIElement]::OpacityProperty) 1 350 }
    $ui.FLabel.Text = $(if ($v.paused) { if ($brk) { '休息已暫停' } else { '專注已暫停' } } elseif ($brk) { "休息 $([math]::Round($v.brk / 60000)) 分鐘・起來動一動" } else { '專注中' })
    $ui.FName.Text = $v.name
    $ui.FRound.Text = $(if ($v.single) { '不分割' } else { "第 $($v.round) / $($v.rounds) 輪" })
    $sec = [math]::Floor($v.left / 1000); $ui.FTime.Text = '{0:00}:{1:00}' -f [math]::Floor($sec / 60), ($sec % 60)
    $full = [math]::Max(200, $ui.FocusCard.ActualWidth - 28); $w = [math]::Max(0.0, $full * (1 - $v.left / $v.seg))
    if ($Snapshot) { $ui.FBar.Width = $w } else { Anim $ui.FBar ([System.Windows.FrameworkElement]::WidthProperty) $w 600 }
    $ui.FAll.Text = "只算專注 $([math]::Floor($v.workMs / 60000)) / $([math]::Round($v.total / 60000)) 分鐘（$([math]::Min(100, [math]::Round($v.workMs / $v.total * 100)))%）・預計 $($v.eta.ToString('HH:mm')) 結束"
}

$script:listSig = ''
function Render {
    Load-Data
    $st = Read-Json $statusPath; $state = if ($st) { "$($st.state)" } else { '' }
    $linked = Test-Path $linkPath
    $skinName = if ($Skin) { $Skin } elseif ($script:data -and $script:data.skin) { "$($script:data.skin)" } else { 'default' }
    $p = $palettes[$skinName]; if (-not $p) { $p = $palettes.default }
    $script:palette = $p; $script:linkedOk = $linked -and $state -ne 'relink'
    # theme
    $ui.Note.Background = Grad $p.bg1 $p.bg2 70; $ui.Note.BorderBrush = Alpha $p.accent 0x40
    $rg = New-Object System.Windows.Media.RadialGradientBrush; $rg.Center = '0.9,0'; $rg.GradientOrigin = '0.9,0'; $rg.RadiusX = 0.75; $rg.RadiusY = 1.2
    [void]$rg.GradientStops.Add((New-Object System.Windows.Media.GradientStop (Col $p.accent2), 0)); [void]$rg.GradientStops.Add((New-Object System.Windows.Media.GradientStop ([System.Windows.Media.Colors]::Transparent), 1))
    $ui.Glow.Background = $rg; $ui.Glow.Opacity = $(if ($p.dark) { 0.32 } else { 0.26 })
    $ui.NoteShadow.Color = Col $(if ($p.dark) { '#000000' } else { $p.accent })
    $ui.Accent.Background = Grad $p.accent $p.accent2 0
    foreach ($n in 'Clock', 'NowName', 'NextTitle', 'TaskTitle', 'NextChev', 'TaskChev') { $ui[$n].Foreground = Brush $p.fg }
    foreach ($n in 'DateText', 'NowLeft', 'Foot', 'AddHint') { $ui[$n].Foreground = Brush $p.sub }
    $ui.Brand.Foreground = Brush $p.accent; $ui.Holiday.Foreground = Brush $p.accent
    foreach ($n in 'NextBadge', 'TaskBadge') { $ui[$n].Background = Alpha $p.accent 0x26 }; foreach ($n in 'NextCount', 'TaskCount') { $ui[$n].Foreground = Brush $p.accent }
    $ui.FoldAll.Background = Alpha $p.accent 0x1A; $ui.FoldAll.Foreground = Brush $p.accent
    $ui.AddBox.Background = $(if ($p.dark) { Alpha '#FFFFFF' 0x12 } else { Alpha '#FFFFFF' 0xB0 }); $ui.AddBox.BorderBrush = Alpha $p.accent 0x44
    $ui.AddText.Foreground = Brush $p.fg; $ui.AddText.CaretBrush = Brush $p.accent
    $ui.AddMode.Background = Alpha $p.accent 0x1C; $ui.AddMode.Foreground = Brush $p.accent
    $ui.AddGo.Background = Brush $p.accent; $ui.AddGo.Foreground = Brush $(if ($p.dark) { $p.bg2 } else { '#FFFFFF' })
    $ui.NowCard.Background = $(if ($p.dark) { Alpha '#FFFFFF' 0x16 } else { Alpha '#FFFFFF' 0xC8 }); $ui.NowLabel.Foreground = Brush $p.accent
    $ui.NowTrack.Background = Alpha $p.accent 0x22
    $now = Now
    $ui.Clock.Text = $now.ToString('HH:mm')
    $ui.DateText.Text = "週$($dayNames[([int]$now.DayOfWeek + 6) % 7])・$($now.Month)/$($now.Day)"
    Render-Focus $p
    $ui.NowActs.Children.Clear(); $ui.NowActs.Visibility = 'Collapsed'; $ui.NowBarBox.Visibility = 'Collapsed'; $ui.NowStrip.Background = Grad $p.accent $p.accent2 60
    if (-not $linked -or $state -eq 'relink' -or -not $script:data) {
        $ui.Body.Visibility = 'Collapsed'; $ui.Holiday.Visibility = 'Collapsed'
        if (-not $linked) { $ui.NowLabel.Text = '還沒連結步調'; $ui.NowName.Text = '等你按「連結」'; $ui.NowLeft.Text = '打開步調網站的「便利貼」頁，按「連結桌面便利貼」，這裡就會自動出現你的行程。' }
        elseif ($state -eq 'relink') { $ui.NowLabel.Text = '需要重新連結'; $ui.NowName.Text = '登入過期了'; $ui.NowLeft.Text = '打開步調網站的「便利貼」頁，再按一次「連結桌面便利貼」就好。' }
        elseif ($state -eq 'offline') { $ui.NowLabel.Text = '連不上網路'; $ui.NowName.Text = '稍後會再試'; $ui.NowLeft.Text = '點時間可以馬上重試。' }
        else { $ui.NowLabel.Text = '步調'; $ui.NowName.Text = '同步中…'; $ui.NowLeft.Text = '' }
        $ui.Foot.Text = $(if ($script:hint) { $script:hint } else { '右鍵有更多選項' }); return
    }
    $ui.Body.Visibility = 'Visible'
    $t = Get-Today
    if ($t.holiday) { $ui.Holiday.Text = "今天放假：$($t.holiday.name)"; $ui.Holiday.Visibility = 'Visible' } else { $ui.Holiday.Visibility = 'Collapsed' }
    $cur = @($t.items | Where-Object { $_.s -le $t.nowMin -and $t.nowMin -lt $_.e }) | Select-Object -Last 1
    if ($cur) {
        $c = $catColor["$($cur.cat)"]; if (-not $c) { $c = $p.accent }
        $ui.NowStrip.Background = Brush $c
        $ui.NowLabel.Text = '現在'; $ui.NowName.Text = ($(if ($cur.done) { '✓ ' } else { '' }) + $cur.name)
        $ui.NowLeft.Text = "$(HM $cur.s)–$(HM $cur.e)・還有 $($cur.e - $t.nowMin) 分鐘"
        $ui.NowBarBox.Visibility = 'Visible'; $ui.NowBar.Background = Brush $c
        $ui.NowBar.Width = [math]::Max(2, 258 * ($t.nowMin - $cur.s) / [math]::Max(1, $cur.e - $cur.s))
        if (-not $cur.fixed -and -not $cur.done -and $cur.id) {
            $ui.NowActs.Visibility = 'Visible'
            $blk = @{ id = $cur.id; week = $t.week; name = $cur.name; minutes = $cur.minutes; start = $cur.start; day = $cur.day }
            if (-not $script:focusOn) { [void]$ui.NowActs.Children.Add((New-Btn $IC.play '開始專注' (Brush $p.accent) (Brush $(if ($p.dark) { $p.bg2 } else { '#FFFFFF' })) $p.accent { Start-Act (@{ op = 'start' } + $blk) }.GetNewClosure())) }
            [void]$ui.NowActs.Children.Add((New-Btn $IC.check '完成了' (Alpha $p.accent 0x1C) (Brush $p.accent) '' { Start-Act @{ op = 'blockDone'; week = $blk.week; id = $blk.id } }.GetNewClosure()))
        }
    } else { $ui.NowLabel.Text = '現在'; $ui.NowName.Text = '空檔'; $ui.NowLeft.Text = '休息一下，或在下面記下想到的事' }
    $next = @($t.items | Where-Object { $_.s -gt $t.nowMin })
    $tasks = @($t.tasks)
    $sig = (($next | ForEach-Object { "$($_.s)$($_.name)$($_.done)" }) -join '|') + '#' + (($tasks | ForEach-Object { "$($_.title)$($_.due)" }) -join '|') + '#' + $p.accent
    if ($sig -ne $script:listSig) {
        $script:listSig = $sig
        $ui.NextList.Children.Clear(); $ui.TaskList.Children.Clear()
        if ($next.Count) { foreach ($i in ($next | Select-Object -First 6)) { $c = $catColor["$($i.cat)"]; if (-not $c) { $c = $p.accent }; Add-Row $ui.NextList $c "$(HM $i.s)–$(HM $i.e)" $i.name $p $i.done } }
        else { Add-Row $ui.NextList $p.sub '' $(if ($t.noPlan -and -not $t.items.Count) { '這週還沒排方塊' } else { '今天沒有其他行程了' }) $p $false }
        if ($tasks.Count) { foreach ($k in ($tasks | Select-Object -First 6)) { $due = ''; if ($k.due) { try { $due = '・' + ([datetime]$k.due).ToString('M/d') } catch {} }; Add-Row $ui.TaskList $p.accent2 '' ("$($k.title)$due") $p $false } }
        else { Add-Row $ui.TaskList $p.sub '' '這週沒有待辦任務' $p $false }
        $ui.NextCount.Text = "$($next.Count)"; $ui.TaskCount.Text = "$($tasks.Count)"
        if (-not $Snapshot) {
            if (-not $script:fold.next) { $ui.NextList.Opacity = 0.15; Anim $ui.NextList ([System.Windows.UIElement]::OpacityProperty) 1 450 }
            if (-not $script:fold.tasks) { $ui.TaskList.Opacity = 0.15; Anim $ui.TaskList ([System.Windows.UIElement]::OpacityProperty) 1 450 }
        }
    }
    $at = try { ([datetime]$script:data.syncedAt).ToLocalTime().ToString('HH:mm') } catch { '?' }
    $line = if ($script:hint) { $script:hint } elseif ($state -eq 'offline') { "連不上網路，顯示 $at 的資料" } else { "已同步 $at・步調開著時幾秒內更新" }
    $ui.Foot.Text = "$line`n拖曳空白處移動・點時間立刻同步・右鍵更多"
}

# ---------- syncing from the note ----------
$script:worker = $null; $script:lastSync = [datetime]::MinValue; $script:lastDay = (Now).Date
function Start-Sync {
    if ($Snapshot) { return }
    if ($script:worker -and -not $script:worker.HasExited) { return }
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'powershell.exe'; $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$self`" -Sync" + $(if ($DataDir) { " -DataDir `"$DataDir`"" } else { '' })
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    try { $script:worker = [System.Diagnostics.Process]::Start($psi); $script:lastSync = Get-Date; $script:hint = '同步中…' } catch { $script:hint = '無法啟動同步' }
}
# the quick check of the website's live state: every 10 seconds while the website is open somewhere, otherwise every minute.
# When the website says something changed after our last full sync, sync now.
$script:liveWorker = $null; $script:lastLive = [datetime]::MinValue; $script:seenChange = 0
function Start-Live {
    if ($Snapshot -or ($script:liveWorker -and -not $script:liveWorker.HasExited)) { return }
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'powershell.exe'; $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$self`" -Live" + $(if ($DataDir) { " -DataDir `"$DataDir`"" } else { '' })
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    try { $script:liveWorker = [System.Diagnostics.Process]::Start($psi); $script:lastLive = Get-Date } catch {}
}
function Check-Live {
    if (-not (Test-Path $linkPath)) { return }
    $l = Read-Json $livePath; $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $open = $l -and $l.d -and [double]$l.d.openUntil -gt $nowMs
    if ($l -and $l.d -and $l.d.changed) {
        $ch = [double]$l.d.changed
        if ($script:seenChange -eq 0) { $script:seenChange = $ch }
        elseif ($ch -gt $script:seenChange) { $script:seenChange = $ch; Start-Sync }
    }
    # 10 s while the website is open or a timer runs (so pause and stop show up quickly), 30 s otherwise so a timer started on the phone appears soon
    $every = if ($open -or $script:focusOn) { 10 } else { 30 }
    if (((Get-Date) - $script:lastLive).TotalSeconds -ge $every) { Start-Live }
}
# updates: a minute after opening, every hour, and as soon as an open website says it carries another version of the note.
# Only the installed copy updates itself (a copy run from a project folder never does).
$launcher = Join-Path $here 'pace-note.vbs'
$canUpdate = -not $Snapshot -and (Test-Path $launcher) -and ($env:PACE_NOTE_BASE -or $here -ieq (Join-Path $env:LOCALAPPDATA 'PaceNote\app'))
$myVersion = if ($canUpdate) { Get-NoteVersion $self $launcher } else { '' }
$script:updWorker = $null; $script:nextUpdate = (Get-Date).AddSeconds(60); $script:updFor = ''; $script:seenVersion = $myVersion; $script:restarting = $false; $script:restartDue = $false
function Start-Update([string]$for) {
    if (-not $canUpdate -or $script:updWorker -or $script:restartDue) { return }
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'powershell.exe'; $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$self`" -Update" + $(if ($DataDir) { " -DataDir `"$DataDir`"" } else { '' })
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    Remove-Item -Force -ErrorAction SilentlyContinue $updatePath
    try { $script:updWorker = [System.Diagnostics.Process]::Start($psi); $script:updFor = $for } catch {}
    $script:nextUpdate = (Get-Date).AddHours(1)
}
function Check-Update {
    if (-not $canUpdate) { return }
    if ($script:updWorker) {
        if (-not $script:updWorker.HasExited) { return }
        $script:updWorker = $null; $r = Read-Json $updatePath; $st = if ($r) { "$($r.state)" } else { 'failed' }
        if ($st -eq 'updated') { $script:restartDue = $true }
        elseif ($st -eq 'same') { if ($script:updFor) { $script:seenVersion = $script:updFor } }
        else { $script:nextUpdate = (Get-Date).AddMinutes(5) }   # offline, or the website is in the middle of a release: try again soon
        return
    }
    if ($script:restartDue) {   # not while you are typing or a button press is still being saved
        if (-not $ui.AddText.Text -and -not $script:actWorker -and -not $script:worker) { $script:restarting = $true; $win.Close() }
        return
    }
    if ((Get-Date) -ge $script:nextUpdate) { Start-Update ''; return }
    $l = Read-Json $livePath; $site = if ($l -and $l.d) { "$($l.d.noteVer)" } else { '' }
    if ($site -and $site -ne $script:seenVersion -and $site -ne $myVersion -and ($script:nextUpdate - (Get-Date)).TotalMinutes -gt 5) { Start-Update $site }
}
# 「一直開著」 needs its launcher running to bring the note back: start it again when it is gone (it waits quietly while this note is open)
$script:nextGuard = (Get-Date).AddSeconds(45)
function Check-Launcher {
    if (-not $canUpdate -or (Get-Date) -lt $script:nextGuard -or -not (Test-Path $keepPath)) { return }
    $script:nextGuard = (Get-Date).AddMinutes(5)
    $up = @(Get-CimInstance Win32_Process -Filter "Name='wscript.exe'" | Where-Object { "$($_.CommandLine)".IndexOf($launcher, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
    if (-not $up.Count) { Start-Process wscript.exe ('"' + $launcher + '"') }
}
# quick add, ticking a block and the focus buttons write to the account in a hidden worker, one at a time
$script:actWorker = $null
function Start-Act($a) {
    if ($Snapshot) { return }
    if ($script:actWorker -and -not $script:actWorker.HasExited) { $script:hint = '上一個動作還在處理…'; return }
    $b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes(($a | ConvertTo-Json -Compress -Depth 5)))
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'powershell.exe'; $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$self`" -Act $b64" + $(if ($DataDir) { " -DataDir `"$DataDir`"" } else { '' })
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $dir 'act.json')
    try { $script:actWorker = [System.Diagnostics.Process]::Start($psi); $script:hint = '處理中…'; if ($ui) { $ui.Foot.Text = '處理中…' } } catch { $script:hint = '無法執行' }
}
function Finish-Act {
    $r = Read-Json (Join-Path $dir 'act.json')
    $script:hint = if ($r -and $r.msg) { "$($r.msg)" } else { '' }
    $script:hintUntil = (Get-Date).AddSeconds(6)
    $script:focusSig = ''; $script:listSig = ''
    Render
}
# a link code copied from the web app: pace-note:<base64 of {"rt":…,"uid":…}>
function Try-Link {
    try { $clip = [System.Windows.Clipboard]::GetText() } catch { return $false }
    if ("$clip".Trim() -notmatch '^pace-note:([A-Za-z0-9+/=]+)$') { return $false }
    try {
        $o = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Matches[1])) | ConvertFrom-Json
        if (-not $o.rt -or -not $o.uid) { return $false }
        Save-Link "$($o.rt)" "$($o.uid)"
        try { [System.Windows.Clipboard]::Clear() } catch {}   # the code is a sign-in: do not leave it lying in the clipboard
        Remove-Item -Force -ErrorAction SilentlyContinue $dataPath, $statusPath
        $script:lastSync = [datetime]::MinValue; return $true
    } catch { return $false }
}

# ---------- start with Windows ----------
# 「一直開著」 = a Startup shortcut (comes back after a restart) + the keep-open flag (comes back after it closes or crashes).
# Test runs (-DataDir) keep their shortcut in the test folder, so they never touch the real Startup folder.
$startupLnk = if ($DataDir) { Join-Path $DataDir 'startup.lnk' } else { Join-Path ([Environment]::GetFolderPath('Startup')) '步調便利貼.lnk' }
function Set-Startup([bool]$on) {
    if (-not $on) { Remove-Item -Force -ErrorAction SilentlyContinue $startupLnk, $keepPath; return }
    Set-Content -Encoding ASCII $keepPath 'on'
    $sh = New-Object -ComObject WScript.Shell; $l = $sh.CreateShortcut($startupLnk)
    $l.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'; $l.Arguments = '"' + (Join-Path $here 'pace-note.vbs') + '"'; $l.WorkingDirectory = $here; $l.Description = '步調 Pace 桌面便利貼'; $l.Save()
}

# position: last saved place, otherwise top-right of the screen
$wa = [System.Windows.SystemParameters]::WorkArea
$win.Left = $wa.Right - 350; $win.Top = $wa.Top + 10
$pos = Read-Json $posPath
if ($pos -and $pos.left -ge $wa.Left - 200 -and $pos.left -le $wa.Right - 60 -and $pos.top -ge $wa.Top - 20 -and $pos.top -le $wa.Bottom - 60) { $win.Left = $pos.left; $win.Top = $pos.top }

Render
Apply-Folds $true

if ($Snapshot) {
    $win.Show(); $win.UpdateLayout()
    $w = [int]$win.ActualWidth; $h = [int]$win.ActualHeight
    $rtb = New-Object System.Windows.Media.Imaging.RenderTargetBitmap $w, $h, 96, 96, ([System.Windows.Media.PixelFormats]::Pbgra32)
    $rtb.Render($win.Content)
    $enc = New-Object System.Windows.Media.Imaging.PngBitmapEncoder; $enc.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($rtb))
    $fs = [System.IO.File]::Create($Snapshot); $enc.Save($fs); $fs.Close(); $win.Close(); return
}

# the first time it runs, set it to start with Windows (can be turned off from the right-click menu)
$firstRun = Join-Path $dir 'installed'
if (-not (Test-Path $firstRun)) { try { Set-Startup $true } catch {}; Set-Content -Encoding UTF8 $firstRun (Get-Date).ToString('o') }
elseif (Test-Path $startupLnk) { try { Set-Startup $true } catch {} }   # installed again somewhere else: keep the shortcut pointing at this copy
else { Remove-Item -Force -ErrorAction SilentlyContinue $keepPath }

# stay on the desktop through 「顯示桌面」 (Win+D) and minimize-all: belong to the desktop window instead of standing alone
try {
    Add-Type -Namespace PaceNote -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr GetShellWindow();
[DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] static extern IntPtr SetLong64(IntPtr h, int i, IntPtr v);
[DllImport("user32.dll", EntryPoint = "SetWindowLongW")] static extern int SetLong32(IntPtr h, int i, int v);
public static void OwnBy(IntPtr h, IntPtr owner) { if (IntPtr.Size == 8) SetLong64(h, -8, owner); else SetLong32(h, -8, owner.ToInt32()); }
'@
    $win.Add_SourceInitialized({ try { $desk = [PaceNote.Win]::GetShellWindow(); if ($desk -ne [IntPtr]::Zero) { [PaceNote.Win]::OwnBy((New-Object System.Windows.Interop.WindowInteropHelper $win).Handle, $desk) } } catch {} })
} catch {}

# drag the empty parts to move; tap the clock to sync now (or link, when a link code is in the clipboard); 5 quick taps open the app
$script:taps = 0; $script:lastTap = [datetime]::MinValue; $script:hintUntil = [datetime]::MaxValue
$win.Add_MouseLeftButtonDown({
    param($s, $e)
    if ($e.OriginalSource -is [System.Windows.Controls.TextBox] -or $e.Handled) { return }
    $before = "$($win.Left),$($win.Top)"
    try { $win.DragMove() } catch {}
    if ("$($win.Left),$($win.Top)" -ne $before) { Write-Json $posPath @{ left = $win.Left; top = $win.Top }; $script:taps = 0; return }
    $nowTap = Get-Date
    if (($nowTap - $script:lastTap).TotalSeconds -gt 1.8) { $script:taps = 0 }
    $script:lastTap = $nowTap; $script:taps++
    if ($script:taps -ge 5) { $script:taps = 0; Start-Process $appUrl; return }
    $linkedNow = Try-Link
    if (-not (Test-Path $linkPath)) { $script:hint = '還沒收到連結：請先在步調的「便利貼」頁按「連結桌面便利貼」'; Render; return }
    if ($linkedNow -or ($nowTap - $script:lastSync).TotalSeconds -gt 3) { Start-Sync }
    Render
})
# folding: the arrow at the top folds everything below the 「現在」 card; each list folds on its own
$ui.FoldAll.Add_Click({ Toggle-Fold 'all' })
$ui.NextHead.Add_MouseLeftButtonDown({ param($s, $e) $e.Handled = $true; Toggle-Fold 'next' })
$ui.TaskHead.Add_MouseLeftButtonDown({ param($s, $e) $e.Handled = $true; Toggle-Fold 'tasks' })

# quick add: 「英文單字 30分 12/20」→ a task of 30 minutes due 12/20; switch to 目標 for a goal
$script:addMode = 'task'
$ui.AddMode.Add_Click({ $script:addMode = $(if ($script:addMode -eq 'task') { 'goal' } else { 'task' }); $win.FindName('AddModeText').Text = $(if ($script:addMode -eq 'task') { '任務' } else { '目標' }); $win.FindName('AddModeIcon').Text = $(if ($script:addMode -eq 'task') { [string][char]0xE73A } else { [string][char]0xE7C1 }); $ui.AddHint.Text = $(if ($script:addMode -eq 'task') { '想到什麼？例：英文單字 30分 12/20' } else { '目標名稱，例：二段數學 80 分 1/18' }) })
$ui.AddText.Add_TextChanged({ $ui.AddHint.Visibility = $(if ($ui.AddText.Text) { 'Collapsed' } else { 'Visible' }) })
function Submit-Add {
    $text = "$($ui.AddText.Text)".Trim(); if (-not $text) { return }
    $mins = 30; if ($text -match '(\d+)\s*分(鐘)?') { $mins = [math]::Max(5, [int]$Matches[1]); $text = ($text -replace '(\d+)\s*分(鐘)?', ' ') }
    $due = ''
    if ($text -match '(\d{1,2})\s*/\s*(\d{1,2})') {
        $n = Now; try { $d = Get-Date -Year $n.Year -Month ([int]$Matches[1]) -Day ([int]$Matches[2]); if ($d.Date -lt $n.Date) { $d = $d.AddYears(1) }; $due = $d.ToString('yyyy-MM-dd') } catch {}
        $text = ($text -replace '(\d{1,2})\s*/\s*(\d{1,2})', ' ')
    }
    $title = ($text -replace '\s+', ' ').Trim(); if (-not $title) { return }
    if ($script:addMode -eq 'task') { Start-Act @{ op = 'addTask'; title = $title; minutes = $mins; due = $due } } else { Start-Act @{ op = 'addGoal'; title = $title; due = $due } }
    $ui.AddText.Text = ''
}
$ui.AddGo.Add_Click({ Submit-Add })
$ui.AddText.Add_KeyDown({ param($s, $e) if ($e.Key -eq 'Return') { $e.Handled = $true; Submit-Add } })
# the note sits on the desktop and normally does not take the keyboard; clicking the box lets you type
$ui.AddText.Add_PreviewMouseLeftButtonDown({ try { $win.Activate(); [void]$ui.AddText.Focus() } catch {} })

$menu = New-Object System.Windows.Controls.ContextMenu
$miStart = New-Object System.Windows.Controls.MenuItem; $miStart.Header = '一直開著（開機自動出現、關掉會自己回來）'; $miStart.IsCheckable = $true
$miStart.Add_Click({ try { Set-Startup $miStart.IsChecked } catch {} })
$menu.Add_Opened({
    $on = (Test-Path $startupLnk) -and (Test-Path $keepPath); $miStart.IsChecked = $on
    $miClose.IsEnabled = -not $on; $miClose.Header = $(if ($on) { '要關掉便利貼，請先取消上面的「一直開著」' } else { '關閉便利貼' })
})
foreach ($entry in @(
        @('立刻同步', { Start-Sync; Render }),
        @('打開步調', { Start-Process $appUrl }),
        @('檢查更新', { $script:hint = '檢查更新中…'; $script:hintUntil = (Get-Date).AddSeconds(8); Start-Update ''; Render }),
        @('全部展開', { $script:fold = @{ all = $false; next = $false; tasks = $false }; Write-Json $uiPath $script:fold; Apply-Folds $false }),
        @('解除連結（登出便利貼）', { Remove-Item -Force -ErrorAction SilentlyContinue $linkPath, $dataPath, $statusPath, $livePath, $tokenPath; $script:hint = ''; Render }))) {
    $mi = New-Object System.Windows.Controls.MenuItem; $mi.Header = $entry[0]; $mi.Add_Click($entry[1]); [void]$menu.Items.Add($mi)
}
[void]$menu.Items.Add($miStart)
$miClose = New-Object System.Windows.Controls.MenuItem; $miClose.Header = '關閉便利貼'; $miClose.Add_Click({ if (-not (Test-Path $keepPath)) { $win.Close() } }); [void]$menu.Items.Add($miClose)
$win.ContextMenu = $menu

# appear with a soft slide and fade
$win.Add_Loaded({
    $ui.Root.Opacity = 0; $ui.Slide.Y = 14
    Anim $ui.Root ([System.Windows.UIElement]::OpacityProperty) 1 450
    Anim $ui.Slide ([System.Windows.Media.TranslateTransform]::YProperty) 0 450
})

# every 15 seconds: redraw the clock; pick up a finished sync; sync again after 5 minutes or when the day changes
$timer = New-Object System.Windows.Threading.DispatcherTimer; $timer.Interval = [TimeSpan]::FromSeconds(15)
$timer.Add_Tick({
    try {
        if ($script:worker -and $script:worker.HasExited) { $script:worker = $null; $script:hint = '' }
        if ((Get-Date) -gt $script:hintUntil) { $script:hint = ''; $script:hintUntil = [datetime]::MaxValue }
        if ((Test-Path $keepPath) -and -not (Test-Path $startupLnk)) { Remove-Item -Force -ErrorAction SilentlyContinue $keepPath }   # Startup shortcut deleted by hand: 一直開著 is off
        Check-Launcher
        $today = (Now).Date
        if ((Test-Path $linkPath) -and (((Get-Date) - $script:lastSync).TotalSeconds -ge $syncEvery -or $today -ne $script:lastDay)) { $script:lastDay = $today; Start-Sync }
        Render
    } catch {}
})
$timer.Start()
# every 0.7 s: the focus countdown, finished workers, the quick check of the website, and a link code in the clipboard
$fast = New-Object System.Windows.Threading.DispatcherTimer; $fast.Interval = [TimeSpan]::FromMilliseconds(700)
$script:fastN = 0
$fast.Add_Tick({ try {
    if ($script:worker -and $script:worker.HasExited) { $script:worker = $null; if (-not $script:actWorker) { $script:hint = '' }; Render }
    if ($script:actWorker -and $script:actWorker.HasExited) { $script:actWorker = $null; Finish-Act }
    if ($script:liveWorker -and $script:liveWorker.HasExited) { $script:liveWorker = $null; $script:focusSig = ''; Render-Focus $script:palette }
    elseif ($script:focusOn) { Render-Focus $script:palette }   # the countdown ticks every second
    Check-Live
    Check-Update
    $script:fastN++
    if ($script:fastN % 3 -eq 0 -and (-not (Test-Path $linkPath) -or (Read-Json $statusPath).state -eq 'relink')) { if (Try-Link) { Start-Sync; Render } }
} catch {} })
$fast.Start()
if (-not (Test-Path $linkPath)) { [void](Try-Link) }
if (Test-Path $linkPath) { Start-Sync; Render }
[void]$win.ShowDialog()
if ($script:restarting) {   # the new version takes over: free the single-copy lock, open it through its own launcher, and tell the old launcher to stop
    $script:mutex.ReleaseMutex(); $script:mutex.Dispose()
    Start-Process wscript.exe ('"' + $launcher + '"')
    exit 3
}
