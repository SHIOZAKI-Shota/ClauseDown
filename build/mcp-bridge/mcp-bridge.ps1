param([string]$Pipe)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8
$name = $Pipe -replace '^\\\\\.\\pipe\\', ''

Add-Type -Namespace ClauseDown -Name Native -MemberDefinition @'
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetNamedPipeServerProcessId(IntPtr pipe, out uint pid);
[DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
[DllImport("advapi32.dll", SetLastError = true)] public static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
[DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr handle);
'@
$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User

function Test-Owner($pipe) {
    $id = [uint32]0
    if (-not [ClauseDown.Native]::GetNamedPipeServerProcessId($pipe.SafePipeHandle.DangerousGetHandle(), [ref]$id)) { return $false }
    $proc = [ClauseDown.Native]::OpenProcess(0x1000, $false, $id)
    if ($proc -eq [IntPtr]::Zero) { return $false }
    try {
        $token = [IntPtr]::Zero
        if (-not [ClauseDown.Native]::OpenProcessToken($proc, 0x8, [ref]$token)) { return $false }
        try { return (New-Object System.Security.Principal.WindowsIdentity($token)).User -eq $me }
        finally { [ClauseDown.Native]::CloseHandle($token) | Out-Null }
    } finally { [ClauseDown.Native]::CloseHandle($proc) | Out-Null }
}

function Send-Line([string]$text) {
    [Console]::Out.WriteLine($text)
    [Console]::Out.Flush()
}

function Fail([string]$message, [string]$line) {
    $m = [regex]::Match($line, '"id"\s*:\s*(\d+|"[^"]*")')
    if ($m.Success) { Send-Line ('{"jsonrpc":"2.0","id":' + $m.Groups[1].Value + ',"error":{"code":-32000,"message":"' + $message + '"}}') }
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
    if ($line.Trim() -eq '') { continue }
    try {
        $pipe = New-Object System.IO.Pipes.NamedPipeClientStream('.', $name, [System.IO.Pipes.PipeDirection]::InOut)
        $pipe.Connect(3000)
        if (-not (Test-Owner $pipe)) {
            $pipe.Dispose()
            Fail 'ClauseDown 以外のプロセスが接続先を使っています' $line
            continue
        }
        $body = $utf8.GetBytes($line)
        $head = [System.Text.Encoding]::ASCII.GetBytes("POST /mcp HTTP/1.0`r`nHost: clausedown`r`nContent-Type: application/json`r`nAccept: application/json, text/event-stream`r`nContent-Length: $($body.Length)`r`n`r`n")
        $pipe.Write($head, 0, $head.Length)
        $pipe.Write($body, 0, $body.Length)
        $pipe.Flush()
        $buf = New-Object System.IO.MemoryStream
        $pipe.CopyTo($buf)
        $pipe.Dispose()
    } catch {
        Fail 'ClauseDown が起動していないか、設定の「外部の AI からつなぐ（MCP）」がオフです' $line
        continue
    }
    $text = $utf8.GetString($buf.ToArray())
    $split = $text.IndexOf("`r`n`r`n")
    $status = 0
    if ($split -gt 0) { [int]::TryParse($text.Substring(0, $text.IndexOf("`r`n")).Split(' ')[1], [ref]$status) | Out-Null }
    if ($status -ge 200 -and $status -lt 300) {
        $resp = $text.Substring($split + 4).Trim()
        if ($resp) { Send-Line $resp }
    } else {
        Fail "ClauseDown がエラーを返しました（HTTP $status）" $line
    }
}
