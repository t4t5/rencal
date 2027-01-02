# Windows PowerShell provides the desktop UI Automation assemblies.
param([string]$Archive = 'renCal-smoke.zip')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes

$temp = New-Item -ItemType Directory -Path "$env:TEMP\renCal-smoke-$([guid]::NewGuid())"
$process = $null
try {
    Expand-Archive -LiteralPath $Archive -DestinationPath $temp.FullName
    $bin = Join-Path $temp.FullName 'renCal\bin'
    $sample = Join-Path $temp.FullName 'renCal\sample'
    $app = Get-Content -Raw "$bin\nsh\app.json" | ConvertFrom-Json
    if ($app.id -ne 'org.ren.rencal.demo' -or !(Test-Path "$sample\xdg\caldir\config.toml")) {
        throw 'Expected the isolated Windows smoke build and sample calendars.'
    }

    # Mirror Demo.cmd but keep the process handle so we only inspect and
    # shut down the instance started by this test.
    $start = [Diagnostics.ProcessStartInfo]::new("$bin\renCal.exe")
    $start.UseShellExecute = $false
    $start.WorkingDirectory = $sample
    $start.EnvironmentVariables['RENCAL_MOCK_ROOT'] = $sample
    $process = [Diagnostics.Process]::Start($start)

    # This control mounts after settings, calendars and themes have loaded.
    $button = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::AutomationIdProperty, 'compose-event')
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($true) {
        $process.Refresh()
        if ($process.HasExited) { throw "renCal exited during startup ($($process.ExitCode))." }
        if ($timer.Elapsed.TotalSeconds -ge 60) { throw 'Timed out waiting for the Create Event button.' }
        if ($process.MainWindowHandle -ne [IntPtr]::Zero) {
            $window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
            if ($window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $button)) { break }
        }
        Start-Sleep -Milliseconds 250
    }
    if (!$process.CloseMainWindow() -or !$process.WaitForExit(10000) -or $process.ExitCode -ne 0) {
        throw 'renCal did not exit cleanly after closing the main window.'
    }
    Write-Host 'renCal opened the calendar UI and exited cleanly.'
} finally {
    if ($process -and !$process.HasExited) {
        $process.Kill()
        $process.WaitForExit()
    }
    Remove-Item -Recurse -Force -LiteralPath $temp.FullName
}
