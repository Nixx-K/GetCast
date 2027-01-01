# generated file
#db backups - keeps the newest 10


# Backs up the database from DATABASE_URL in the root .env and proves that the backup restores.
# Needs Docker Desktop running (pg_dump and pg_restore run inside a postgres image, nothing to install).
#
# Usage, from the backend root in PowerShell:
#   .\scripts\db-backup.ps1 backup
#   .\scripts\db-backup.ps1 verify                       # newest dump in backups\
#   .\scripts\db-backup.ps1 verify backups\some.dump     # a specific dump
#
# Optional: $env:PG_IMAGE = "postgres:17"  (default postgres:18; the client must not be OLDER than the server)

param(
    [Parameter(Position = 0)][ValidateSet("backup", "verify")][string]$Command = "backup",
    [Parameter(Position = 1)][string]$File
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$BackupDir = Join-Path $Root "backups"
$KeepLast = 10
$Image = if ($env:PG_IMAGE) { $env:PG_IMAGE } else { "postgres:18" }

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw "Docker was not found. Start Docker Desktop (or install it) and try again."
}

function Get-DatabaseUrl {
    $envFile = Join-Path $Root ".env"
    $line = Get-Content $envFile | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
    if (-not $line) { throw "DATABASE_URL not found in $envFile" }

    $url = ($line -split '=', 2)[1].Trim().Trim('"').Trim("'")
    $url = $url -replace '-pooler', ''                 # pg_dump needs the direct connection, not the pooler
    $url = ($url -split '\?')[0] + '?sslmode=require'   # drop Prisma-only parameters 
    return $url
}

function Invoke-Backup {
    New-Item -ItemType Directory -Force $BackupDir | Out-Null
    $name = "getcast-{0}.dump" -f (Get-Date -Format "yyyyMMdd-HHmmss")

    #the connection string travels as an environment variable, not as a visible command-line argument
    $env:BACKUP_URL = Get-DatabaseUrl
    $env:BACKUP_FILE = $name
    try {
        Write-Host "Dumping the database..."
        docker run --rm -e BACKUP_URL -e BACKUP_FILE -v "${BackupDir}:/backups" $Image sh -c 'pg_dump $BACKUP_URL --format=custom --schema=public --no-owner --no-privileges --file=/backups/$BACKUP_FILE'
        if ($LASTEXITCODE -ne 0) { throw "pg_dump failed, see the message above." }
    }
    finally {
        Remove-Item Env:BACKUP_URL, Env:BACKUP_FILE -ErrorAction SilentlyContinue
    }

    $path = Join-Path $BackupDir $name
    $sizeKb = [math]::Round((Get-Item $path).Length / 1KB, 1)
    Write-Host "Backup saved: $path ($sizeKb KB)"

    #keep only the newest dumps
    Get-ChildItem $BackupDir -Filter *.dump | Sort-Object LastWriteTime -Descending |
        Select-Object -Skip $KeepLast | Remove-Item
    Write-Host "Next step: .\scripts\db-backup.ps1 verify"
}

function Invoke-Verify {
    if ($File) {
        $dump = (Resolve-Path $File).Path
    }
    else {
        $newest = Get-ChildItem $BackupDir -Filter *.dump -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if (-not $newest) { throw "No dump found in $BackupDir. Run the backup command first." }
        $dump = $newest.FullName
    }
    $dir = Split-Path $dump -Parent
    $leaf = Split-Path $dump -Leaf
    $container = "getcast-verify"

    if (docker ps -aq --filter "name=$container") { docker rm -f $container | Out-Null }

    try {
        Write-Host "Starting a throwaway Postgres ($Image)..."
        docker run -d --name $container -e POSTGRES_PASSWORD=verify -v "${dir}:/backups:ro" $Image | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Could not start the test container." }

        $ready = $false
        for ($i = 0; $i -lt 40; $i++) {
            docker exec $container pg_isready -h localhost -U postgres | Out-Null
            if ($LASTEXITCODE -eq 0) { $ready = $true; break }
            Start-Sleep -Seconds 1
        }
        if (-not $ready) { throw "The test database did not start in time." }

        Write-Host "Restoring $leaf ..."
        docker exec $container pg_restore -U postgres -d postgres --no-owner "/backups/$leaf"
        if ($LASTEXITCODE -ne 0) {
            Write-Warning "pg_restore reported problems. Check the messages above and the row counts below."
        }

        Write-Host "Rows in the restored database:"
        @'
SELECT 'User' AS table_name, count(*) AS rows FROM "User"
UNION ALL SELECT 'TalentProfile', count(*) FROM "TalentProfile"
UNION ALL SELECT 'ClientProfile', count(*) FROM "ClientProfile"
UNION ALL SELECT 'Casting', count(*) FROM "Casting"
UNION ALL SELECT 'CastingRole', count(*) FROM "CastingRole"
UNION ALL SELECT 'Application', count(*) FROM "Application"
UNION ALL SELECT 'TalentProject', count(*) FROM "TalentProject";
'@ | docker exec -i $container psql -U postgres -d postgres
        if ($LASTEXITCODE -ne 0) { throw "The restored database is missing expected tables, the backup is not usable." }

        Write-Host "Verification finished. Compare the counts with your live database."
    }
    finally {
        docker rm -f $container | Out-Null
    }
}

switch ($Command) {
    "backup" { Invoke-Backup }
    "verify" { Invoke-Verify }
}