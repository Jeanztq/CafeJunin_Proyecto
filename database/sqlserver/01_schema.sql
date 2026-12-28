USE cafejunin;
GO
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO
-- Esquema compartido por los adaptadores JDBC del portal.

IF OBJECT_ID(N'dbo.parcelas',N'U') IS NULL
 CREATE TABLE dbo.parcelas (id uniqueidentifier PRIMARY KEY,nombre nvarchar(160) NOT NULL,ubicacion nvarchar(250) NOT NULL,propietario_subject nvarchar(200) NOT NULL);
GO
IF OBJECT_ID(N'dbo.lotes',N'U') IS NULL
 CREATE TABLE dbo.lotes (id uniqueidentifier PRIMARY KEY,parcela_id uniqueidentifier NOT NULL REFERENCES dbo.parcelas(id),fecha_cosecha date NOT NULL,variedad varchar(30) NOT NULL CHECK(variedad IN ('TYPICA','GEISHA','BOURBON','CATIMOR')),tipo_recoleccion varchar(30) NOT NULL CHECK(tipo_recoleccion IN ('SELECTIVA','GENERAL')),peso_kg decimal(11,3) NOT NULL CHECK(peso_kg>0),registrado_en datetime2 NOT NULL DEFAULT SYSUTCDATETIME());
GO
IF OBJECT_ID(N'dbo.evaluaciones_calidad',N'U') IS NULL
 CREATE TABLE dbo.evaluaciones_calidad (id uniqueidentifier PRIMARY KEY,lote_id uniqueidentifier NOT NULL REFERENCES dbo.lotes(id),defectos_primarios int NOT NULL CHECK(defectos_primarios>=0),defectos_secundarios int NOT NULL CHECK(defectos_secundarios>=0),puntaje_sca float NOT NULL CHECK(puntaje_sca BETWEEN 0 AND 100),registrado_en datetime2 NOT NULL DEFAULT SYSUTCDATETIME());
GO
IF OBJECT_ID(N'dbo.evaluaciones_riesgo',N'U') IS NULL
 CREATE TABLE dbo.evaluaciones_riesgo (id uniqueidentifier PRIMARY KEY,lote_id uniqueidentifier NOT NULL REFERENCES dbo.lotes(id),humedad float NOT NULL CHECK(humedad BETWEEN 0 AND 100),horas_demora float NOT NULL CHECK(horas_demora>=0),probabilidad float NOT NULL CHECK(probabilidad BETWEEN 0 AND 1),modelo nvarchar(160) NOT NULL,simulada bit NOT NULL,genera_alerta bit NOT NULL,registrado_en datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),CONSTRAINT ck_umbral CHECK((probabilidad>0.7 AND genera_alerta=1) OR (probabilidad<=0.7 AND genera_alerta=0)));
GO
IF OBJECT_ID(N'dbo.alertas',N'U') IS NULL
 CREATE TABLE dbo.alertas (id uniqueidentifier PRIMARY KEY,lote_id uniqueidentifier NOT NULL REFERENCES dbo.lotes(id),riesgo_id uniqueidentifier NOT NULL UNIQUE REFERENCES dbo.evaluaciones_riesgo(id),estado varchar(20) NOT NULL CHECK(estado IN ('PENDIENTE','CONFIRMADA','DESCARTADA')),motivo nvarchar(1000),instruccion nvarchar(1000),responsable nvarchar(200),revisada_en datetime2,operacion_id uniqueidentifier,registrada_en datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),CONSTRAINT ck_revision CHECK((estado='PENDIENTE' AND revisada_en IS NULL AND operacion_id IS NULL) OR (estado IN ('CONFIRMADA','DESCARTADA') AND revisada_en IS NOT NULL AND operacion_id IS NOT NULL AND LEN(motivo)>=5 AND responsable IS NOT NULL)),CONSTRAINT ck_instruccion CHECK(estado<>'CONFIRMADA' OR LEN(COALESCE(instruccion,''))>=5));
GO
IF OBJECT_ID(N'dbo.outbox_eventos',N'U') IS NULL
 CREATE TABLE dbo.outbox_eventos (id uniqueidentifier PRIMARY KEY,tipo nvarchar(100) NOT NULL,agregado_id uniqueidentifier NOT NULL,ocurrido_en datetime2 NOT NULL,version int NOT NULL,publicado_en datetime2 NULL,intentos int NOT NULL DEFAULT 0);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='ix_lotes_parcela' AND object_id=OBJECT_ID('dbo.lotes')) CREATE INDEX ix_lotes_parcela ON dbo.lotes(parcela_id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='ix_outbox_pendientes' AND object_id=OBJECT_ID('dbo.outbox_eventos')) CREATE INDEX ix_outbox_pendientes ON dbo.outbox_eventos(ocurrido_en) WHERE publicado_en IS NULL;
GO

-- Las evaluaciones anteriores a HU08 siguen disponibles sin atribuirles datos de cata.
IF OBJECT_ID(N'dbo.fichas_cata', N'U') IS NULL
 CREATE TABLE dbo.fichas_cata (
   evaluacion_id uniqueidentifier PRIMARY KEY REFERENCES dbo.evaluaciones_calidad(id),
   catador_id nvarchar(255) NOT NULL,
   catador_nombre nvarchar(255) NOT NULL,
   fragancia float NOT NULL CHECK (fragancia BETWEEN 0 AND 10),
   sabor float NOT NULL CHECK (sabor BETWEEN 0 AND 10),
   acidez float NOT NULL CHECK (acidez BETWEEN 0 AND 10),
   cuerpo float NOT NULL CHECK (cuerpo BETWEEN 0 AND 10),
   posgusto float NOT NULL CHECK (posgusto BETWEEN 0 AND 10),
   balance float NOT NULL CHECK (balance BETWEEN 0 AND 10),
   uniformidad float NOT NULL CHECK (uniformidad BETWEEN 0 AND 10),
   dulzor float NOT NULL CHECK (dulzor BETWEEN 0 AND 10)
 );
