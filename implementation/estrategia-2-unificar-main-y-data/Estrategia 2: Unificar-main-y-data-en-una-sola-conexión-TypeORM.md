# Estrategia 2: Unificar `main` y `data` en una sola conexión TypeORM

> **Objetivo:** Eliminar la conexión hardcodeada a SQLite (`main`) y migrar las entidades `api_keys` / `audit_logs` a la conexión pluggable `data`, de forma que toda la aplicación use **una única base de datos** configurable vía variables de entorno (`DATABASE_TYPE`, `DATABASE_HOST`, etc.).
>
> **Resultado esperado:**
> - Sin variables de Postgres → usa SQLite local (cero cambio para usuarios actuales).
> - Con variables de Postgres → todo vive en PostgreSQL (persiste entre deploys en Dokploy).

---

## Principios del plan

1. **Un cambio a la vez.** Cada fase toca lo estrictamente necesario.
2. **Verificar al final de cada fase.** Si algo falla, se arregla antes de continuar.
3. **No romper SQLite.** El comportamiento por defecto (`DATABASE_TYPE` ausente o `sqlite`) debe seguir funcionando exactamente igual.
4. **No renombrar la conexión `data`.** Mantenemos el nombre `'data'` para no tocar los ~8 módulos que ya la usan. Solo movemos lo de `'main'` hacia `'data'`.

---

## Fase 0: Preparación y línea base

### Qué hacer
1. Crear una rama Git:
   ```bash
   git checkout -b feat/unify-database-connection
   ```
2. Asegurar que tienes un entorno limpio:
   ```bash
   npm ci
   ```
3. Correr los tests actuales para tener una línea base:
   ```bash
   npm test
   ```
4. Guardar el resultado (deben pasar todos).
5. Si estás en modo desarrollo local, verificar que la app arranca:
   ```bash
   npm run start:dev
   ```
   Debes ver el banner de CylukWa con la API Key.

### Verificación de esta fase
- [ ] `npm test` termina sin errores (baseline).
- [ ] `npm run start:dev` levanta el servidor en `http://localhost:2785`.
- [ ] Existe el archivo `./data/main.sqlite` después del primer arranque.

---

## Fase 1: Mover los módulos `auth` y `audit` a la conexión `data`

### Qué hacer
Los módulos son los que registran las entidades en TypeORM con `forFeature`. Debemos cambiarlos de `'main'` a `'data'`.

**Archivo:** `src/modules/auth/auth.module.ts`
- **Línea a cambiar:**
  ```ts
  imports: [TypeOrmModule.forFeature([ApiKey], 'main')],
  ```
- **Reemplazar por:**
  ```ts
  imports: [TypeOrmModule.forFeature([ApiKey], 'data')],
  ```

**Archivo:** `src/modules/audit/audit.module.ts`
- **Línea a cambiar:**
  ```ts
  imports: [TypeOrmModule.forFeature([AuditLog], 'main')],
  ```
- **Reemplazar por:**
  ```ts
  imports: [TypeOrmModule.forFeature([AuditLog], 'data')],
  ```

### Por qué se hace así
Los módulos declaran qué entidades necesitan. Al cambiar el segundo argumento de `'main'` a `'data'`, TypeORM buscará los repositorios en la conexión `data` en lugar de `main`.

### Verificación de esta fase
- [ ] `npm run build` compila sin errores de TypeScript (Nest detecta que `'data'` existe).
- [ ] **Nota:** todavía no arrancarás la app porque `app.module.ts` todavía crea la conexión `'main'`; eso se arregla en la Fase 3.

---

## Fase 2: Actualizar los servicios que inyectan repositorios de `main`

### Qué hacer
Los servicios obtienen el repositorio con `@InjectRepository(Entity, 'nombreConexion')`. Hay que cambiar `'main'` por `'data'`.

**Archivo:** `src/modules/auth/auth.service.ts`
- **Línea a cambiar (línea ~18):**
  ```ts
  @InjectRepository(ApiKey, 'main')
  ```
- **Reemplazar por:**
  ```ts
  @InjectRepository(ApiKey, 'data')
  ```

