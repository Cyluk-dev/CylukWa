# Análisis de Impacto en Producción: Estrategia 2 Implementada

> Este documento simula cómo se comportaría el sistema en distintos escenarios reales de producción tras la unificación de `main` y `data`. No se modifica código; solo se analiza y documenta.

---

## Resumen ejecutivo

La unificación es **estable y funcional** para nuevas instalaciones tanto en SQLite como en PostgreSQL. Sin embargo, existen **dos escenarios rompedores** para usuarios existentes con datos.

| Escenario | ¿Riesgo? | Severidad |
|-----------|----------|-----------|
| Nueva instalación SQLite | Ninguno | — |
| Nueva instalación PostgreSQL | Ninguno | — |
| Upgrade SQLite con datos en `main.sqlite` | **Sí** | **Alta** |
| Upgrade PostgreSQL con datos en `data` (sin `api_keys`) | **Sí** | **Alta** |
| Dokploy con PostgreSQL | Ninguno | — |
| Dokploy con SQLite (sin volumen) | Pérdida total persiste | Media |
| Docker Compose default | Ninguno | — |

---

## 1. Matriz de escenarios simulados

### 1.1 Nueva instalación SQLite (default)

**Condiciones:** `DATABASE_TYPE` ausente o `=sqlite`, carpeta `data/` vacía.

**Flujo simulado:**
1. TypeORM inicializa la conexión `data` con `synchronize: true`.
2. Crea `cylukwa.sqlite` con **todas** las tablas: `sessions`, `webhooks`, `messages`, `message_batches`, `api_keys`, `audit_logs`.
3. `AuthService.onModuleInit()` hace `count() === 0`.
4. Genera `dev-admin-key` (dev) o `owa_k1_...` (prod) y la guarda en `api_keys`.
5. Escribe `./data/.api-key` con la key cruda.
6. App arranca y responde health check `200`.

**Veredicto:** ✅ **Funciona perfectamente.** Comportamiento equivalente al anterior pero con un solo archivo `.sqlite`.

---

### 1.2 Nueva instalación PostgreSQL

**Condiciones:** `DATABASE_TYPE=postgres`, base vacía.

**Flujo simulado:**
1. TypeORM conecta con `synchronize: false`, `migrationsRun: true`.
2. Ejecuta migración `1770108659848`: crea todas las tablas.
3. Ejecuta migración `1779235200000`: agrega `DEFAULT gen_random_uuid()::varchar`.
4. `AuthService.onModuleInit()` hace `count() === 0`.
5. Inserta la default key. Postgres genera el UUID vía DEFAULT.
6. App arranca y health check `200`.

**Veredicto:** ✅ **Funciona perfectamente.** Persistencia garantizada.

---

### 1.3 Upgrade: usuario existente con SQLite (datos en `main.sqlite`)

**Condiciones:** Tiene `./data/main.sqlite` (con `api_keys` y `audit_logs`) y `./data/cylukwa.sqlite` (con sesiones/mensajes). Actualiza código.

**Flujo simulado:**
1. TypeORM inicializa `data` apuntando a `./data/cylukwa.sqlite`.
2. Con `synchronize: true`, detecta que faltan `api_keys` y `audit_logs` en `cylukwa.sqlite`.
3. TypeORM **crea esas tablas vacías** en `cylukwa.sqlite`.
4. `AuthService.onModuleInit()` hace `count() === 0`.
5. Genera una **nueva API key por defecto**.
6. `./data/main.sqlite` sigue en disco pero **nunca más se lee**.

**Resultado:** El usuario pierde todas sus API keys y audit logs. Las nuevas keys no coinciden con las integradas en sus clientes.

**Veredicto:** ⚠️ **ROMPEDOR.** Requiere migración manual antes del upgrade.

**Mitigación:**
```bash
sqlite3 ./data/cylukwa.sqlite <<EOF
ATTACH './data/main.sqlite' AS main;
INSERT INTO api_keys SELECT * FROM main.api_keys;
INSERT INTO audit_logs SELECT * FROM main.audit_logs;
DETACH main;
EOF
```

---

### 1.4 Upgrade: usuario existente con PostgreSQL (`data` ya en Postgres)

**Condiciones:** Ya usaba `DATABASE_TYPE=postgres` para datos operativos. La tabla `migrations` en Postgres ya registra `1770108659848` como ejecutada (porque creó `sessions`, `webhooks`, `messages`). Pero en esa ejecución anterior **no** creó `api_keys` ni `audit_logs` (vivían en SQLite local).

**Flujo simulado:**
1. TypeORM conecta con `migrationsRun: true`.
2. Revisa tabla `migrations` → ve `1770108659848` ya aplicada.
3. **No re-ejecuta** la migración.
4. `AuthService.onModuleInit()` intenta `count()` sobre `api_keys`.
5. Postgres responde: `relation "api_keys" does not exist`.
6. **La app crashea en el arranque.**

**Veredicto:** ⚠️ **ROMPEDOR.** Este es el escenario más peligroso porque la app no arranca.

