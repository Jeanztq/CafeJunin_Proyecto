# Scripts de base de datos

La instalación activa usa los cuatro scripts de `sqlserver/`. Docker Compose monta ese directorio y el inicializador aplica los mismos archivos que puedes ejecutar desde SSMS. [Configuración con Docker](../docs/CONEXIONES.md#sql-server-keycloak-y-xgboost-con-docker)

## SQL Express con autenticación de Windows

Esta opción local requiere la instancia `.\SQLEXPRESS` con TCP/IP activo, `sqlcmd`, JDK x64 y permisos para crear la base y consultar los puertos de la instancia. El acceso al portal mantiene las cuentas de Keycloak. Desde la raíz del proyecto, prepara la base una vez y después inicia el portal.

```powershell
.\scripts\Preparar-SqlExpress.ps1
.\INICIAR-CAFE-JUNIN.cmd -SqlExpress
```

La preparación descarga el controlador de autenticación de Microsoft en `state/jdbc`, verifica la firma y aplica esquema, procedimientos y datos iniciales en una transacción sobre `cafejunin_campo`. Esta base es independiente de `cafejunin` y H2. El inicio detecta el puerto TCP y usa la identidad de Windows del proceso Java. La confianza en el certificado local se limita a este modo de desarrollo.

Para los siguientes arranques basta el segundo comando. Sin `-SqlExpress`, el inicio predeterminado sigue usando H2. Comprueba que [la configuración](http://localhost:8080/api/config) indique `sqlexpress-campo`. Después de guardar una cosecha, puedes comprobar su registro y sus eventos desde SSMS.

```sql
USE cafejunin_campo;
SELECT id, parcela_id FROM dbo.lotes;
SELECT agregado_id, tipo FROM dbo.outbox_eventos;
```

## Usar una instancia de SQL Server desde Windows

1. En SSMS, conéctate a la instancia elegida y abre los archivos de `database/sqlserver` como consultas. Ejecuta `00_database.sql`, `01_schema.sql`, `02_procedures.sql` y `03_seed.sql`, en ese orden. Crean la base `cafejunin`, sus tablas, los procedimientos y los datos iniciales.
2. Antes de iniciar el portal, configura el perfil y la conexión en la misma ventana de PowerShell. El ejemplo usa autenticación de SQL Server y un certificado local de desarrollo. Sustituye el servidor y el puerto por los de tu instancia. Para SQLEXPRESS verifica el puerto TCP habilitado.

```powershell
$credencial = Get-Credential -Message 'Cuenta de SQL Server con acceso a cafejunin'
$env:DB_USER = $credencial.UserName
$env:DB_PASSWORD = $credencial.GetNetworkCredential().Password
$env:DB_URL = 'jdbc:sqlserver://localhost:1433;databaseName=cafejunin;encrypt=true;trustServerCertificate=true'
$env:SPRING_PROFILES_ACTIVE = 'sqlserver'
.\INICIAR-CAFE-JUNIN.cmd
```

3. En otra terminal consulta `(Invoke-RestMethod http://localhost:8080/api/info).perfiles`. Debe incluir `sqlserver`. Tras registrar una cata, puedes consultar `SELECT COUNT(*) FROM cafejunin.dbo.evaluaciones_calidad;` en SSMS. Keycloak gestiona el acceso de los usuarios al portal.

Con el arranque habitual, el perfil `local` persiste en H2. Al elegir otra base se muestran los datos que contiene esa base. El cambio de perfil no copia los lotes que ya registraste en H2.

SQL Server administra sus archivos de datos fuera del repositorio. `migrations/` y `dev/` conservan los scripts históricos de PostgreSQL, fuera del flujo de instalación actual. El perfil `local` aplica el esquema H2 de `backend/src/main/resources/db/local.sql` y guarda los datos en `state/`.