**Archivo:** `src/modules/audit/audit.service.ts`
- **Línea a cambiar (línea ~34):**
  ```ts
  @InjectRepository(AuditLog, 'main')
  ```
- **Reemplazar por:**
  ```ts
  @InjectRepository(AuditLog, 'data')
  ```

### Por qué se hace así
`@InjectRepository` le dice a NestJS de qué conexión TypeORM debe extraer el repositorio. Si no cambiamos esto, los servicios buscarían en la conexión `'main'` (que ya no existirá tras Fase 3).

### Verificación de esta fase
- [ ] `npm run build` sigue sin errores.
- [ ] Buscar en todo `src/` que no quede ningún `@InjectRepository(..., 'main')`:
  ```bash
  grep -r "'main')" src/modules/auth src/modules/audit
  ```
  Debe no devolver nada.

---

## Fase 3: Unificar entidades y eliminar la conexión `main` en `app.module.ts`

### Qué hacer
Este es el cambio central. Editaremos `src/app.module.ts`.

**Paso 3.1:** Agregar las entidades de `auth` y `audit` al array `entities` de la conexión `data`.

En la conexión `data` (el segundo `TypeOrmModule.forRootAsync`), localiza:
```ts
entities: [
  __dirname + '/modules/session/**/*.entity{.ts,.js}',
  __dirname + '/modules/webhook/**/*.entity{.ts,.js}',
  __dirname + '/modules/message/**/*.entity{.ts,.js}',
],
```

**Reemplazar por:**
```ts
entities: [
  __dirname + '/modules/session/**/*.entity{.ts,.js}',
  __dirname + '/modules/webhook/**/*.entity{.ts,.js}',
  __dirname + '/modules/message/**/*.entity{.ts,.js}',
  __dirname + '/modules/auth/**/*.entity{.ts,.js}',
  __dirname + '/modules/audit/**/*.entity{.ts,.js}',
],
```

**Paso 3.2:** Eliminar completamente el bloque de la conexión `main`.

Busca y elimina desde:
```ts
    // Main Database (always SQLite - boot config)
    TypeOrmModule.forRootAsync({
      name: 'main',
      ...
    }),
```

Hasta (inclusive) la coma que le sigue.

**Resultado esperado:** `app.module.ts` debe tener **solo un** `TypeOrmModule.forRootAsync` (el de `name: 'data'`).

### Por qué se hace así
- Ahora la conexión `data` es la única existente.
- Al incluir las entidades de `auth` y `audit` en su array `entities`, TypeORM sabe que debe gestionar esas tablas en la misma base de datos.
- Si `DATABASE_TYPE=sqlite`, todo vivirá en `cylukwa.sqlite`.
- Si `DATABASE_TYPE=postgres`, todo vivirá en el servidor PostgreSQL indicado.

### Verificación de esta fase
- [ ] `npm run build` compila sin errores.
- [ ] Modo SQLite (desarrollo local):
  ```bash
  rm -rf data/
  npm run start:dev
  ```
  - [ ] El servidor arranca.
  - [ ] Se crea **solo** `./data/cylukwa.sqlite` (ya no debe crearse `./data/main.sqlite`).
  - [ ] El banner muestra la API Key por defecto.
  - [ ] `GET http://localhost:2785/api/health` responde `200`.
- [ ] **Parar el servidor** antes de continuar.

---

## Fase 4: Refactor de `InfraController` (quitar la dependencia de `mainDataSource`)

### Qué hacer
`src/modules/infra/infra.controller.ts` inyecta explícitamente ambas conexiones. Como `main` ya no existe, debemos adaptarlo.

**Paso 4.1:** Quitar la inyección de `mainDataSource`.

Busca en el constructor:
```ts
    @InjectDataSource('main')
    private readonly mainDataSource: DataSource,
```
Elimina esas dos líneas.

**Paso 4.2:** Adaptar el método `getStatus()`.

Busca:
```ts
    const mainDbConnected = this.mainDataSource.isInitialized;
    const dataDbConnected = this.dataDataSource.isInitialized;
    const dbConnected = mainDbConnected && dataDbConnected;
```

