# Start the installed game on an Android SDK emulator. Keep this shell open
# while playing. Ctrl+C restores the emulator's original scheduling settings.
param(
    [Parameter(Mandatory)][ValidatePattern('^emulator-[0-9]+$')][string]$Serial,
    [string]$Adb = "adb",
    [switch]$Restart
)
$ErrorActionPreference = 'Stop'
$package = (Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'android-release.json') | ConvertFrom-Json).package
function Invoke-GameShell([string]$Command) {
    $output = & $Adb -s $Serial shell $Command
    if ($LASTEXITCODE -ne 0) { throw "adb shell failed: $Command" }
    return ($output -join "`n").Trim()
}
if ((Invoke-GameShell 'getprop ro.kernel.qemu') -cne '1' -or
    (Invoke-GameShell 'getprop ro.hardware') -cne 'ranchu') { throw 'Android SDK emulator required.' }
if (!(Invoke-GameShell "pm path $package")) { throw "Install $package first." }
$keys = @('angle_gl_driver_selection_pkgs','angle_gl_driver_selection_values')
foreach ($key in $keys) {
    if ((Invoke-GameShell "settings get global $key") -cne 'null') {
        throw "Existing Android graphics preference preserved: $key"
    }
}
if (Invoke-GameShell "pidof $package || true") {
    if (!$Restart) { throw 'Exit the game first or use -Restart to close the running game.' }
    Invoke-GameShell "am force-stop $package"
}
$port = $Serial.Substring('emulator-'.Length)
$vm = @(Get-CimInstance Win32_Process -Filter "Name='qemu-system-x86_64-headless.exe' OR Name='qemu-system-x86_64.exe'" |
    Where-Object { $_.CommandLine -cmatch "(?:^|\s)-port\s+$port(?:\s|$)" })
$cpu = @(Get-CimInstance Win32_Processor)
$proc = $null
try {
    # This mask was measured on the two-CCD 8940HX. Other processors retain
    # Windows scheduling. Never change a process with an ambiguous port.
    if ($vm.Count -eq 1 -and $cpu.Count -eq 1 -and $cpu[0].Name.Trim() -ceq 'AMD Ryzen 9 8940HX with Radeon Graphics' -and
        $cpu[0].NumberOfLogicalProcessors -eq 32 -and [IntPtr]::Size -eq 8) {
        $qemu = Get-Process -Id $vm[0].ProcessId
        $mask = $qemu.ProcessorAffinity
        $priority = $qemu.PriorityClass
        if (($mask.ToInt64() -band 4294901760L) -eq 4294901760L) {
            $proc = $qemu
            $proc.PriorityClass = 'AboveNormal'
            $proc.ProcessorAffinity = 4294901760L
            Write-Output "Emulator $port on logical CPUs 16-31"
        }
    }
    try {
        Invoke-GameShell "settings put global $($keys[0]) $package"
        Invoke-GameShell "settings put global $($keys[1]) angle"
        Invoke-GameShell "am start -n $package/.MainActivity"
        Start-Sleep -Seconds 7
    } finally {
        foreach ($key in $keys) {
            Invoke-GameShell "settings delete global $key" | Out-Null
        }
    }
    $gamePid = Invoke-GameShell "pidof $package || true"
    if (!$gamePid) { throw 'Game launch failed.' }
    Invoke-GameShell "dumpsys gpu | grep -F -A7 'appPackageName = $package' | head -8"
    if ($proc) {
        Write-Output 'Keep this window open while playing. Ctrl+C restores scheduling.'
        while (!$proc.HasExited -and (Invoke-GameShell "pidof $package || true") -eq $gamePid) {
            Start-Sleep -Seconds 5
        }
    }
} finally {
    if ($proc -and !$proc.HasExited) {
        $proc.ProcessorAffinity = $mask
        $proc.PriorityClass = $priority
    }
}
