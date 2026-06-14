# PowerShell deployment script for Smart Watering Control App using winget & surge.sh

$domain = "watering-control-$(Get-Random -Minimum 100000 -Maximum 999999).surge.sh"
$email = "water-sim-$(Get-Random -Minimum 10000 -Maximum 99999)@example.com"
$password = "WaterSimPass123!"

Write-Output "=== Starting Deployment Process ==="

# 1. Check if Node.js is installed
$nodeInstalled = $null
try {
    $nodeVersion = node -v 2>$null
    if ($nodeVersion) {
        Write-Output "Node.js is already installed ($nodeVersion)"
        $nodeInstalled = $true
    }
} catch {
    $nodeInstalled = $false
}

if (-not $nodeInstalled) {
    Write-Output "Node.js not found. Installing via winget..."
    
    # Run winget install for Node.js
    winget install --id OpenJS.NodeJS --silent --accept-source-agreements --accept-package-agreements
    
    Write-Output "Installation command triggered. Waiting for 30 seconds..."
    Start-Sleep -Seconds 30
    
    # Refresh PATH environment variable
    Write-Output "Refreshing PATH variables..."
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
}

# Double check node
try {
    $nodeVersion = node -v 2>$null
    if ($nodeVersion) {
        Write-Output "Node.js verified: $nodeVersion"
    } else {
        Write-Error "Node.js was installed but still not found in PATH. Please restart terminal or try running the script again."
        exit 1
    }
} catch {
    Write-Error "Failed to verify Node.js in path."
    exit 1
}

# 2. Deploy via Surge.sh
Write-Output "Deploying static website to Surge.sh..."
Write-Output "Domain: http://$domain"

# Create stdin inputs: Email, then Password
# Surge prompts for email, then password (hidden), then confirms project and domain if not passed as args.
# Since we pass --project . and --domain, it will only prompt for Email and Password.
$stdin = "$email`n$password`n"

# Execute npx surge with piped credentials
$stdin | npx surge --project . --domain $domain

Write-Output "=== Deployment Finished ==="
Write-Output "Public Link: http://$domain"
