# Resumen de Implementación: Estrategia 2

> Archivo complementario al plan detallado. Describe el estado anterior, los objetivos y cómo se ejecutó cada fase.

---

## Estado anterior (ANTES)

El sistema usaba **dos conexiones TypeORM independientes**:

| Conexión | Motor | Propósito | Tablas |
|----------|-------|-----------|--------|
| **`main`** | **SQLite** (hardcodeado) | Configuración de arranque + seguridad | `api_keys`, `audit_logs` |
| **`data`** | SQLite **o** PostgreSQL (configurable) | Datos operativos del usuario | `sessions`, `webhooks`, `messages`, `message_batches` |

**Problemas de esta arquitectura:**
- `main` estaba hardcodeado a SQLite (`./data/main.sqlite`) sin opción de configurarlo.
- En entornos efímeros (como Dokploy) donde el contenedor se destruye en cada deploy, `main.sqlite` se perdía.
- Al arrancar sin `main.sqlite`, `AuthService.onModuleInit()` detectaba 0 API keys y generaba una **nueva key por defecto** automáticamente, invalidando las keys creadas previamente.
- `data` ya soportaba PostgreSQL, pero `main` no, por lo que la persistencia de keys nunca podía beneficiarse de una base remota.

---

## Objetivos

1. **Unificar `main` y `data` en una sola conexión TypeORM** (`data`), de forma que toda la aplicación use una única base de datos.
2. **Mantener compatibilidad con SQLite por defecto**: si no hay variables de PostgreSQL, el comportamiento debe ser idéntico al anterior.
3. **Permitir PostgreSQL para todo**: con las mismas variables de entorno (`DATABASE_TYPE=postgres`, `DATABASE_HOST`, etc.), las tablas de autenticación y auditoría deben vivir en el mismo servidor PostgreSQL que los datos operativos.
4. **No romper tests ni funcionalidad existente**.

---

## Implementación por fases

### Fase 0 — Línea base
- Crear rama Git (`feat/unify-database-connection`).
- Ejecutar tests y confirmar que pasan (114 tests).
- Verificar arranque local en SQLite para comparar después.

### Fase 1 — Mover módulos a `data`
- **`auth.module.ts`**: cambiar `TypeOrmModule.forFeature([ApiKey], 'main')` → `'data'`.
- **`audit.module.ts`**: cambiar `TypeOrmModule.forFeature([AuditLog], 'main')` → `'data'`.

### Fase 2 — Actualizar servicios
- **`auth.service.ts`**: cambiar `@InjectRepository(ApiKey, 'main')` → `'data'`.
- **`audit.service.ts`**: cambiar `@InjectRepository(AuditLog, 'main')` → `'data'`.

### Fase 3 — Unificar conexión en `app.module.ts`
- Agregar `modules/auth/**/*.entity` y `modules/audit/**/*.entity` al array `entities` de la conexión `data`.
- Eliminar completamente el bloque `TypeOrmModule.forRootAsync({ name: 'main' ... })`.
- Resultado: existe **una sola** conexión TypeORM (`name: 'data'`).

### Fase 4 — Adaptar `InfraController`
- Eliminar la inyección de `@InjectDataSource('main')` y la variable `mainDataSource`.
- Simplificar `getStatus()` para que solo verifique `dataDataSource.isInitialized`.

### Fase 5 — Limpiar configuración
- Eliminar la sección `database` (la de `main`) de `src/config/configuration.ts`.
- `dataDatabase` se convierte en la única fuente de verdad de configuración de base de datos.

### Fase 6 — Actualizar tests
- Cambiar `getRepositoryToken(ApiKey, 'main')` → `'data'` en `auth.service.spec.ts`.
- Correr tests: 114/114 pasan.

### Fase 7 — Verificar migraciones
- Confirmar que `data-source.ts` carga todas las entidades (`**/*.entity`).
- Verificar que las migraciones `1770108659848` y `1779235200000` están presentes.
- Confirmar que `1779235200000` tiene guarda `!== 'postgres'` para ser no-op en SQLite.

### Fase 8 — Actualizar comentarios de entidades
- Reemplazar comentario obsoleto en `audit-log.entity.ts` que asumía SQLite por uno cross-database.

### Fase 9 — Pruebas reales + bugs encontrados