**Mitigación:**
- Crear una **nueva migración** (ej. `1779999999999-AddAuthTablesToExistingPostgres.ts`) que cree `api_keys` y `audit_logs` si no existen.
- O ejecutar SQL manual antes del deploy:
```sql
CREATE TABLE IF NOT EXISTS "api_keys" (
  "id" varchar PRIMARY KEY NOT NULL DEFAULT gen_random_uuid()::varchar,
  "name" varchar(100) NOT NULL,
  "keyHash" varchar(64) NOT NULL,
  "keyPrefix" varchar(12) NOT NULL,
  "role" varchar(20) NOT NULL DEFAULT 'operator',
  "allowedIps" text,
  "allowedSessions" text,
  "isActive" boolean NOT NULL DEFAULT true,
  "expiresAt" timestamp,
  "lastUsedAt" timestamp,
  "usageCount" integer NOT NULL DEFAULT 0,
  "createdAt" timestamp NOT NULL DEFAULT NOW(),
  "updatedAt" timestamp NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS "IDX_df3b25181df0b4b59bd93f16e1" ON "api_keys" ("keyHash");

CREATE TABLE IF NOT EXISTS "audit_logs" (
  "id" varchar PRIMARY KEY NOT NULL DEFAULT gen_random_uuid()::varchar,
  "action" varchar(50) NOT NULL,
  "severity" varchar(10) NOT NULL DEFAULT 'info',
  "apiKeyId" varchar(36),
  "apiKeyName" varchar(100),
  "sessionId" varchar(36),
  "sessionName" varchar(100),
  "ipAddress" varchar(45),
  "userAgent" varchar(500),
  "method" varchar(10),
  "path" varchar(500),
  "statusCode" integer,
  "metadata" text,
  "errorMessage" text,
  "createdAt" timestamp NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "IDX_cee5459245f652b75eb2759b4c" ON "audit_logs" ("action");
CREATE INDEX IF NOT EXISTS "IDX_741fa976d1e04e695f3aa23cb8" ON "audit_logs" ("apiKeyId");
CREATE INDEX IF NOT EXISTS "IDX_dd2b6e43c767b6b5b2bb227ace" ON "audit_logs" ("sessionId");
CREATE INDEX IF NOT EXISTS "IDX_c69efb19bf127c97e6740ad530" ON "audit_logs" ("createdAt");
```

---

### 1.5 Dokploy con PostgreSQL

**Condiciones:** `DATABASE_TYPE=postgres`, base remota del proveedor.

**Flujo simulado:**
1. Redeploy destruye contenedor.
2. Nuevo contenedor conecta al mismo Postgres.
3. `api_keys` ya tiene datos → `count() > 0`.
4. API Key anterior sigue funcionando.
5. Sesiones y mensajes también persisten.

**Veredicto:** ✅ **Funciona perfectamente.** Objetivo principal cumplido.

---

### 1.6 Dokploy con SQLite (sin volumen persistente)

**Condiciones:** Sin Postgres, sin volumen en `/app/data`.

**Flujo simulado:**
1. Cada redeploy crea contenedor con filesystem efímero.
2. Se crea `cylukwa.sqlite` con tablas vacías.
3. Se genera nueva API key cada vez.
4. Todo se pierde.

**Veredicto:** ⚠️ **Riesgo pre-existente.** No empeoró ni mejoró. La solución sigue siendo usar PostgreSQL o montar un volumen persistente.

---

## 2. Interacciones con el resto del sistema

### 2.1 `InfraController.exportData()` / `importData()`

- `exportData()` exporta: `sessions`, `webhooks`, `messages`, `messageBatches`.
- **No exporta `api_keys` ni `audit_logs`**. Esto es consistente con el diseño anterior (eran bases separadas).
- Ahora que todo vive en la misma base, podría ser confuso para un admin que espera un backup completo.
- `importData()` hace `DELETE FROM sessions`, `webhooks`, `messages`, `message_batches`.
- **No toca `api_keys` ni `audit_logs`**. Esto es bueno: importar datos operativos no borraría las keys.

**Impacto:** Bajo. Funcionalidad pre-existente que no se rompió, pero es una inconsistencia lógica ahora que todo está unificado.

### 2.2 `ApiKeyGuard` (seguridad global)

- El guard usa `AuthService.validateApiKey()`.
- `AuthService` ahora lee de la conexión `data`.
- No hay cambio funcional: validación, whitelisting de IPs, restricción por sesión, todo sigue igual.

**Impacto:** Ninguno. Transparente.

### 2.3 `AuditService` y `SessionController`

- `SessionController` inyecta `AuditService` y hace `logInfo()` en cada operación (crear, borrar, start, stop, QR).
- `AuditService` ahora guarda en la conexión `data`.
- Si `data` es PostgreSQL, los logs de auditoría persisten entre reinicios.

**Impacto:** Positivo. Antes los audit logs se perdían con el contenedor efímero; ahora persisten en PostgreSQL.

### 2.4 `WebhookProcessor` (cola de webhooks)

- Usa `@InjectRepository(Webhook, 'data')`.
- No interactúa directamente con `api_keys` ni `audit_logs`.
- Si `QUEUE_ENABLED=true`, sigue funcionando igual.

