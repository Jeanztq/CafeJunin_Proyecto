$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$sql = Join-Path $raiz 'database/sqlserver'
$directorio = Join-Path $raiz 'state/jdbc'
$archivo = 'mssql-jdbc_auth-12.10.2.x64.dll'
New-Item -ItemType Directory -Force -Path $directorio | Out-Null
$dll = Join-Path $directorio $archivo
if (-not (Test-Path -LiteralPath $dll)) {
    Invoke-WebRequest -UseBasicParsing -Uri "https://repo.maven.apache.org/maven2/com/microsoft/sqlserver/mssql-jdbc_auth/12.10.2.x64/$archivo" -OutFile $dll
}
$firma = Get-AuthenticodeSignature -LiteralPath $dll
if ($firma.Status -ne 'Valid' -or $firma.SignerCertificate.Subject -notmatch '^CN=Microsoft Corporation,') {
    throw 'Firma de Microsoft no valida. Revise el controlador en state/jdbc.'
}

# Mantener la base de campo separada de los datos de instalaciones anteriores.
$conexion = @('-S', '.\SQLEXPRESS', '-E', '-C', '-b')
& sqlcmd.exe @conexion -Q "IF DB_ID(N'cafejunin_campo') IS NULL CREATE DATABASE cafejunin_campo;"
if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar cafejunin_campo.' }
$temporal = New-TemporaryFile
try {
    $lotes = foreach ($nombre in '01_schema.sql','02_procedures.sql','03_seed.sql') {
        $texto = Get-Content -LiteralPath (Join-Path $sql $nombre) -Raw -Encoding UTF8
        if ($texto -notmatch '^USE cafejunin;') { throw "Revise la base de destino de $nombre" }
        $texto -replace '^USE cafejunin;', 'USE cafejunin_campo;'
    }
    @('SET XACT_ABORT ON;', 'BEGIN TRANSACTION;', 'GO') + $lotes + @('COMMIT;', 'GO') |
        Set-Content -LiteralPath $temporal.FullName -Encoding UTF8
    & sqlcmd.exe @conexion -d cafejunin_campo -f 65001 -i $temporal.FullName
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo instalar el esquema de campo.' }
    Write-Host 'Base cafejunin_campo preparada.'
} finally {
    Remove-Item -LiteralPath $temporal.FullName
}