**Reemplazar por:**
```ts
    const dataDbConnected = this.dataDataSource.isInitialized;
    const dbConnected = dataDbConnected;
```

### Por qué se hace así
El health check interno ya no necesita verificar dos conexiones porque solo existe una. Si `data` está inicializada, la base de datos está disponible.

### Verificación de esta fase
- [ ] `npm run build` compila sin errores.
- [ ] Arrancar la app en modo dev y hacer:
  ```bash
  curl http://localhost:2785/api/infra/status
  ```
- [ ] La respuesta debe tener:
  ```json
  {
    "database": {
      "connected": true,
      "type": "sqlite",
      "host": "localhost"
    }
  }
  ```

---

## Fase 5: Limpiar configuración obsoleta de `main`

### Qué hacer
La sección `database` (la de `main`) en `src/config/configuration.ts` ya no se usa por ningún módulo. Debemos eliminarla para evitar confusión futura.

**Archivo:** `src/config/configuration.ts`

Busca y elimina:
```ts
  // Main Database configuration (always SQLite for boot config)
  database: {
    type: 'sqlite' as const,
    database: './data/main.sqlite',
    synchronize: true,
    logging: process.env.DATABASE_LOGGING === 'true',
  },
```

### Por qué se hace así
Evita que alguien en el futuro piense que existe una segunda base de datos. También elimina el hardcodeo de `./data/main.sqlite`.

### Verificación de esta fase
- [ ] `npm run build` compila sin errores.
- [ ] Buscar en todo `src/` que no queden referencias a `database.database` (las de `main`):
  ```bash
  grep -r "database\.database" src/
  ```
  - **Nota:** Puede seguir apareciendo en `src/config/configuration.ts` dentro de `dataDatabase` (que es correcto). No debe aparecer fuera de `dataDatabase`.
- [ ] Buscar referencias a `configService.get('database.`:
  ```bash
  grep -r "configService.get('database\." src/
  ```
  Debe devolver **vacío**.

---

## Fase 6: Actualizar tests unitarios

### Qué hacer
El test de `AuthService` usa el token de repositorio de la conexión `'main'`.

**Archivo:** `src/modules/auth/auth.service.spec.ts`

Busca:
```ts
          provide: getRepositoryToken(ApiKey, 'main'),
```

**Reemplazar por:**
```ts
          provide: getRepositoryToken(ApiKey, 'data'),
```

### Verificación de esta fase
- [ ] Correr tests:
  ```bash
  npm test
  ```
- [ ] Todos los tests deben pasar.
- [ ] Buscar en todo el proyecto que no quede `getRepositoryToken(..., 'main')`:
  ```bash
  grep -r "getRepositoryToken.*'main'" src/
  ```
  Debe devolver vacío.

---

## Fase 7: Verificar migraciones y CLI de TypeORM

### Qué hacer
Como ahora solo existe una conexión (`data`), el `DataSource` del CLI (`src/database/data-source.ts`) sigue siendo válido, pero debemos asegurar que incluya todas las entidades.

**Archivo:** `src/database/data-source.ts`

Verifica que la línea `entities` sea:
```ts
entities: [__dirname + '/../**/*.entity{.ts,.js}'],
```

**Nota:** Ya está así actualmente. No hace falta cambiar nada, pero debemos confirmarlo.

### Verificación de esta fase
- [ ] Verificar que el data-source carga todas las entidades:
  ```bash
  npm run typeorm -- migration:show -d src/database/data-source.ts
  ```
  - Si estás en SQLite local, debe listar las migraciones aplicadas/pendientes.
  - Si estás en Postgres (con envs configurados), debe conectar y mostrar el estado.
- [ ] Confirmar que la migración `1770108659848-AddMessageStatus` y `1779235200000-AddUuidDefaultsForPostgres` aparecen en la lista.

