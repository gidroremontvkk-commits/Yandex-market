param(
    [switch]$Desktop
)

$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$shortcutDir = if ($Desktop) {
    [Environment]::GetFolderPath("Desktop")
} else {
    Join-Path $projectRoot "shortcuts"
}

New-Item -ItemType Directory -Force -Path $shortcutDir | Out-Null

$items = @(
    @{
        Name = "00 Setup.lnk"
        Target = "run-setup.cmd"
        Description = "Install dependencies and create .env"
    },
    @{
        Name = "01 Login Chrome.lnk"
        Target = "run-login-chrome.cmd"
        Description = "Open Chrome and save Yandex login session"
    },
    @{
        Name = "02 Scrape Electronics.lnk"
        Target = "run-scrape-electronics.cmd"
        Description = "Collect electronics from Yandex Market referral page"
    },
    @{
        Name = "03 Generate Posts.lnk"
        Target = "run-generate-posts.cmd"
        Description = "Generate posts, hooks, and Shorts scripts"
    },
    @{
        Name = "04 Run All.lnk"
        Target = "run-all.cmd"
        Description = "Scrape products and generate posts"
    },
    @{
        Name = "05 Post Telegram.lnk"
        Target = "run-post-telegram.cmd"
        Description = "Publish generated posts to Telegram"
    },
    @{
        Name = "06 Check Products.lnk"
        Target = "run-check-products.cmd"
        Description = "Show how many referral links were found"
    },
    @{
        Name = "07 Scrape Electronics 1000.lnk"
        Target = "run-scrape-electronics-1000.cmd"
        Description = "Collect 1000 electronics referral links and CSV"
    },
    @{
        Name = "08 Run All 1000.lnk"
        Target = "run-all-1000.cmd"
        Description = "Collect 1000 referral links and generate posts"
    }
)

$oldNames = @(
    "01 Scrape Electronics.lnk",
    "02 Generate Posts.lnk",
    "03 Run All.lnk",
    "04 Post Telegram.lnk"
)

if (-not $Desktop) {
    Get-ChildItem -LiteralPath $shortcutDir -Filter "*.lnk" -File | Remove-Item -Force
} else {
    foreach ($oldName in $oldNames) {
        $oldPath = Join-Path $shortcutDir $oldName
        if (Test-Path -LiteralPath $oldPath) {
            Remove-Item -LiteralPath $oldPath -Force
        }
    }
}

$shell = New-Object -ComObject WScript.Shell

foreach ($item in $items) {
    $shortcutPath = Join-Path $shortcutDir $item.Name
    $targetPath = Join-Path $projectRoot $item.Target
    $shortcut = $shell.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = "$env:SystemRoot\System32\cmd.exe"
    $shortcut.Arguments = "/k `"$targetPath`""
    $shortcut.WorkingDirectory = $projectRoot
    $shortcut.Description = $item.Description
    $shortcut.IconLocation = "$env:SystemRoot\System32\shell32.dll,167"
    $shortcut.Save()
}

Write-Host "Shortcuts created in: $shortcutDir"