GO
IF COL_LENGTH('dbo.outbox_eventos', 'evaluacion_id') IS NULL
 ALTER TABLE dbo.outbox_eventos ADD evaluacion_id uniqueidentifier NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.evaluaciones_calidad') AND name='ix_calidad_lote')
 CREATE INDEX ix_calidad_lote ON dbo.evaluaciones_calidad(lote_id,registrado_en,id);
GO

-- Los campos nulos identifican fichas históricas cuyo puntaje ingresó el catador.
IF COL_LENGTH('dbo.fichas_cata', 'protocolo') IS NULL
 ALTER TABLE dbo.fichas_cata ADD protocolo varchar(32), umbral_especialidad decimal(5,2),
   taza_limpia float, apreciacion_global float, tazas_leves int, tazas_graves int;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.outbox_eventos') AND name='ix_eventos_lote')
 CREATE INDEX ix_eventos_lote ON dbo.outbox_eventos(agregado_id,ocurrido_en);
GO
IF OBJECT_ID('dbo.ck_fichas_cata_clasica', 'C') IS NULL
 ALTER TABLE dbo.fichas_cata ADD CONSTRAINT ck_fichas_cata_clasica CHECK (
   (protocolo IS NULL AND taza_limpia IS NULL AND apreciacion_global IS NULL
    AND tazas_leves IS NULL AND tazas_graves IS NULL AND umbral_especialidad IS NULL)
   OR (protocolo IS NOT NULL AND protocolo='SCA-2004' AND taza_limpia IS NOT NULL AND taza_limpia IN (0,2,4,6,8,10)
    AND apreciacion_global IS NOT NULL AND apreciacion_global BETWEEN 6 AND 10
    AND tazas_leves IS NOT NULL AND tazas_graves IS NOT NULL AND tazas_leves BETWEEN 0 AND 5 AND tazas_graves BETWEEN 0 AND 5
    AND tazas_graves+tazas_leves<=5 AND umbral_especialidad IS NOT NULL AND umbral_especialidad BETWEEN 0 AND 100)
 );
GO

IF OBJECT_ID('dbo.transportistas','U') IS NULL
 CREATE TABLE dbo.transportistas (
  subject_id nvarchar(255) COLLATE Latin1_General_100_BIN2 PRIMARY KEY, nombre nvarchar(160) NOT NULL
);
GO

IF OBJECT_ID('dbo.envios','U') IS NULL
 CREATE TABLE dbo.envios (
  lote_id uniqueidentifier PRIMARY KEY REFERENCES dbo.lotes(id),
  transportista nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL REFERENCES dbo.transportistas(subject_id),
  asignado_por nvarchar(255) NOT NULL, asignado_en datetime2 NOT NULL,
  salida datetime2, placa VARCHAR(7), peso_carga DECIMAL(11,3),
  CHECK ((salida IS NULL AND placa IS NULL AND peso_carga IS NULL) OR
         (salida IS NOT NULL AND placa IS NOT NULL AND peso_carga IS NOT NULL AND peso_carga > 0))
);
GO

IF OBJECT_ID('dbo.novedades_envio','U') IS NULL
 CREATE TABLE dbo.novedades_envio (
  lote_id uniqueidentifier NOT NULL REFERENCES dbo.envios(lote_id), id uniqueidentifier NOT NULL,
  orden BIGINT IDENTITY(1,1) NOT NULL,
  tipo VARCHAR(20) NOT NULL CHECK(tipo IN ('CONTROL','DESVIO','DERRUMBE','FALLA_MECANICA')),
  lugar nvarchar(160) NOT NULL, descripcion nvarchar(1000) NOT NULL, registrada_en datetime2 NOT NULL,
  PRIMARY KEY(lote_id,id)
);
GO

IF COL_LENGTH('dbo.envios','recibido_en') IS NULL
 ALTER TABLE dbo.envios ADD destino nvarchar(160), peso_recibido decimal(11,3), estado_cafe varchar(12),
   observaciones nvarchar(1000), recibido_por nvarchar(255), recibido_en datetime2;
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name='ck_envios_recepcion' AND parent_object_id=OBJECT_ID('dbo.envios'))
 ALTER TABLE dbo.envios ADD CONSTRAINT ck_envios_recepcion CHECK (
  (recibido_en IS NULL AND destino IS NULL AND peso_recibido IS NULL AND estado_cafe IS NULL
   AND observaciones IS NULL AND recibido_por IS NULL)
  OR (recibido_en IS NOT NULL AND salida IS NOT NULL AND recibido_en >= salida
   AND destino IS NOT NULL AND LEN(TRIM(destino)) > 0 AND peso_recibido IS NOT NULL AND peso_recibido > 0
   AND estado_cafe IS NOT NULL AND estado_cafe IN ('CONFORME','OBSERVADO')
   AND recibido_por IS NOT NULL AND observaciones IS NOT NULL
   AND ((estado_cafe='CONFORME' AND peso_recibido=peso_carga) OR LEN(TRIM(observaciones))>0))
);
GO
