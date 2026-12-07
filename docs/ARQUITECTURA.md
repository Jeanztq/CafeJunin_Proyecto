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

En HU08, RegistrarCalidadService valida el rol, comprueba el lote y reconoce reintentos por UUID de ficha. Persiste la evaluación y publica EvaluacionCalidadRegistrada a través de PublicarCalidadPort. Spring entrega el evento al consumidor local EncolarCalidadRegistrada, que escribe el sobre en el outbox dentro de la misma transacción. Un fallo del consumidor revierte la ficha. El sobre de calidad versión 2 identifica tanto el lote como la evaluación. Los sobres previos conservan su versión.

La entrega al consumidor local es síncrona. La tabla outbox conserva eventos pendientes para un futuro publicador externo. El flujo de la ficha se ejecuta en un solo backend.

## Acceso y límites

Con seguridad activa, el backend verifica el JWT y aplica los permisos de la cuenta. El productor consulta y registra cosechas en sus parcelas. El supervisor y el catador operan sobre los lotes de una cooperativa. El transportista consulta y actualiza sus envíos asignados. El alcance actual es una sola cooperativa. La interfaz muestra los módulos disponibles para cada rol.

React usa Keycloak con PKCE y conserva el token en memoria. Los cambios de rol se reflejan al renovar el token o iniciar una sesión. El lanzador usa Keycloak por defecto. El modo explícito `-OperadorLocal` habilita una identidad compartida para pruebas en `127.0.0.1`.

Una cuenta puede tener varios roles y acceder a los módulos que esos roles autorizan.