#### Escenario A: SQLite (default)
- Primer arranque limpio: crea `cylukwa.sqlite`, **no** crea `main.sqlite`.
- API Key generada correctamente. Health check `200`.

#### Escenario B: PostgreSQL
- Configurar `DATABASE_TYPE=postgres` con un contenedor local.
- **Bug 1 encontrado**: `ApiKey.expiresAt` y `lastUsedAt` usaban `type: 'datetime'`, que TypeORM no soporta en PostgreSQL.
  - **Fix**: cambiar a `type: 'timestamp'`.
- **Bug 2 encontrado**: `ApiKey.keyPrefix` tenía `length: 8` en la entidad y en la migración SQL, pero `AuthService` genera `rawKey.substring(0, 12)` (12 caracteres).
  - **Fix**: cambiar `length: 8` → `12` en la entidad y `varchar(8)` → `varchar(12)` en ambos SQL de la migración (SQLite y PostgreSQL).
- Tras fixes: migraciones corren, `api_keys.id` tiene `DEFAULT gen_random_uuid()::character varying`, app arranca, API Key creada.

#### Escenario C: Dokploy simulado (redeploy sin volumen)
- Matar proceso y arrancar de nuevo contra el mismo PostgreSQL.
- **La misma API Key persiste** (no se genera una nueva).
- Confirmación de que el problema original está resuelto.

### Fase 10 — Verificación de interacciones
- Lista de 23 checks automatizados verificando: configuración, conexión TypeORM, módulos, servicios, migraciones, `InfraController`, tests, tipos de entidades, build y tests.
- **Resultado: 23/23 pasados.**

---

## Archivos modificados

| Archivo | Cambio principal |
|---------|------------------|
| `src/modules/auth/auth.module.ts` | Conexión `'main'` → `'data'` |
| `src/modules/audit/audit.module.ts` | Conexión `'main'` → `'data'` |
| `src/modules/auth/auth.service.ts` | `@InjectRepository(..., 'data')` |
| `src/modules/audit/audit.service.ts` | `@InjectRepository(..., 'data')` |
| `src/app.module.ts` | Unificación de entidades + eliminación de conexión `main` |
| `src/modules/infra/infra.controller.ts` | Eliminación de `mainDataSource` |
| `src/config/configuration.ts` | Eliminada sección `database` (main) |
| `src/modules/auth/auth.service.spec.ts` | Token `'main'` → `'data'` |
| `src/modules/audit/entities/audit-log.entity.ts` | Comentario actualizado |
| `src/modules/auth/entities/api-key.entity.ts` | `datetime` → `timestamp`, `length: 8` → `12` |
| `src/database/migrations/1770108659848-AddMessageStatus.ts` | `varchar(8)` → `varchar(12)` para `keyPrefix` |

---

## Resultado final

| Escenario | Antes | Después |
|-----------|-------|---------|
| **SQLite local** | Dos archivos: `main.sqlite` + `cylukwa.sqlite` | Un solo archivo: `cylukwa.sqlite` |
| **PostgreSQL** | Solo `data` en Postgres; `main` seguía en SQLite local | **Todo** en PostgreSQL |
| **Deploy efímero (Dokploy)** | Keys se perdían en cada redeploy | **Keys persisten** en PostgreSQL |
| **Tests** | 114 pasados | 114 pasados (sin regresión) |
| **Configuración** | Dos secciones: `database` + `dataDatabase` | Una sola sección: `dataDatabase` |

---

## Notas técnicas importantes

- **No se renombró la conexión `data`**. Mantener el nombre evitó tener que editar ~8 módulos adicionales (`session`, `webhook`, `message`, `stats`, etc.).
- **`simple-json` y `simple-array` siguen funcionando** en PostgreSQL. TypeORM los emula como `text`; no es la forma más óptima (no aprovecha `jsonb` ni arrays nativos), pero es cross-database y no requirió cambios adicionales.
- **Las migraciones existentes seguían siendo válidas**; solo se actualizó el tamaño de `keyPrefix`.
- **`API_MASTER_KEY` sigue sin usarse** en el código (es una variable declarada en `docker-compose.yml` pero el código la ignora). Esto es un detalle pre-existente, no introducido por este cambio.
