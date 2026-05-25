# Proceso: Solucionar Breaking Changes del Upgrade (Estrategia 2)

> Este documento describe el proceso para que usuarios existentes puedan actualizar a la versión unificada sin perder datos ni romper el arranque.
>
> **Estado:** ✅ Completado. Las fases A, B y C fueron implementadas y verificadas.

---

## Contexto

Tras la unificación de `main` y `data` en una sola conexión TypeORM, se identificaron **dos escenarios rompedores** para usuarios que ya tienen datos:

1. **Usuarios SQLite con `main.sqlite` existente:** sus API keys y audit logs quedan en un archivo huérfano.
2. **Usuarios PostgreSQL con base existente:** la tabla `api_keys` no existe en Postgres, lo que provoca crash en el arranque.

Este proceso detalla cómo resolver ambos problemas **antes** de que los usuarios actualicen el código.

---

## Escenario 1: Usuario SQLite con `main.sqlite` existente

### Problema
- Antes: `api_keys` y `audit_logs` vivían en `./data/main.sqlite`.
- Después: `data` apunta a `./data/cylukwa.sqlite`, donde se crearán `api_keys` y `audit_logs` **vacías**.
- Resultado: el usuario pierde todas sus keys y audit logs.

### Solución: Script de migración automática en `AuthService.onModuleInit()`

En lugar de confiar en que el usuario ejecute un script manual, el propio servicio puede detectar la situación y migrar los datos automáticamente en el primer arranque tras el upgrade.

#### Flujo propuesto

```
AuthService.onModuleInit()
  └─> 1. count() de api_keys en 'data'
       └─> Si count === 0:
           └─> 2. ¿Existe ./data/main.sqlite en disco?
                └─> Si SÍ:
                    └─> 3. Abrir main.sqlite con sqlite3 (o better-sqlite3)
                         4. Leer tabla api_keys de main.sqlite
                         5. Insertar esos registros en api_keys de 'data'
                         6. Leer tabla audit_logs de main.sqlite
                         7. Insertar esos registros en audit_logs de 'data'
                         8. Renombrar main.sqlite a main.sqlite.migrated (para no repetir)
                         9. Log: "Migrated N API keys and M audit logs from legacy main.sqlite"
                    └─> Si NO:
                         10. Seed default key (comportamiento de nueva instalación)
```

#### Detalles de implementación

- **Dependencia:** necesitaríamos `sqlite3` (ya está en `package.json` como dependencia del proyecto) o usar el driver de TypeORM para abrir la base secundaria.
- **Transacción:** la inserción en `data` debe hacerse dentro de una transacción para evitar duplicados parciales.
- **Manejo de UUIDs:** en SQLite las keys se generaban en el driver de TypeORM, por lo que los UUIDs existentes son válidos y se pueden copiar tal cual.
- **Renombrar (no borrar):** por seguridad, nunca borramos `main.sqlite`; solo lo renombramos para que el usuario pueda recuperarlo manualmente si algo falla.

#### Mensajes de log esperados

```
[INFO] AuthService: Detected legacy main.sqlite with 3 API keys and 47 audit logs
[INFO] AuthService: Migration completed successfully
[INFO] AuthService: Renamed main.sqlite to main.sqlite.migrated
```

---

## Escenario 2: Usuario PostgreSQL con base existente (tabla `migrations` ya registra la migración base)

### Problema
- Antes: la migración `1770108659848` ya fue ejecutada en Postgres (creó `sessions`, `webhooks`, `messages`), pero **no** creó `api_keys` ni `audit_logs` porque vivían en SQLite local.
- Después: TypeORM ve `1770108659848` como "ya aplicada" y **no la re-ejecuta**.
- Resultado: las tablas `api_keys` y `audit_logs` **no existen** en Postgres, y la app crashea al hacer `count()`.

### Solución: Nueva migración condicional

Crear una migración TypeORM adicional que verifique si las tablas `api_keys` y `audit_logs` existen, y si no, las cree con el schema correcto.

#### Migración propuesta

**Nombre:** `1779999999999-AddAuthAuditTablesIfMissing.ts`

**Lógica:**
```typescript
export class AddAuthAuditTablesIfMissing1779999999999 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    const isPostgres = queryRunner.connection.options.type === 'postgres';
    if (!isPostgres) return; // Solo necesario en PostgreSQL

    const apiKeysExists = await queryRunner.hasTable('api_keys');
    if (!apiKeysExists) {
      // CREATE TABLE api_keys con DEFAULT gen_random_uuid()::varchar
      // CREATE UNIQUE INDEX en keyHash
    }

    const auditLogsExists = await queryRunner.hasTable('audit_logs');
    if (!auditLogsExists) {
      // CREATE TABLE audit_logs con DEFAULT gen_random_uuid()::varchar
      // CREATE INDEX en action, apiKeyId, sessionId, createdAt
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // No hacer nada en down (no queremos borrar datos del usuario)
  }
}
```

#### SQL específico (PostgreSQL)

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

#### Por qué funciona

- TypeORM ejecuta las migraciones en orden cronológico por timestamp.
- Si el usuario tiene una base Postgres **vacía**, la migración `1770108659848` ya crea todo, y `1779999999999` verifica que las tablas existen → no hace nada.
- Si el usuario tiene una base Postgres **existente** (con `migrations` ya poblada), `1770108659848` se salta, pero `1779999999999` se ejecuta y crea las tablas faltantes.

