# Arquitectura y patrones

React se comunica por HTTP con un backend modular en Spring Boot. El núcleo usa arquitectura hexagonal y las operaciones de trazabilidad registran eventos de dominio. El servicio de predicción se puede desplegar por separado. El detalle del lote presenta los eventos que la cuenta puede consultar según su rol.

Los casos de uso en `application` dependen del dominio y de puertos. `infrastructure/configuration` conecta los adaptadores con esos puertos. Una prueba comprueba la independencia de `domain` y `application` respecto de Spring, JDBC y los adaptadores. El portal React se incluye en `main`. El cliente Flutter se desarrolla en `feature/mobile`.

| Patrón | Implementación | Propósito |
|---|---|---|
| Adapter | TrazabilidadController, SqlServerStore, CuentaSpringAdapter, HttpXgboostAdapter | Traducir HTTP/JWT/JDBC/IA hacia los contratos del núcleo |
| Facade | PortalFacade implementa PortalUseCase | Presentar operaciones del portal y aplicar roles/pertenencia; delegar reglas a casos de uso |
| Decorator | MedicionPrediccionDecorator | Contar llamadas, fallos y tiempo del predictor sin cambiarlo ni reintentar |
| Factory Method | EventoFactory y sus creadores concretos | Construir sobres de eventos por operación |
| Simple Factory | PredictorFactory | Elegir reglas o adaptador XGBoost según configuración |
| Builder | LoteBuilder | Construir un lote validado desde el contrato de entrada |
| Singleton administrado | Beans de Spring, incluido el predictor decorado | Una instancia por bean/contexto, con inyección; no es un singleton global de JVM |
| Repository | LoteRepositoryPort, CalidadRepositoryPort, RiesgoRepositoryPort | Independizar la lógica de memoria o SQL Server |
| Strategy | PrediccionRiesgoPort | Intercambiar algoritmos/adaptadores sin modificar el caso de uso |
| Dependency Injection | BeansConfiguration | Componer servicios y adaptadores explícitamente |

Factory no crea procedimientos almacenados. Los procedimientos se definen en T-SQL; SqlServerStore los invoca mediante JDBC. Los repositorios y el pool se comparten; cada Builder se crea para una operación.

## Eventos dentro de hexagonal

Cada escritura de negocio y su sobre de evento se guardan en la misma unidad de trabajo. Tanto H2 como SQL Server utilizan TransactionTemplate; en memoria se usa snapshot y rollback sincronizado. El servicio de predicción se llama antes de abrir la transacción para evitar mantener bloqueos mientras se espera HTTP.

La tabla `outbox_eventos` conserva los eventos pendientes de publicación. El sobre de calidad de versión 2 identifica tanto el lote como la evaluación. Los eventos previos conservan su versión.

## Registro de una cata

El portal muestra un puntaje preliminar con los datos del formulario. La API valida la solicitud, toma la identidad de la sesión y delega en `RegistrarCalidadService`, que verifica el rol y calcula el resultado definitivo.

```mermaid
sequenceDiagram
    actor Catador
    participant Web as Portal React
    participant API as API REST
    participant Caso as Caso de uso
    participant Listener as Listener Spring
    participant BD as Base de datos

    Catador->>Web: Confirma la ficha de cata
    Web->>API: POST /api/lotes/{id}/evaluaciones
    API->>Caso: Solicitud validada y cuenta autenticada
    Caso->>Caso: Verifica el rol y calcula el puntaje
    Caso->>BD: Consulta el lote y el UUID de la ficha
    alt Ficha nueva
        Caso->>BD: Guarda la ficha
        Caso->>Listener: Publica EvaluacionCalidadRegistrada
        Listener->>BD: Inserta el evento en el outbox
        Note over Caso,BD: La ficha y el evento comparten transacción
        Caso-->>API: Devuelve la ficha registrada
    else Reintento idéntico
        Caso-->>API: Devuelve la ficha original
    else UUID reutilizado con otros datos o cuenta
        Caso-->>API: Devuelve un error de conflicto
    end
    API-->>Web: HTTP 201 con la ficha o 409 por conflicto
    Web-->>Catador: Muestra el resultado o el error
```

Spring entrega el evento a `EncolarCalidadRegistrada` de forma síncrona. Si el listener falla, se revierte el guardado de la ficha. El diagrama parte de una solicitud válida, un catador autorizado y un lote existente. El contrato REST detalla los errores de validación y acceso. [Contrato de la API](API.md)

## Acceso y límites

Con seguridad activa, el backend verifica el JWT y aplica los permisos de la cuenta. El productor consulta y registra cosechas en sus parcelas. El supervisor y el catador operan sobre los lotes de una cooperativa. El transportista consulta y actualiza sus envíos asignados. El alcance actual es una sola cooperativa. La interfaz muestra los módulos disponibles para cada rol.

React usa Keycloak con PKCE y conserva el token en memoria. Los cambios de rol se reflejan al renovar el token o iniciar una sesión. El lanzador usa Keycloak por defecto. El modo explícito `-OperadorLocal` habilita una identidad compartida para pruebas en `127.0.0.1`.

Una cuenta puede tener varios roles y acceder a los módulos que esos roles autorizan.
