[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Repository,
    [string]$ExpectedOrigin = 'https://github.com/alanchik66/HUNDESALON_NIKA.git',
    [string]$GitExecutable = 'git.exe',
    [string]$StateDirectory,
    [switch]$InspectOnly
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'Never'
$before = $null
$target = $null
$after = $null
$phase = 'validate'

function Run-Git {
    $oldPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $output = @(& $GitExecutable -C $script:root @args 2>$null)
        [pscustomobject]@{ Code = $LASTEXITCODE; Lines = $output }
    } finally { $ErrorActionPreference = $oldPreference }
}
function Require-Git {
    $result = Run-Git @args
    if ($result.Code -ne 0) { throw 'git_failed' }
    $result.Lines
}
function One-Git {
    $lines = @(Require-Git @args)
    if ($lines.Count -ne 1) { throw 'unexpected_git_output' }
    ([string]$lines[0]).Trim()
}
function Checkout-Problem {
    $branch = Run-Git symbolic-ref --quiet HEAD
    if ($branch.Code -eq 1) { return 'skipped_detached' }
    if ($branch.Code -ne 0) { throw 'symbolic_ref_failed' }
    if (($branch.Lines -join '') -cne 'refs/heads/main') { return 'skipped_other_branch' }
    foreach ($marker in @('MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD',
                          'rebase-apply', 'rebase-merge', 'sequencer', 'BISECT_LOG')) {
        $markerPath = One-Git rev-parse --path-format=absolute --git-path $marker
        if (Test-Path -LiteralPath $markerPath) { return 'skipped_git_operation' }
    }
    # Ordinary status can suppress changes to index-marked files.
    $entries = @(Require-Git ls-files -v)
    if ($entries -cmatch '^(S|[a-z]) ') { return 'skipped_index_overrides' }
    if (@(Require-Git -c core.fsmonitor=false status --porcelain=v1 --untracked-files=all --ignore-submodules=none).Count) {
        return 'skipped_dirty'
    }
}
function Invoke-Update {
    $top = One-Git rev-parse --show-toplevel
    if ([IO.Path]::GetFullPath($top) -ne $script:root) { throw 'not_checkout_root' }
    $url = One-Git remote get-url origin
    if ($url -cne $ExpectedOrigin) { throw 'origin_mismatch' }
    $upstream = Run-Git for-each-ref '--format=%(upstream)' refs/heads/main
    if ($upstream.Code -ne 0 -or ($upstream.Lines -join '') -cne 'refs/remotes/origin/main') {
        throw 'upstream_mismatch'
    }

    $problem = Checkout-Problem
    if ($problem) { return $problem }
    $script:before = One-Git rev-parse --verify HEAD
    if ($InspectOnly) { return 'eligible' }

    $script:phase = 'fetch'
    $remoteRef = 'refs/remotes/origin/main'
    $oldTracking = Run-Git rev-parse --verify $remoteRef
    $advertised = One-Git ls-remote --exit-code origin refs/heads/main
    if ($advertised -cnotmatch '^([a-f0-9]{40}|[a-f0-9]{64})\trefs/heads/main$') { throw 'invalid_advertised_branch' }
    $script:target = $Matches[1]
    $localObject = Run-Git cat-file -e "$script:target^{commit}"
    if ($localObject.Code -ne 0) {
        # Fetch the exact object advertised by approved GitHub main, without altering any ref.
        $null = Require-Git -c fetch.prune=false -c remote.origin.prune=false fetch --no-tags --no-prune --no-recurse-submodules --no-write-fetch-head --no-auto-maintenance '--refmap=' origin $script:target
        if ((One-Git rev-parse --verify "$script:target^{commit}") -cne $script:target) { throw 'invalid_fetched_object' }
    }
    if ($oldTracking.Code -eq 0) {
        $remoteMoved = Run-Git merge-base --is-ancestor ($oldTracking.Lines -join '') $script:target
        if ($remoteMoved.Code -eq 1) { return 'skipped_remote_rewritten' }
        if ($remoteMoved.Code -ne 0) { throw 'ancestry_check_failed' }
    }

    $expectedOld = if ($oldTracking.Code -eq 0) { $oldTracking.Lines -join '' } else { '0' * $script:target.Length }
    $null = Require-Git update-ref $remoteRef $script:target $expectedOld
    $script:phase = 'compare'
    $counts = (One-Git rev-list --left-right --count "$($script:before)...$($script:target)") -split '\s+'
    if ($counts.Count -ne 2) { throw 'invalid_ancestry_counts' }
    $ahead = [int]$counts[0]
    $behind = [int]$counts[1]
    if ($ahead -and $behind) { return 'skipped_diverged' }
    if ($ahead) { return 'skipped_ahead' }
    if (-not $behind) { return 'up_to_date' }

    $script:phase = 'recheck'
    $problem = Checkout-Problem
    if ($problem) { return $problem }
    if ((One-Git rev-parse --verify HEAD) -cne $script:before -or
        (One-Git remote get-url origin) -cne $ExpectedOrigin) { return 'skipped_checkout_changed' }

    $script:phase = 'fast_forward'
    # Never autostash, invoke user hooks, or overwrite ignored local files.
    $gitDir = One-Git rev-parse --absolute-git-dir
    $noHooks = Join-Path $gitDir 'nika-sync-no-hooks'
    if (Test-Path -LiteralPath $noHooks) { throw 'hook_override_exists' }
    $merge = Run-Git -c "core.hooksPath=$noHooks" -c core.fsmonitor=false merge --ff-only --no-autostash --no-overwrite-ignore --no-stat $script:target
    if ($merge.Code -ne 0) { return 'skipped_merge_refused' }
    $script:after = One-Git rev-parse --verify HEAD
    if ($script:after -cne $script:target) { throw 'head_mismatch' }
    return 'fast_forwarded'
}