**Impacto:** Ninguno.

### 2.5 Archivo `./data/.api-key`

- `AuthService` sigue escribiendo y leyendo `./data/.api-key`.
- En un contenedor efímero, este archivo se pierde en cada redeploy.
- **Pero** el código tiene fallback: si no existe el archivo, el banner muestra `(check dashboard for keys)`.
- La validación de la key **siempre** lee de la base de datos, no del archivo.
- El archivo solo sirve para mostrar la key en el banner de startup.

**Impacto:** Menor. El banner puede no mostrar la key en contenedores efímeros, pero la funcionalidad no se rompe.

### 2.6 `data-source.ts` (CLI de TypeORM)

- El CLI usa un solo `DataSource` basado en `DATABASE_TYPE`.
- Carga todas las entidades (`**/*.entity`).
- Las migraciones corren contra esa única base.
- **Compatible** con el nuevo esquema unificado.

**Impacto:** Ninguno.

---

## 3. Edge cases y comportamientos no triviales

### 3.1 `simple-array` en PostgreSQL

- `ApiKey.allowedIps` y `allowedSessions` usan `type: 'simple-array'`.
- En PostgreSQL, TypeORM lo almacena como texto separado por comas (no como `text[]` nativo).
- Si un usuario intenta filtrar por `allowedIps` usando SQL nativo de Postgres (ej. `@>`, `ANY`), fallará.
- Pero el código de `AuthService.isIpAllowed()` hace la lógica en JavaScript, no en SQL.

**Veredicto:** Funcional, pero subóptimo para queries complejas futuras.

### 3.2 `simple-json` en PostgreSQL

- `AuditLog.metadata` usa `simple-json`.
- En PostgreSQL se almacena como `text` (string JSON).
- No se aprovecha `jsonb` (sin indexación GIN ni operadores `->`).
- Si en el futuro se quiere hacer queries como `metadata->>'action' = '...'`, habrá que migrar el tipo.

**Veredicto:** Funcional, pero con deuda técnica para queries avanzadas.

### 3.3 UUIDs generados por TypeORM vs Postgres

- En SQLite, TypeORM genera el UUID en el driver (app) antes del INSERT.
- En PostgreSQL, TypeORM emite `INSERT ... VALUES (DEFAULT, ...)` y deja que la base genere el UUID via `gen_random_uuid()`.
- La migración `1779235200000` asegura este DEFAULT.
- Si alguien crea una nueva entidad con `@PrimaryGeneratedColumn('uuid')` y olvida agregar el DEFAULT en la migración, los inserts fallarán en Postgres.

**Veredicto:** Documentar este patrón para desarrolladores futuros.

### 3.4 `migrationsRun` en SQLite

- En SQLite, `synchronize: true` por defecto hace que TypeORM ignore `migrationsRun`.
- Las tablas se crean por auto-sync, no por migraciones.
- Esto significa que si alguien modifica una migración existente (ej. agrega un índice), los usuarios de SQLite **no** se beneficiarán de ese cambio hasta que borren su `.sqlite` o desactiven `synchronize`.

**Veredicto:** Limitación conocida de TypeORM + SQLite. No introducida por este cambio.

---

## 4. Recomendaciones antes de deployar a producción

### Para usuarios finales (release notes)

1. **Si usas SQLite y tienes datos:**
   - Backup de `./data/main.sqlite` y `./data/cylukwa.sqlite`.
   - Ejecutar script de migración manual para copiar `api_keys` y `audit_logs` de `main.sqlite` a `cylukwa.sqlite`.
   - Luego actualizar el código.

2. **Si usas PostgreSQL:**
   - Ejecutar SQL manual para crear `api_keys` y `audit_logs` si no existen (ver sección 1.4).
   - O esperar una nueva migración en la próxima versión que cubra este caso.

3. **Si usas Dokploy o similar:**
   - Configurar `DATABASE_TYPE=postgres` apuntando a una base persistente.
   - No hay cambios necesarios en el código.

### Para desarrolladores

1. **Documentar el patrón UUID:** Toda nueva entidad con `@PrimaryGeneratedColumn('uuid')` que viva en `data` debe tener una migración que agregue `DEFAULT gen_random_uuid()::varchar` en PostgreSQL.
2. **Revisar `InfraController.exportData()`:** Considerar incluir `api_keys` y `audit_logs` en el export para que sea un backup realmente completo.
3. **Monitorear migraciones en upgrades:** Testear siempre contra una base existente (no solo vacía) antes de release.

---

## 5. Conclusión

La implementación de la Estrategia 2 **cumple su objetivo**: unificar todo en una sola base de datos configurable, solucionando el problema de pérdida de API Keys en entornos efímeros con PostgreSQL.

Para **nuevas instalaciones**, es completamente transparente y funcional.

Para **upgrades de usuarios existentes**, existen **dos escenarios rompedores** que requieren atención:
1. Usuarios SQLite con `main.sqlite` existente → pérdida de keys/audits.
2. Usuarios PostgreSQL con base existente → crash por tabla `api_keys` inexistente.

Ambos se mitigan con migración manual o con una nueva migración TypeORM que detecte tablas faltantes.
