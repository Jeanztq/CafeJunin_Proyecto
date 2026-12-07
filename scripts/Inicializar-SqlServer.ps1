$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '../infra')
try {
 $comando = 'SQLCMDPASSWORD="$MSSQL_SA_PASSWORD" exec /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -b -i "/scripts/$1"'
 # El modo heredado de PowerShell necesita escapar las comillas para enviarlas a la shell del contenedor.
 if ($PSVersionTable.PSVersion -lt [version]'7.3' -or $PSNativeCommandArgumentPassing -eq 'Legacy') {
  $comando = $comando.Replace('"', '\"')
 }
 foreach ($archivo in @('00_database.sql','01_schema.sql','02_procedures.sql','03_seed.sql')) {
  docker compose exec -T sqlserver sh -c $comando -- $archivo
  if ($LASTEXITCODE -ne 0) { throw "Falló $archivo" }
 }
} finally { Pop-Location }