> **Nota de seguridad sobre la migración `1779235200000`:**
> Esta migración **ya está protegida contra SQLite**. En su método `up()` tiene:
> ```ts
> if (queryRunner.connection.options.type !== 'postgres') return;
> ```
> Por lo tanto, en SQLite es un **no-op absoluto** (no ejecuta ningún SQL de Postgres).
>
> **Flujo de UUIDs en el nuevo esquema unificado:**
> | Motor | Mecanismo de UUID | ¿Requiere DEFAULT en DB? |
> |-------|-------------------|--------------------------|
> | SQLite | TypeORM genera el UUID en el driver (app) antes del INSERT | No |
> | PostgreSQL | TypeORM emite `INSERT ... VALUES (DEFAULT, ...)` y espera que la DB genere el UUID | **Sí** |
>
> La migración `1779235200000` agrega `gen_random_uuid()::varchar` como DEFAULT a `api_keys.id` y `audit_logs.id` **solo en Postgres**, exactamente para cubrir ese requisito.

---

## Fase 8: Verificación cruzada de tipos y entidades

### Qué hacer
Revisar que las entidades de `main` (ahora en `data`) no tengan problemas de compatibilidad.

**Archivo:** `src/modules/audit/entities/audit-log.entity.ts`

Busca el comentario:
```ts
  // The "main" database connection is always SQLite (boot config),
  // so we use simple-json regardless of the user's data DB choice.
```

**Reemplazar por:**
```ts
  // Cross-database compatible: TypeORM handles simple-json as text/jsonb
  // depending on the driver (SQLite vs PostgreSQL).
```

**Nota sobre `simple-json` y `simple-array`:**
- `simple-json` funciona en ambos motores (TypeORM lo adapta).
- `simple-array` funciona en ambos motores.
- No es necesario cambiar el decorador `@Column`, pero sí actualizar el comentario para no confundir a futuros desarrolladores.

### Verificación de esta fase
- [ ] `npm run build` sin errores.
- [ ] `npm test` sigue pasando.

---

## Fase 9: Prueba de escenarios reales

### Escenario A: SQLite (comportamiento por defecto)
1. Asegurarte de que no tienes variables de Postgres en tu `.env` (o usa `.env.minimal`):
   ```bash
   cp .env.minimal .env
   ```
2. Eliminar la carpeta `data/` para simular primer arranque:
   ```bash
   rm -rf data/
   ```
3. Arrancar:
   ```bash
   npm run start:dev
   ```
4. Verificar:
   - [ ] Se crea `./data/cylukwa.sqlite`.
   - [ ] **No** se crea `./data/main.sqlite`.
   - [ ] El banner muestra una API Key.
   - [ ] Puedes crear una sesión, enviar un mensaje, y se refleja en la base.
   - [ ] `GET /api/infra/status` reporta `"type": "sqlite"`.

### Escenario B: PostgreSQL (nuevo comportamiento deseado)

> **ADVERTENCIA CRÍTICA:** En PostgreSQL **NUNCA** uses `DATABASE_SYNCHRONIZE=true` (especialmente en producción). Si lo haces:
> 1. TypeORM creará las tablas `api_keys` y `audit_logs` **sin** el `DEFAULT gen_random_uuid()::varchar`.
> 2. `AuthService.onModuleInit()` hará `seedApiKey()` → `repository.save()` → TypeORM emite `INSERT ... VALUES (DEFAULT, ...)`.
> 3. PostgreSQL rechazará el INSERT con: `null value in column "id" violates not-null constraint`.
> 4. La app crashea en el arranque.
>
> Esto es un comportamiento pre-existente del sistema, no introducido por esta unificación, pero ahora afecta también a las tablas de `auth`/`audit` que antes vivían en SQLite. **La solución es dejar `DATABASE_SYNCHRONIZE=false` para que las migraciones corran y apliquen el DEFAULT de UUIDs.**

1. Configurar variables de entorno para Postgres (usa un contenedor local si tienes Docker):
   ```bash
   export DATABASE_TYPE=postgres
   export DATABASE_HOST=localhost
   export DATABASE_PORT=5432
   export DATABASE_NAME=cylukwa_test
   export DATABASE_USERNAME=cylukwa
   export DATABASE_PASSWORD=cylukwa
   export DATABASE_SYNCHRONIZE=false
   ```
2. Asegurar que PostgreSQL esté corriendo (puedes usar `docker compose -f docker-compose.yml --profile postgres up -d`).
3. Eliminar cualquier base anterior para simular primer arranque:
   ```bash
   # Conectarte a psql y hacer DROP DATABASE cylukwa_test; CREATE DATABASE cylukwa_test;
   ```
