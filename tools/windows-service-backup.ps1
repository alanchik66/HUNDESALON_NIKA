# Windows PowerShell 5.1. Install once as the user who already runs Wrangler.
# The only data source is the existing D1 mirror. Never collect analytics here.
param([switch]$Install)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$mirror = Join-Path $PSScriptRoot 'pull-service-metrics.mjs'
$node = Join-Path $env:ProgramFiles 'nodejs\node.exe'
$taskName = 'HUNDESALON_NIKA D1 Backup'

if ($Install) {
    foreach ($path in @($node, $mirror)) {
        if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Required file missing: $path" }
    }
    $scheduler = New-Object -ComObject 'Schedule.Service'
    $scheduler.Connect()
    $folder = $scheduler.GetFolder('\')
    $definition = $scheduler.NewTask(0)
    $definition.RegistrationInfo.Description = 'NIKA: mirror missing daily D1 statistics after sign-in and at 12:45. No visitor data.'
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $definition.Principal.UserId = $sid
    $definition.Principal.LogonType = 3 # Interactive token, no saved password
    $definition.Principal.RunLevel = 0 # Least privilege
    $settings = $definition.Settings
    $settings.MultipleInstances = 2 # IgnoreNew
    $settings.DisallowStartIfOnBatteries = $false
    $settings.StopIfGoingOnBatteries = $false
    $settings.StartWhenAvailable = $true
    $settings.ExecutionTimeLimit = 'PT5M'
    $settings.RestartInterval = 'PT15M'
    $settings.RestartCount = 95
    $logon = $definition.Triggers.Create(9)
    $logon.UserId = $sid
    $logon.Delay = 'PT30S'
    $daily = $definition.Triggers.Create(2)
    $daily.StartBoundary = [DateTime]::Today.AddHours(12).AddMinutes(45).ToString('s')
    $daily.DaysInterval = 1
    $action = $definition.Actions.Create(0)
    $action.Path = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $action.Arguments = '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "' + $PSCommandPath + '"'
    $action.WorkingDirectory = $root
    # TASK_CREATE only. Do not overwrite another task with the same name.
    $registered = $folder.RegisterTaskDefinition($taskName, $definition, 2, $sid, $null, 3)
    Write-Output $registered.Path
    exit 0
}

$state = Join-Path $root 'output\service-backup'
[void][System.IO.Directory]::CreateDirectory($state)
$result = [ordered]@{ checkedUtc = [DateTime]::UtcNow.ToString('o'); status = 'mirror-failed' }
$exitCode = 1
try {
    Set-Location -LiteralPath $root
    $output = & $node $mirror 2>$null
    $code = $LASTEXITCODE
    if ($output) {
        $report = $output | ConvertFrom-Json
        $yesterday = [DateTime]::UtcNow.Date.AddDays(-1)
        $berlin = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTime]::UtcNow, 'W. Europe Standard Time')
        $result.through = $report.through
        $result.expected = $yesterday.ToString('yyyy-MM-dd')
        $result.days = $report.days
        $result.pagesAdded = $report.pages
        $result.securityAdded = $report.security
        $result.separateSamples = @($report.separateSamples).Count
        $result.status = 'incomplete'
        if ($code -eq 0 -and $report.complete -eq $true -and $report.through -eq $result.expected) {
            $result.status = 'complete'
            $exitCode = 0
        } elseif ($code -eq 1 -and $report.complete -eq $false -and
                  $report.through -eq $yesterday.AddDays(-1).ToString('yyyy-MM-dd') -and
                  $berlin.TimeOfDay.TotalMinutes -lt 615) {
            # Older gaps have been mirrored. Yesterday is due in D1 at 10:15 Berlin.
            $result.status = 'awaiting-cloud-collection'
            $exitCode = 0
        }
    }
} catch {
    # Never persist raw process output, paths containing user names, or credentials.
    $result.status = 'mirror-failed'
}
$file = Join-Path $state 'last-run.json'
$temp = Join-Path $state ([Guid]::NewGuid().ToString() + '.tmp')
try {
    [System.IO.File]::WriteAllText($temp, ($result | ConvertTo-Json))
    if ([System.IO.File]::Exists($file)) {
        # Windows PowerShell otherwise converts $null to an empty backup path.
        [System.IO.File]::Replace($temp, $file, [System.Management.Automation.Language.NullString]::Value)
    } else {
        [System.IO.File]::Move($temp, $file)
    }
} finally {
    if ([System.IO.File]::Exists($temp)) { [System.IO.File]::Delete($temp) }
}
exit $exitCode
