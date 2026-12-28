# Café Junín

Plataforma de trazabilidad para cooperativas de café de especialidad en Junín, Perú. Cada lote reúne el origen de la cosecha, las evaluaciones del catador y los movimientos del transporte. El supervisor puede usar la humedad ambiental y la demora del traslado para estimar el riesgo y decidir cómo atender una alerta.

## Flujo del lote

1. El productor registra la cosecha en una parcela de su cuenta.
2. El catador evalúa una muestra. El servidor calcula el puntaje de la ficha clásica SCA a partir de diez atributos y los defectos de taza. Guarda la evaluación, el responsable y el evento en una misma transacción.
3. El supervisor consulta la predicción de riesgo y los datos que dieron origen a cada alerta. Una probabilidad superior a 0,70 genera una alerta para revisión humana.
4. El transportista registra la salida, los controles de ruta y las incidencias de sus envíos asignados.
5. En destino, el supervisor compara la carga despachada con el peso recibido, registra el estado del café y confirma el cierre. El historial queda disponible para consulta.

## Arquitectura

El backend Java con Spring Boot utiliza puertos y adaptadores. Los casos de uso dependen de interfaces para identificar al usuario, guardar datos y solicitar predicciones. El dominio contiene las reglas de cosecha, calidad, riesgo y transporte. Spring conecta esas interfaces con sus implementaciones al arrancar.

```mermaid
flowchart LR
    Web["React + Vite"] -->|"REST / JSON"| Rest["Controladores Spring"]
    Web -->|"Inicio de sesión"| Id["Keycloak"]
    Rest --> Casos["Casos de uso y dominio"]
    Casos -->|"Puerto de repositorio"| Jdbc["Adaptadores JDBC"]
    Jdbc --> DB["SQL Server o H2"]
    Casos -->|"Puerto de predicción"| Pred["Adaptador HTTP"]
    Pred --> IA["Python · FastAPI + XGBoost"]
```

Los eventos de negocio se escriben en `outbox_eventos` junto con la operación que los origina. El portal puede reconstruir el historial del lote. La distribución de eventos a un broker externo está pendiente. [Secuencia de registro de una cata](docs/ARQUITECTURA.md#registro-de-una-cata)

## Inicio local

Desde la raíz del repositorio, en Windows con **JDK 17**, **Node.js 24** y **Docker Desktop** con contenedores Linux, ejecuta en PowerShell

```powershell
.\scripts\Compilar.ps1
.\scripts\Iniciar-Portal.ps1
```

El primer comando instala las dependencias de la web, compila con Vite y ejecuta Maven Wrapper para verificar y empaquetar el backend. El segundo inicia el JAR de `backend/target/` y arranca Keycloak si hace falta. Abre el [portal local](http://localhost:8080). Para el primer recorrido, registra un lote como productor y abre **Calidad** como catador. Las cuentas locales y el alta del autenticador están en la [guía de conexiones](docs/CONEXIONES.md).

Por defecto, los lotes se conservan en H2 en archivo y el riesgo se calcula con reglas locales. Para activar SQL Server y el predictor XGBoost, configura las variables de entorno, levanta los servicios con Docker Compose e inicializa el esquema. El modelo incluido se entrenó con datos sintéticos y requiere validación de campo para uso operativo. [Configuración de servicios](docs/CONEXIONES.md) · [Preparación de SQL Server](database/README.md)

### Registro en campo

En Windows puedes usar [SQL Express con tu cuenta de Windows](database/README.md#sql-express-con-autenticación-de-windows) y mantener los datos de campo separados de H2. Una vez preparada la base, inicia con `.\INICIAR-CAFE-JUNIN.cmd -SqlExpress`.

El productor debe abrir **Lotes → Registrar cosecha** con conexión para cargar sus parcelas. Si se pierde la conexión al guardar, el portal conserva el lote en ese navegador. Al volver a tener red, entra con la misma cuenta y pulsa **Sincronizar** en **Lotes**. Cada reintento utiliza el mismo identificador para evitar duplicados.

El almacenamiento del navegador es local, sin cifrado adicional. Usa un dispositivo propio y evita borrar los datos del sitio antes de sincronizar. El arranque del portal y el inicio de sesión requieren conexión al servidor.

## Desarrollo y pruebas

| Componente | Ubicación | Comprobación |
|---|---|---|
| Portal React/Vite | `web/` | `npm ci`, `npm test` y `npm run build` |
| API Spring Boot | `backend/` | Tras compilar la web, `.\mvnw.cmd clean verify` en Windows o `bash ./mvnw clean verify` en Linux |
| Predicción FastAPI/XGBoost | `ai-service/` | En un entorno virtual Python 3.12, `python -m pip install -r requirements.txt` y `python -m pytest -q` |
| Infraestructura local | `infra/` | Docker Compose para identidad, persistencia y predicción |

GitHub Actions comprueba portal, backend y servicio de IA en cada push y pull request. La prueba JDBC contra SQL Server se habilita por separado con una base inicializada. [Arquitectura](docs/ARQUITECTURA.md) · [Contrato REST](docs/API.md) · [Modelo de datos](docs/MODELO-DE-DATOS.md) · [Casos de uso](docs/CASOS-DE-USO.md)