4. Arrancar la app:
   ```bash
   npm run start:dev
   ```
5. Verificar:
   - [ ] La app arranca sin errores.
   - [ ] TypeORM corre las migraciones automáticamente (`migrationsRun: true` en `data` para Postgres).
   - [ ] Las tablas `api_keys`, `audit_logs`, `sessions`, `webhooks`, `messages`, `message_batches` existen en el mismo schema `public`.
   - [ ] Verificar en PostgreSQL que `api_keys.id` tiene el DEFAULT: `\d api_keys` en `psql` debe mostrar `id | character varying | not null default gen_random_uuid()::character varying`.
   - [ ] El banner muestra una API Key.
   - [ ] Detener y arrancar la app de nuevo.
   - [ ] **La misma API Key persiste** (no se genera una nueva).
   - [ ] `GET /api/infra/status` reporta `"type": "postgres"`.

### Escenario C: Dokploy (simulado)
1. Usar las mismas variables del Escenario B.
2. Matar el proceso y volver a arrancarlo (simula redeploy sin volumen).
3. Verificar:
   - [ ] La app arranca.
   - [ ] La API Key anterior sigue funcionando.
   - [ ] Las sesiones creadas anteriormente siguen existiendo.

---

## Fase 10: Lista final de verificación de interacciones

Esta lista verifica que **cada cambio de cada fase interactúa correctamente** con el resto del sistema.

### Interacciones de configuración
- [ ] `configuration.ts` ya no tiene la sección `database` (la de `main`).
- [ ] `dataDatabase` sigue siendo la única fuente de verdad.
- [ ] Si `DATABASE_TYPE` no está definido → `dataDatabase.type` es `sqlite`.
- [ ] Si `DATABASE_TYPE=postgres` → `dataDatabase.type` es `postgres` y usa host/port/user/pass.

### Interacciones de conexión TypeORM
- [ ] `app.module.ts` tiene **exactamente un** `TypeOrmModule.forRootAsync` con `name: 'data'`.
- [ ] El array `entities` de la conexión `data` incluye `auth`, `audit`, `session`, `webhook`, `message`.
- [ ] **No** existe `name: 'main'` en ningún `forRootAsync` ni `forFeature`.

### Interacciones de módulos
- [ ] `auth.module.ts` registra `ApiKey` en `'data'` (`forFeature([ApiKey], 'data')`).
- [ ] `audit.module.ts` registra `AuditLog` en `'data'` (`forFeature([AuditLog], 'data')`).
- [ ] `session.module.ts` sigue registrando `Session` en `'data'` (sin cambios).
- [ ] `webhook.module.ts` sigue registrando `Webhook` en `'data'` (sin cambios).
- [ ] `message.module.ts` sigue registrando `Message` y `MessageBatch` en `'data'` (sin cambios).

### Interacciones de servicios
- [ ] `auth.service.ts` inyecta `@InjectRepository(ApiKey, 'data')`.
- [ ] `audit.service.ts` inyecta `@InjectRepository(AuditLog, 'data')`.
- [ ] `auth.service.ts` al hacer `count()` en `onModuleInit`, consulta la tabla `api_keys` en la conexión `data`.
- [ ] Si la tabla `api_keys` está vacía (primer arranque en Postgres), genera la default key y la guarda en `data`.
- [ ] Si la tabla `api_keys` tiene datos (segundo arranque), lee la key existente.

### Interacciones de migraciones
- [ ] `data-source.ts` exporta un único `DataSource` basado en `DATABASE_TYPE`.
- [ ] Las migraciones existentes (`1770108659848` y `1779235200000`) crean/actualizan **todas** las tablas (incluyendo `api_keys` y `audit_logs`) porque ahora corren sobre la única base.
- [ ] En Postgres, `migrationsRun: true` en la conexión `data` asegura que las migraciones se ejecutan antes de que `AuthService.onModuleInit()` haga `count()`.
- [ ] La migración `1779235200000` agrega `gen_random_uuid()::varchar` a `api_keys.id` y `audit_logs.id`, por lo que `@PrimaryGeneratedColumn('uuid')` funciona en Postgres.