$state = 'failed'
$exitCode = 1
try {
    foreach ($gitEnv in 'GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_CONFIG_COUNT','GIT_CONFIG_PARAMETERS','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_NAMESPACE') {
        if ([Environment]::GetEnvironmentVariable($gitEnv)) { throw 'unsupported_git_environment' }
    }
    $root = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $Repository).Path)
    if ($StateDirectory) {
        $statePath = [IO.Path]::GetFullPath($StateDirectory)
        $rootPrefix = $root.TrimEnd('\','/') + [IO.Path]::DirectorySeparatorChar
        if ($statePath -eq $root -or $statePath.StartsWith($rootPrefix,[StringComparison]::OrdinalIgnoreCase)) {
            throw 'state_inside_checkout'
        }
        if (-not (Test-Path -LiteralPath $statePath -PathType Container)) { throw 'missing_state_directory' }
    }
    $state = Invoke-Update
    $exitCode = if ($state -eq 'skipped_merge_refused') { 2 } else { 0 }
} catch {
    # Never emit Git stdout/stderr, URLs, file paths, or exception text into task history.
}
$record = [pscustomobject]@{
    checkedAt = [DateTime]::UtcNow.ToString('o')
    result = $state
    phase = $phase
    before = $before
    upstream = $target
    after = $after
}
$json = ConvertTo-Json -InputObject $record -Compress
if ($StateDirectory -and (Get-Variable statePath -ErrorAction SilentlyContinue) -and $statePath -ne $root -and
    -not $statePath.StartsWith($rootPrefix,[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $statePath -PathType Container)) {
    try {
        $recordPath = Join-Path $statePath 'last-run.json'
        $pending = Join-Path $statePath 'last-run.pending.json'
        [IO.File]::WriteAllText($pending, $json, [Text.UTF8Encoding]::new($false))
        if ([IO.File]::Exists($recordPath)) { [IO.File]::Replace($pending,$recordPath,[NullString]::Value) }
        else { [IO.File]::Move($pending,$recordPath) }
    } catch { $exitCode = 1 }
}
Write-Output $json
exit $exitCode
