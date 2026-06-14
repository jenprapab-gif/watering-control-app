# Portable Node.js & Surge Deployment Script
$domain = "watering-control-$(Get-Random -Minimum 100000 -Maximum 999999).surge.sh"
$email = "water-sim-$(Get-Random -Minimum 10000 -Maximum 99999)@example.com"
$password = "WaterSimPass123!"

$portableDir = "C:\Users\anoth\.gemini\antigravity\scratch\node-portable"
$zipPath = Join-Path $portableDir "node.zip"

Write-Output "=== Portable Deployment Script Started ==="

# 1. Create portable directory
if (-not (Test-Path $portableDir)) {
    New-Item -ItemType Directory -Path $portableDir -Force | Out-Null
}

# 2. Check if portable Node already exists
$nodePath = Join-Path $portableDir "node-v22.12.0-win-x64\node.exe"
$npxPath = Join-Path $portableDir "node-v22.12.0-win-x64\npx.cmd"

if (-not (Test-Path $nodePath)) {
    Write-Output "Portable Node.js not found. Downloading..."
    
    # Download Node.js portable zip (approx 30MB)
    $url = "https://nodejs.org/dist/v22.12.0/node-v22.12.0-win-x64.zip"
    curl.exe -L -o $zipPath $url
    
    Write-Output "Extracting Node.js zip..."
    Expand-Archive -Path $zipPath -DestinationPath $portableDir -Force
    
    # Clean up zip
    Remove-Item -Path $zipPath -Force
} else {
    Write-Output "Portable Node.js already exists."
}

# 3. Create global npm folder to prevent lstat error
$npmGlobalFolder = "C:\Users\anoth\AppData\Roaming\npm"
if (-not (Test-Path $npmGlobalFolder)) {
    New-Item -ItemType Directory -Path $npmGlobalFolder -Force | Out-Null
}

# 4. Deploy using portable npx and surge
Write-Output "Deploying static site to Surge..."
Write-Output "Target Domain: http://$domain"

# Stdin inputs
$stdin = "$email`n$password`n"

# Add portable node to PATH for this process so npx can find it
$env:Path += ";$portableDir\node-v22.12.0-win-x64"

# Run npx command
$stdin | & $npxPath surge --project . --domain $domain

Write-Output "=== Deployment Finished ==="
Write-Output "Public URL: http://$domain"