### Interacciones críticas: UUIDs + synchronize
- [ ] En **SQLite** (`DATABASE_TYPE=sqlite` o ausente), `synchronize: true` por defecto → TypeORM crea tablas automáticamente y genera UUIDs en el driver de la app. Todo funciona.
- [ ] En **PostgreSQL** (`DATABASE_TYPE=postgres`), `synchronize: false` por defecto + `migrationsRun: true` → las migraciones crean tablas y la migración `1779235200000` añade `DEFAULT gen_random_uuid()::varchar`. Los inserts de `AuthService` funcionan.
- [ ] En **PostgreSQL + `DATABASE_SYNCHRONIZE=true`** → TypeORM crea tablas pero **sin** el DEFAULT de UUID. `AuthService.seedApiKey()` falla con `null value in column "id"`. **Este escenario debe evitarse.**

### Interacciones de `InfraController`
- [ ] `InfraController` ya no inyecta `mainDataSource`.
- [ ] `getStatus()` usa solo `dataDataSource.isInitialized`.
- [ ] `getStatus()` reporta el tipo de base de datos leyendo `dataDatabase.type`.
- [ ] `exportData()` e `importData()` usan `dataDataSource` y afectan todas las tablas (incluyendo `api_keys` y `audit_logs`).

### Interacciones de tests
- [ ] `auth.service.spec.ts` usa `getRepositoryToken(ApiKey, 'data')`.
- [ ] `npm test` pasa completamente.
- [ ] `npm run build` genera el `dist/` sin errores.

### Interacciones de Docker / Deploy
- [ ] `docker-compose.yml` sigue funcionando: monta `cylukwa-data:/app/data`.
- [ ] Si `DATABASE_TYPE=sqlite` en Docker, todo sigue en el volumen `cylukwa-data` (archivo `.sqlite`).
- [ ] Si `DATABASE_TYPE=postgres` en Docker, los datos persisten en Postgres (independiente del volumen de la app).
- [ ] En Dokploy con `DATABASE_TYPE=postgres`: cada redeploy crea un contenedor nuevo, pero la conexión `data` apunta al mismo Postgres → **las API Keys y sesiones persisten**.

### Interacciones de tipos de datos
- [ ] `ApiKey.allowedIps` (`simple-array`) funciona en SQLite y PostgreSQL.
- [ ] `ApiKey.allowedSessions` (`simple-array`) funciona en SQLite y PostgreSQL.
- [ ] `AuditLog.metadata` (`simple-json`) funciona en SQLite y PostgreSQL.
- [ ] `ApiKey.expiresAt` (`datetime`) funciona en SQLite y PostgreSQL.
- [ ] `AuditLog.createdAt` (`CreateDateColumn`) funciona en SQLite y PostgreSQL.

### Interacciones de arranque (seguridad / UX)
- [ ] Primer arranque con Postgres vacío → migraciones corren → `AuthService` hace `count() === 0` → genera key default → la muestra en banner.
- [ ] Segundo arranque con Postgres poblado → `AuthService` hace `count() > 0` → lee key del archivo `.api-key` (si existe) o muestra `(check dashboard for keys)`.
- [ ] Si el archivo `.api-key` no existe pero la base sí tiene keys, el banner no muestra la key cruda (correcto, no se filtra información sensible).

---

## Notas finales para el implementador

- **No toques los helpers `jsonColumnType()` ni `dateColumnType()` a menos que quieras optimizar nativamente para Postgres.** Hoy `ApiKey` y `AuditLog` no los usan, y `simple-array`/`simple-json` son cross-database por diseño de TypeORM.
- **No cambies el nombre de la conexión `data`.** Mantener `name: 'data'` evita tener que editar ~8 archivos adicionales (`session`, `webhook`, `message`, `stats`, `queue`, etc.).
- **Si en el futuro quieres separar `api_keys` en una base diferente**, necesitarías revertir parte de este trabajo. Pero para el caso de uso actual (unificar para persistencia en Dokploy), esta estrategia es la más limpia.
