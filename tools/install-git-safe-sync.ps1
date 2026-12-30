[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][ValidatePattern('^[0-9A-Fa-f]{64}$')][string]$ExpectedSha256,
    [string]$Repository = 'C:\PROJEKT\HUNDESALON_NIKA',
    [string]$GitExecutable = 'C:\Program Files\Git\cmd\git.exe',
    [switch]$InspectOnly
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$taskName = 'HUNDESALON NIKA Git Sync'
$source = Join-Path $PSScriptRoot 'git-safe-sync.ps1'
$origin = 'https://github.com/alanchik66/HUNDESALON_NIKA.git'
$program = Join-Path $PSHOME 'powershell.exe'
$ops = Join-Path $env:LOCALAPPDATA 'NikaOps'
$stable = Join-Path $ops 'git-sync'
$runner = Join-Path $stable 'git-safe-sync.ps1'
if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) { throw 'Existing sync task: inspect it; do not overwrite.' }
if (-not (Test-Path -LiteralPath $GitExecutable -PathType Leaf)) { throw 'Pinned Git executable not found.' }
if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ine $ExpectedSha256) {
    throw 'Source script differs from reviewed checksum.'
}
if (Test-Path -LiteralPath $ops) {
    $parent = Get-Item -LiteralPath $ops -Force
    if (-not $parent.PSIsContainer -or ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Ops location must be a regular directory.'
    }
}
if (Test-Path -LiteralPath $stable) { throw 'Stable ops directory already exists: inspect it; do not overwrite.' }
$account = [Security.Principal.WindowsIdentity]::GetCurrent()
if ($account.IsSystem -or $account.IsAnonymous -or $account.IsGuest) { throw 'Run as the intended interactive repository owner.' }
$repositoryPath = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $Repository).Path)
if (@($repositoryPath, $GitExecutable, $stable) -match '["\r\n]') { throw 'Invalid scheduler path.' }
$probe = & $program -NoProfile -NonInteractive -File $source -Repository $repositoryPath -ExpectedOrigin $origin -GitExecutable $GitExecutable -InspectOnly
if ($LASTEXITCODE -ne 0 -or ($probe | ConvertFrom-Json).result -ne 'eligible') {
    throw 'The target checkout is not clean, eligible main from the approved GitHub origin.'
}
$arguments = '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "{0}" -Repository "{1}" -GitExecutable "{2}" -StateDirectory "{3}"' -f $runner,$repositoryPath,$GitExecutable,$stable
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 15)
$trigger.Repetition.StopAtDurationEnd = $false
$action = New-ScheduledTaskAction -Execute $program -Argument $arguments -WorkingDirectory $stable
$principal = New-ScheduledTaskPrincipal -UserId $account.Name -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 4)
$task = New-ScheduledTask -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Pull-only fast-forward of clean NIKA main from verified GitHub; never publishes or cleans.'
if ($InspectOnly) {
    [pscustomobject]@{ TaskName = $taskName; State = 'eligible'; Interval = $trigger.Repetition.Interval } | ConvertTo-Json -Compress
} else {
    $null = New-Item -ItemType Directory -Path $stable
    Copy-Item -LiteralPath $source -Destination $runner
    if ((Get-FileHash -LiteralPath $runner -Algorithm SHA256).Hash -ine $ExpectedSha256) {
        throw 'Stable copy failed checksum verification; task not registered.'
    }
    $null = Register-ScheduledTask -TaskName $taskName -InputObject $task
    $registered = Get-ScheduledTask -TaskName $taskName
    [pscustomobject]@{
        TaskName = $registered.TaskName
        State = [string]$registered.State
        Interval = $registered.Triggers[0].Repetition.Interval
        NextRunTime = (Get-ScheduledTaskInfo -TaskName $taskName).NextRunTime
        Checksum = (Get-FileHash -LiteralPath $runner -Algorithm SHA256).Hash
    } | ConvertTo-Json -Compress
}