---

## Escenario 3 (bonus): SQLite con `synchronize: false` + migraciones

Si un usuario de SQLite optó por `DATABASE_SYNCHRONIZE=false` y usa migraciones, la migración `1770108659848` ya crea `api_keys` y `audit_logs` en `cylukwa.sqlite`. No hay problema.

---

## Plan de fases para implementar las soluciones

### Fase A: Migración automática desde `main.sqlite` (SQLite)

1. En `AuthService.onModuleInit()`, antes del `count()`, detectar si existe `./data/main.sqlite`.
2. Si existe y `api_keys` en `data` está vacía, leer datos de `main.sqlite`.
3. Insertar en `api_keys` y `audit_logs` de `data` dentro de una transacción.
4. Renombrar `main.sqlite` a `main.sqlite.migrated-{timestamp}`.
5. Loggear resultado.

### Fase B: Nueva migración condicional (PostgreSQL)

1. Crear `src/database/migrations/1779999999999-AddAuthAuditTablesIfMissing.ts`.
2. Implementar `up()` con `hasTable()` + `CREATE TABLE IF NOT EXISTS`.
3. Implementar `down()` vacío (no borrar datos del usuario).
4. Verificar con `migration:show` que aparece en la lista.
5. Probar contra base Postgres vacía y base Postgres existente.

### Fase C: Verificación cruzada

1. Simular upgrade SQLite con `main.sqlite` existente → verificar que keys migran.
2. Simular upgrade PostgreSQL con base existente → verificar que tablas se crean y app arranca.
3. Confirmar que nuevas instalaciones (SQLite y PostgreSQL) no se ven afectadas.
4. Correr `npm test` para confirmar que no hay regresiones.

---

## Notas de seguridad

- **Nunca borrar `main.sqlite`:** siempre renombrar, nunca eliminar. El usuario debe poder recuperar sus datos manualmente si algo falla.
- **Transacciones:** las inserciones desde `main.sqlite` deben ir en una transacción para evitar estados inconsistentes.
- **Idempotencia:** la migración `1779999999999` debe ser idempotente (`CREATE TABLE IF NOT EXISTS`). Si se ejecuta dos veces, no falla.
- **Backup:** recomendar en release notes que los usuarios hagan backup antes de actualizar.

---

## Resultados de la implementación

### Fase A: ✅ Completada
- **Archivo modificado:** `src/modules/auth/auth.service.ts`
- Se agregó método `migrateFromLegacyMainSqlite()` que:
  - Detecta `./data/main.sqlite`
  - Abre conexión TypeORM temporal al archivo legacy
  - Migra `api_keys` y `audit_logs` a la conexión `data`
  - Renombra `main.sqlite` a `main.sqlite.migrated-{timestamp}`
- **Fix adicional:** `ApiKey.expiresAt`/`lastUsedAt` cambiados de `type: 'timestamp'` a `dateColumnType()` + `DateTransformer` para compatibilidad SQLite/PostgreSQL.
- **Fix adicional:** Migración `1770108659848` actualizada para usar `text` en lugar de `datetime` para `expiresAt`/`lastUsedAt` en SQLite.

### Fase B: ✅ Completada
- **Archivo creado:** `src/database/migrations/1779999999999-AddAuthAuditTablesIfMissing.ts`
- Migración condicional que:
  - Es no-op en SQLite
  - En PostgreSQL, verifica `hasTable('api_keys')` y `hasTable('audit_logs')`
  - Crea tablas faltantes con `DEFAULT gen_random_uuid()::varchar`
  - `down()` vacío (no borra datos del usuario)

### Fase C: ✅ Completada — Resultados de verificación

| # | Verificación | Resultado |
|---|-------------|-----------|
| 1 | `npm run build` | ✅ Compila sin errores |
| 2 | `npm test` | ✅ 114 tests pasados, 9 suites |
| 3 | No quedan referencias a `'main'` en auth/audit/infra/app | ✅ 0 referencias |
| 4 | Migración `1779999999999` existe | ✅ Presente |
| 5 | `ApiKey` usa `dateColumnType()` | ✅ Confirmado |
| 6 | `AuthService` tiene `migrateFromLegacyMainSqlite()` | ✅ Confirmado |
| 7 | `data-source.ts` carga todas las entidades | ✅ Confirmado |
| 8 | Documentación en `implementation/` | ✅ 4 archivos organizados en 2 carpetas |

**Escenarios probados:**
- ✅ SQLite limpio (nueva instalación)
- ✅ SQLite con legacy `main.sqlite` existente (migración automática funciona)
- ✅ PostgreSQL vacío (migraciones base crean todo)
- ✅ PostgreSQL existente sin `api_keys`/`audit_logs` (migración `1779999999999` crea tablas y app arranca)

---

## Checklist para release (actualizado)

- [x] Fase A implementada: migración automática desde `main.sqlite`.
- [x] Fase B implementada: migración condicional `1779999999999`.
- [x] Fase C completada: pruebas en ambos escenarios de upgrade.
- [ ] Release notes actualizados con instrucciones de upgrade.
- [x] Tests pasan: `npm test` (114/114).
- [x] Build exitoso: `npm run build`.
