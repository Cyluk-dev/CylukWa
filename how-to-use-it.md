# How to use CylukWa API

Guia concreta para usar la API HTTP de CylukWa.

## 1. Levantar el proyecto local

Instala dependencias:

```bash
npm install
```

Arranca API y dashboard:

```bash
npm run dev
```

URLs locales:

```text
Dashboard: http://localhost:2886
API base:  http://localhost:2785/api
Swagger:   http://localhost:2785/api/docs
```

Clave local por defecto:

```text
dev-admin-key
```

Nota: `dev-admin-key` solo aplica en una base de datos local nueva de desarrollo. Si ya creaste keys antes, usa la key que aparece en el dashboard o en la tabla de API keys.

Para los ejemplos usa estas variables:

```bash
API_URL="http://localhost:2785/api"
API_KEY="dev-admin-key"
```

Todas las llamadas protegidas deben enviar la API key:

```bash
-H "X-API-Key: $API_KEY"
```

Tambien se acepta:

```bash
-H "Authorization: Bearer $API_KEY"
```

`/auth/validate` tambien acepta ambos formatos.

## 2. Validar que la API key funciona

```bash
curl -X POST "$API_URL/auth/validate" \
  -H "X-API-Key: $API_KEY"
```

Respuesta esperada:

```json
{
  "valid": true,
  "role": "admin"
}
```

Si falta la key o la key es invalida/revocada/expirada, la API responde `401 Unauthorized`.

## 3. Crear una sesion de WhatsApp

Una sesion equivale a una cuenta/dispositivo de WhatsApp conectado.

```bash
curl -X POST "$API_URL/sessions" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "name": "main-bot"
  }'
```

Reglas de `name`:

- 3 a 50 caracteres.
- Solo letras, numeros y guiones.
- Debe ser unico.

Respuesta: guarda el `id`, porque se usa como `SESSION_ID`.

```bash
SESSION_ID="pega-aqui-el-id-de-la-sesion"
```

## 4. Iniciar la sesion

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/start" \
  -H "X-API-Key: $API_KEY"
```

Despues de iniciar, la sesion pasa por estados como `initializing`, `qr_ready`, `authenticated` o `ready`.

Consulta el estado:

```bash
curl "$API_URL/sessions/$SESSION_ID" \
  -H "X-API-Key: $API_KEY"
```

## 5. Obtener el QR y vincular WhatsApp

```bash
curl "$API_URL/sessions/$SESSION_ID/qr" \
  -H "X-API-Key: $API_KEY"
```

Respuesta:

```json
{
  "qrCode": "data:image/png;base64,...",
  "status": "qr_ready"
}
```

El campo `qrCode` es una imagen en formato data URL. Abrela/renderizala y escaneala desde WhatsApp:

```text
WhatsApp > Dispositivos vinculados > Vincular dispositivo
```

Cuando la conexion este lista, el estado de la sesion debe ser `ready`.

```bash
curl "$API_URL/sessions/$SESSION_ID" \
  -H "X-API-Key: $API_KEY"
```

## 6. Formato de chatId

Para enviar mensajes necesitas `chatId`.

Contacto individual:

```text
<codigo_pais><numero>@c.us
```

Ejemplo Peru:

```text
51999999999@c.us
```

Grupo:

```text
<id_del_grupo>@g.us
```

Ejemplo:

```text
120363000000000000@g.us
```

Cuando `chatId`, `groupId`, `contactId` o `channelId` van dentro de la ruta URL, conviene codificar caracteres especiales. Ejemplo: `@` puede enviarse como `%40`.

```text
51999999999@c.us   -> 51999999999%40c.us
120363000@g.us     -> 120363000%40g.us
```

Antes de enviar a un numero puedes verificar si existe en WhatsApp:

```bash
curl "$API_URL/sessions/$SESSION_ID/contacts/check/51999999999" \
  -H "X-API-Key: $API_KEY"
```

Respuesta:

```json
{
  "number": "51999999999",
  "exists": true,
  "whatsappId": "51999999999@c.us"
}
```

## 7. Enviar mensaje de texto

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-text" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "text": "Hola desde CylukWa"
  }'
```

Respuesta:

```json
{
  "messageId": "true_51999999999@c.us_...",
  "timestamp": 1779580000
}
```

## 8. Enviar imagen, video, audio, documento o sticker

Todos estos endpoints usan el mismo cuerpo base:

```json
{
  "chatId": "51999999999@c.us",
  "url": "https://example.com/archivo.jpg",
  "caption": "Texto opcional",
  "filename": "archivo.jpg",
  "mimetype": "image/jpeg"
}
```

Campos:

- `chatId`: requerido.
- `url`: URL publica `http/https` del archivo.
- `base64`: alternativa a `url`.
- `mimetype`: recomendado; requerido cuando usas `base64`.
- `filename`: util para documentos.
- `caption`: opcional para imagen/video/documento.

Imagen:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-image" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "url": "https://example.com/image.jpg",
    "caption": "Imagen enviada desde la API"
  }'
```

Video:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-video" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "url": "https://example.com/video.mp4",
    "caption": "Video enviado desde la API"
  }'
```

Audio:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-audio" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "url": "https://example.com/audio.mp3",
    "mimetype": "audio/mpeg"
  }'
```

Documento:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-document" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "url": "https://example.com/report.pdf",
    "filename": "report.pdf",
    "mimetype": "application/pdf"
  }'
```

Sticker:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-sticker" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "url": "https://example.com/sticker.webp",
    "mimetype": "image/webp"
  }'
```

## 9. Enviar ubicacion y contacto

Ubicacion:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-location" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "latitude": -12.0464,
    "longitude": -77.0428,
    "description": "Centro de Lima",
    "address": "Lima, Peru"
  }'
```

Contacto:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-contact" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "contactName": "Soporte Cyluk",
    "contactNumber": "51988888888"
  }'
```

## 10. Responder, reenviar, reaccionar y borrar mensajes

Responder a un mensaje:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/reply" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "quotedMessageId": "MESSAGE_ID_A_RESPONDER",
    "text": "Respuesta desde la API"
  }'
```

Reenviar:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/forward" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "fromChatId": "51999999999@c.us",
    "toChatId": "51988888888@c.us",
    "messageId": "MESSAGE_ID"
  }'
```

Reaccionar:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/react" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "messageId": "MESSAGE_ID",
    "emoji": "👍"
  }'
```

Enviar `emoji` vacio elimina la reaccion:

```json
{
  "chatId": "51999999999@c.us",
  "messageId": "MESSAGE_ID",
  "emoji": ""
}
```

Borrar mensaje:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/delete" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "messageId": "MESSAGE_ID",
    "forEveryone": true
  }'
```

## 11. Historial de mensajes

Todos los mensajes de una sesion:

```bash
curl "$API_URL/sessions/$SESSION_ID/messages?limit=50&offset=0" \
  -H "X-API-Key: $API_KEY"
```

Filtrar por chat:

```bash
curl "$API_URL/sessions/$SESSION_ID/messages?chatId=51999999999@c.us&limit=50" \
  -H "X-API-Key: $API_KEY"
```

Ver reacciones de un mensaje:

```bash
curl "$API_URL/sessions/$SESSION_ID/messages/51999999999%40c.us/MESSAGE_ID/reactions" \
  -H "X-API-Key: $API_KEY"
```

## 12. Envio masivo

Endpoint asincrono. Crea un lote y devuelve un `batchId`.

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-bulk" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "batchId": "campania-001",
    "messages": [
      {
        "chatId": "51999999999@c.us",
        "type": "text",
        "content": {
          "text": "Hola {{name}}, este es un mensaje de prueba"
        },
        "variables": {
          "name": "Ana"
        }
      },
      {
        "chatId": "51988888888@c.us",
        "type": "text",
        "content": {
          "text": "Hola {{name}}, este es un mensaje de prueba"
        },
        "variables": {
          "name": "Luis"
        }
      }
    ],
    "options": {
      "delayBetweenMessages": 3000,
      "randomizeDelay": true,
      "stopOnError": false
    }
  }'
```

Limites/opciones:

- Maximo 100 mensajes por request.
- `delayBetweenMessages`: 1000 a 60000 ms.
- `randomizeDelay`: agrega variacion aleatoria.
- `stopOnError`: detiene el lote si falla un mensaje.

Consultar estado:

```bash
curl "$API_URL/sessions/$SESSION_ID/messages/batch/campania-001" \
  -H "X-API-Key: $API_KEY"
```

Cancelar lote:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/batch/campania-001/cancel" \
  -H "X-API-Key: $API_KEY"
```

## 13. Webhooks

Crear webhook para recibir eventos:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/webhooks" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "url": "https://tu-servidor.com/webhooks/cylukwa",
    "events": ["message.received", "message.sent", "session.status"],
    "secret": "mi-secreto",
    "headers": {
      "X-App": "cyluk"
    },
    "retryCount": 3
  }'
```

Eventos disponibles:

```text
message.received
message.sent
message.ack
message.revoked
session.status
session.qr
session.authenticated
session.disconnected
group.join
group.leave
group.update
```

Si no envias `events`, se usa:

```json
["message.received"]
```

Listar webhooks de una sesion:

```bash
curl "$API_URL/sessions/$SESSION_ID/webhooks" \
  -H "X-API-Key: $API_KEY"
```

Probar un webhook:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/webhooks/$WEBHOOK_ID/test" \
  -H "X-API-Key: $API_KEY"
```

Actualizar webhook:

```bash
curl -X PUT "$API_URL/sessions/$SESSION_ID/webhooks/$WEBHOOK_ID" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "active": false,
    "events": ["message.received"]
  }'
```

Eliminar webhook:

```bash
curl -X DELETE "$API_URL/sessions/$SESSION_ID/webhooks/$WEBHOOK_ID" \
  -H "X-API-Key: $API_KEY"
```

Payload que recibe tu servidor:

```json
{
  "event": "message.received",
  "timestamp": "2026-05-24T00:00:00.000Z",
  "sessionId": "SESSION_ID",
  "idempotencyKey": "idem_...",
  "deliveryId": "del_...",
  "data": {}
}
```

Headers que envia CylukWa:

```text
Content-Type: application/json
User-Agent: CylukWa-Webhook/1.0.0
X-CylukWa-Event: message.received
X-CylukWa-Idempotency-Key: ...
X-CylukWa-Delivery-Id: ...
X-CylukWa-Retry-Count: 0
X-CylukWa-Signature: ...  # solo si configuraste secret
```

## 14. Contactos

Listar contactos:

```bash
curl "$API_URL/sessions/$SESSION_ID/contacts" \
  -H "X-API-Key: $API_KEY"
```

Ver contacto:

```bash
curl "$API_URL/sessions/$SESSION_ID/contacts/51999999999@c.us" \
  -H "X-API-Key: $API_KEY"
```

Foto de perfil:

```bash
curl "$API_URL/sessions/$SESSION_ID/contacts/51999999999@c.us/profile-picture" \
  -H "X-API-Key: $API_KEY"
```

Bloquear:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/contacts/51999999999@c.us/block" \
  -H "X-API-Key: $API_KEY"
```

Desbloquear:

```bash
curl -X DELETE "$API_URL/sessions/$SESSION_ID/contacts/51999999999@c.us/block" \
  -H "X-API-Key: $API_KEY"
```

## 15. Grupos

Listar grupos:

```bash
curl "$API_URL/sessions/$SESSION_ID/groups" \
  -H "X-API-Key: $API_KEY"
```

Detalle de grupo:

```bash
curl "$API_URL/sessions/$SESSION_ID/groups/120363000000000000@g.us" \
  -H "X-API-Key: $API_KEY"
```

Crear grupo:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/groups" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "name": "Grupo de prueba",
    "participants": ["51999999999@c.us", "51988888888@c.us"]
  }'
```

Agregar participantes:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/groups/$GROUP_ID/participants" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "participants": ["51977777777@c.us"]
  }'
```

Quitar participantes:

```bash
curl -X DELETE "$API_URL/sessions/$SESSION_ID/groups/$GROUP_ID/participants" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "participants": ["51977777777@c.us"]
  }'
```

Promover a admin:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/groups/$GROUP_ID/participants/promote" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "participants": ["51999999999@c.us"]
  }'
```

Degradar/quitar admin:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/groups/$GROUP_ID/participants/demote" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "participants": ["51999999999@c.us"]
  }'
```

Cambiar nombre del grupo:

```bash
curl -X PUT "$API_URL/sessions/$SESSION_ID/groups/$GROUP_ID/subject" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "subject": "Nuevo nombre"
  }'
```

Cambiar descripcion:

```bash
curl -X PUT "$API_URL/sessions/$SESSION_ID/groups/$GROUP_ID/description" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "description": "Nueva descripcion"
  }'
```

Obtener link de invitacion:

```bash
curl "$API_URL/sessions/$SESSION_ID/groups/$GROUP_ID/invite-code" \
  -H "X-API-Key: $API_KEY"
```

Revocar link de invitacion y generar uno nuevo:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/groups/$GROUP_ID/invite-code/revoke" \
  -H "X-API-Key: $API_KEY"
```

Salir del grupo:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/groups/$GROUP_ID/leave" \
  -H "X-API-Key: $API_KEY"
```

## 16. Administrar API keys

Requiere una key con rol `admin`.

Crear nueva key:

```bash
curl -X POST "$API_URL/auth/api-keys" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "name": "Production Bot",
    "role": "operator",
    "allowedIps": ["203.0.113.10"],
    "allowedSessions": ["SESSION_ID"],
    "expiresAt": "2027-12-31T23:59:59Z"
  }'
```

Roles:

```text
admin     Puede administrar keys, plugins, settings, infraestructura y todo lo demas.
operator  Puede crear sesiones, enviar mensajes y manejar webhooks/grupos/contactos/canales/labels.
viewer    Solo lectura.
```

La respuesta incluye `apiKey` completa una sola vez. Guardala en ese momento.

Listar keys:

```bash
curl "$API_URL/auth/api-keys" \
  -H "X-API-Key: $API_KEY"
```

Revocar key:

```bash
curl -X POST "$API_URL/auth/api-keys/$KEY_ID/revoke" \
  -H "X-API-Key: $API_KEY"
```

Eliminar key:

```bash
curl -X DELETE "$API_URL/auth/api-keys/$KEY_ID" \
  -H "X-API-Key: $API_KEY"
```

## 17. Estado y estadisticas

Health publico:

```bash
curl "$API_URL/health"
curl "$API_URL/health/live"
curl "$API_URL/health/ready"
```

Estadisticas generales:

```bash
curl "$API_URL/stats/overview" \
  -H "X-API-Key: $API_KEY"
```

Estadisticas de mensajes:

```bash
curl "$API_URL/stats/messages?period=24h" \
  -H "X-API-Key: $API_KEY"
```

Estadisticas de una sesion:

```bash
curl "$API_URL/stats/sessions/$SESSION_ID" \
  -H "X-API-Key: $API_KEY"
```

Resumen de sesiones:

```bash
curl "$API_URL/sessions/stats/overview" \
  -H "X-API-Key: $API_KEY"
```

## 18. Estados de WhatsApp

Ver estados/contact status updates:

```bash
curl "$API_URL/sessions/$SESSION_ID/status" \
  -H "X-API-Key: $API_KEY"
```

Ver estados de un contacto:

```bash
curl "$API_URL/sessions/$SESSION_ID/status/51999999999%40c.us" \
  -H "X-API-Key: $API_KEY"
```

Publicar estado de texto:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/status/send-text" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "text": "Estado publicado desde CylukWa",
    "backgroundColor": "#25D366",
    "font": 0
  }'
```

`font` acepta valores de `0` a `4`.

Publicar estado con imagen:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/status/send-image" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "image": {
      "url": "https://example.com/status.jpg"
    },
    "caption": "Estado con imagen"
  }'
```

Publicar estado con video:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/status/send-video" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "video": {
      "url": "https://example.com/status.mp4"
    },
    "caption": "Estado con video"
  }'
```

Borrar estado propio:

```bash
curl -X DELETE "$API_URL/sessions/$SESSION_ID/status/$STATUS_ID" \
  -H "X-API-Key: $API_KEY"
```

## 19. Catalogo de WhatsApp Business

Estas rutas aplican cuando la cuenta conectada tiene catalogo de WhatsApp Business.

Ver catalogo:

```bash
curl "$API_URL/sessions/$SESSION_ID/catalog" \
  -H "X-API-Key: $API_KEY"
```

Listar productos:

```bash
curl "$API_URL/sessions/$SESSION_ID/catalog/products?page=1&limit=20" \
  -H "X-API-Key: $API_KEY"
```

Ver producto:

```bash
curl "$API_URL/sessions/$SESSION_ID/catalog/products/$PRODUCT_ID" \
  -H "X-API-Key: $API_KEY"
```

Enviar producto:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-product" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "productId": "PRODUCT_ID",
    "body": "Mira este producto"
  }'
```

Enviar link de catalogo:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-catalog" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "body": "Este es nuestro catalogo"
  }'
```

## 20. Labels de WhatsApp Business

Listar labels:

```bash
curl "$API_URL/sessions/$SESSION_ID/labels" \
  -H "X-API-Key: $API_KEY"
```

Ver label:

```bash
curl "$API_URL/sessions/$SESSION_ID/labels/$LABEL_ID" \
  -H "X-API-Key: $API_KEY"
```

Ver labels de un chat:

```bash
curl "$API_URL/sessions/$SESSION_ID/labels/chat/51999999999%40c.us" \
  -H "X-API-Key: $API_KEY"
```

Agregar label a un chat:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/labels/chat/51999999999%40c.us" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "labelId": "LABEL_ID"
  }'
```

Quitar label de un chat:

```bash
curl -X DELETE "$API_URL/sessions/$SESSION_ID/labels/chat/51999999999%40c.us/$LABEL_ID" \
  -H "X-API-Key: $API_KEY"
```

## 21. Canales/newsletters

Listar canales suscritos:

```bash
curl "$API_URL/sessions/$SESSION_ID/channels" \
  -H "X-API-Key: $API_KEY"
```

Ver canal:

```bash
curl "$API_URL/sessions/$SESSION_ID/channels/$CHANNEL_ID" \
  -H "X-API-Key: $API_KEY"
```

Ver mensajes de canal:

```bash
curl "$API_URL/sessions/$SESSION_ID/channels/$CHANNEL_ID/messages?limit=50" \
  -H "X-API-Key: $API_KEY"
```

Suscribirse con codigo de invitacion:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/channels/subscribe" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "inviteCode": "ABC123xyz"
  }'
```

Desuscribirse:

```bash
curl -X DELETE "$API_URL/sessions/$SESSION_ID/channels/$CHANNEL_ID" \
  -H "X-API-Key: $API_KEY"
```

## 22. Plugins

Habilitar, deshabilitar y configurar plugins requiere rol `admin`. Listar, ver detalle y health se pueden usar con cualquier key valida.

Listar plugins:

```bash
curl "$API_URL/plugins" \
  -H "X-API-Key: $API_KEY"
```

Ver plugin:

```bash
curl "$API_URL/plugins/$PLUGIN_ID" \
  -H "X-API-Key: $API_KEY"
```

Habilitar:

```bash
curl -X POST "$API_URL/plugins/$PLUGIN_ID/enable" \
  -H "X-API-Key: $API_KEY"
```

Deshabilitar:

```bash
curl -X POST "$API_URL/plugins/$PLUGIN_ID/disable" \
  -H "X-API-Key: $API_KEY"
```

Actualizar configuracion:

```bash
curl -X PUT "$API_URL/plugins/$PLUGIN_ID/config" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "config": {
      "enabled": true
    }
  }'
```

Health del plugin:

```bash
curl "$API_URL/plugins/$PLUGIN_ID/health" \
  -H "X-API-Key: $API_KEY"
```

## 23. Settings, infraestructura y auditoria

Settings actuales:

```bash
curl "$API_URL/settings" \
  -H "X-API-Key: $API_KEY"
```

Actualizar settings, requiere rol `admin`:

```bash
curl -X PUT "$API_URL/settings" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "general": {
      "autoReconnect": true,
      "debugMode": false
    },
    "notifications": {
      "webhookAlerts": true
    }
  }'
```

Estado de infraestructura:

```bash
curl "$API_URL/infra/status" \
  -H "X-API-Key: $API_KEY"
```

Motores disponibles:

```bash
curl "$API_URL/infra/engines" \
  -H "X-API-Key: $API_KEY"
```

Motor actual:

```bash
curl "$API_URL/infra/engines/current" \
  -H "X-API-Key: $API_KEY"
```

Guardar configuracion de infraestructura, requiere rol `admin` y normalmente requiere reiniciar para aplicar cambios:

```bash
curl -X PUT "$API_URL/infra/config" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "database": {
      "type": "sqlite",
      "builtIn": false
    },
    "redis": {
      "enabled": false,
      "builtIn": false
    },
    "queue": {
      "enabled": false
    },
    "storage": {
      "type": "local",
      "localPath": "./data/media"
    },
    "engine": {
      "headless": true,
      "sessionDataPath": "./data/sessions",
      "browserArgs": "--no-sandbox --disable-gpu"
    }
  }'
```

Solicitar reinicio controlado, requiere rol `admin`:

```bash
curl -X POST "$API_URL/infra/restart" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "profiles": [],
    "profilesToRemove": []
  }'
```

Exportar data, requiere rol `admin`:

```bash
curl "$API_URL/infra/export-data" \
  -H "X-API-Key: $API_KEY"
```

Importar data, requiere rol `admin`. Este endpoint reemplaza datos existentes de sesiones, webhooks, mensajes y batches:

```bash
curl -X POST "$API_URL/infra/import-data" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d @export-data.json
```

Contar archivos de storage:

```bash
curl "$API_URL/infra/storage/files/count" \
  -H "X-API-Key: $API_KEY"
```

Exportar storage, requiere rol `admin`:

```bash
curl "$API_URL/infra/storage/export" \
  -H "X-API-Key: $API_KEY"
```

Importar storage desde un `.tar.gz` local al servidor, requiere rol `admin`:

```bash
curl -X POST "$API_URL/infra/storage/import" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "filePath": "/ruta/en/el/servidor/storage-export.tar.gz"
  }'
```

Auditoria:

```bash
curl "$API_URL/audit?limit=50&offset=0" \
  -H "X-API-Key: $API_KEY"
```

Filtros disponibles:

```text
action
severity
sessionId
apiKeyId
limit
offset
```

## 24. Flujo minimo completo

1. Validar API key:

```bash
curl -X POST "$API_URL/auth/validate" -H "X-API-Key: $API_KEY"
```

2. Crear sesion:

```bash
curl -X POST "$API_URL/sessions" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{"name":"main-bot"}'
```

3. Copiar el `id` de la respuesta a `SESSION_ID`.

4. Iniciar sesion:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/start" \
  -H "X-API-Key: $API_KEY"
```

5. Obtener QR:

```bash
curl "$API_URL/sessions/$SESSION_ID/qr" \
  -H "X-API-Key: $API_KEY"
```

6. Escanear QR desde WhatsApp.

7. Confirmar estado `ready`:

```bash
curl "$API_URL/sessions/$SESSION_ID" \
  -H "X-API-Key: $API_KEY"
```

8. Enviar mensaje:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/messages/send-text" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d '{
    "chatId": "51999999999@c.us",
    "text": "Primer mensaje desde CylukWa"
  }'
```

## 25. Errores comunes

`API key is required`

Falta el header:

```text
X-API-Key: dev-admin-key
```

`Invalid API key` o `401 Unauthorized`

La key no existe en la base actual, esta revocada, expiro o el dashboard esta apuntando a otro backend.

`Session is not started`

Primero ejecuta:

```bash
curl -X POST "$API_URL/sessions/$SESSION_ID/start" \
  -H "X-API-Key: $API_KEY"
```

`Session not ready`

La sesion todavia no esta autenticada con WhatsApp. Escanea el QR y espera estado `ready`.

`QR code not ready`

La sesion aun esta inicializando. Espera unos segundos y vuelve a llamar:

```bash
curl "$API_URL/sessions/$SESSION_ID/qr" \
  -H "X-API-Key: $API_KEY"
```

`Session is already authenticated, no QR code needed`

La sesion ya esta vinculada. Ya puedes enviar mensajes.

## 26. Referencia rapida de endpoints

```text
POST   /api/auth/validate
GET    /api/health
GET    /api/health/live
GET    /api/health/ready

POST   /api/auth/api-keys
GET    /api/auth/api-keys
GET    /api/auth/api-keys/:id
PUT    /api/auth/api-keys/:id
DELETE /api/auth/api-keys/:id
POST   /api/auth/api-keys/:id/revoke

POST   /api/sessions
GET    /api/sessions
GET    /api/sessions/:id
DELETE /api/sessions/:id
POST   /api/sessions/:id/start
POST   /api/sessions/:id/stop
GET    /api/sessions/:id/qr
GET    /api/sessions/:id/groups
GET    /api/sessions/stats/overview

GET    /api/sessions/:sessionId/messages
POST   /api/sessions/:sessionId/messages/send-text
POST   /api/sessions/:sessionId/messages/send-image
POST   /api/sessions/:sessionId/messages/send-video
POST   /api/sessions/:sessionId/messages/send-audio
POST   /api/sessions/:sessionId/messages/send-document
POST   /api/sessions/:sessionId/messages/send-location
POST   /api/sessions/:sessionId/messages/send-contact
POST   /api/sessions/:sessionId/messages/send-sticker
POST   /api/sessions/:sessionId/messages/reply
POST   /api/sessions/:sessionId/messages/forward
POST   /api/sessions/:sessionId/messages/react
GET    /api/sessions/:sessionId/messages/:chatId/:messageId/reactions
POST   /api/sessions/:sessionId/messages/delete
POST   /api/sessions/:sessionId/messages/send-bulk
GET    /api/sessions/:sessionId/messages/batch/:batchId
POST   /api/sessions/:sessionId/messages/batch/:batchId/cancel

POST   /api/sessions/:sessionId/webhooks
GET    /api/sessions/:sessionId/webhooks
GET    /api/sessions/:sessionId/webhooks/:id
PUT    /api/sessions/:sessionId/webhooks/:id
POST   /api/sessions/:sessionId/webhooks/:id/test
DELETE /api/sessions/:sessionId/webhooks/:id
GET    /api/webhooks

GET    /api/sessions/:sessionId/contacts
GET    /api/sessions/:sessionId/contacts/:contactId
GET    /api/sessions/:sessionId/contacts/check/:number
GET    /api/sessions/:sessionId/contacts/:contactId/profile-picture
POST   /api/sessions/:sessionId/contacts/:contactId/block
DELETE /api/sessions/:sessionId/contacts/:contactId/block

GET    /api/sessions/:sessionId/groups
GET    /api/sessions/:sessionId/groups/:groupId
POST   /api/sessions/:sessionId/groups
POST   /api/sessions/:sessionId/groups/:groupId/participants
DELETE /api/sessions/:sessionId/groups/:groupId/participants
POST   /api/sessions/:sessionId/groups/:groupId/participants/promote
POST   /api/sessions/:sessionId/groups/:groupId/participants/demote
PUT    /api/sessions/:sessionId/groups/:groupId/subject
PUT    /api/sessions/:sessionId/groups/:groupId/description
POST   /api/sessions/:sessionId/groups/:groupId/leave
GET    /api/sessions/:sessionId/groups/:groupId/invite-code
POST   /api/sessions/:sessionId/groups/:groupId/invite-code/revoke

GET    /api/stats/overview
GET    /api/stats/messages?period=24h
GET    /api/stats/sessions/:sessionId

GET    /api/sessions/:sessionId/status
GET    /api/sessions/:sessionId/status/:contactId
POST   /api/sessions/:sessionId/status/send-text
POST   /api/sessions/:sessionId/status/send-image
POST   /api/sessions/:sessionId/status/send-video
DELETE /api/sessions/:sessionId/status/:statusId

GET    /api/sessions/:sessionId/catalog
GET    /api/sessions/:sessionId/catalog/products
GET    /api/sessions/:sessionId/catalog/products/:productId
POST   /api/sessions/:sessionId/messages/send-product
POST   /api/sessions/:sessionId/messages/send-catalog

GET    /api/sessions/:sessionId/labels
GET    /api/sessions/:sessionId/labels/:labelId
GET    /api/sessions/:sessionId/labels/chat/:chatId
POST   /api/sessions/:sessionId/labels/chat/:chatId
DELETE /api/sessions/:sessionId/labels/chat/:chatId/:labelId

GET    /api/sessions/:sessionId/channels
GET    /api/sessions/:sessionId/channels/:channelId
GET    /api/sessions/:sessionId/channels/:channelId/messages
POST   /api/sessions/:sessionId/channels/subscribe
DELETE /api/sessions/:sessionId/channels/:channelId

GET    /api/plugins
GET    /api/plugins/:id
POST   /api/plugins/:id/enable
POST   /api/plugins/:id/disable
PUT    /api/plugins/:id/config
GET    /api/plugins/:id/health

GET    /api/settings
PUT    /api/settings
GET    /api/audit
GET    /api/infra/status
GET    /api/infra/engines
GET    /api/infra/engines/current
PUT    /api/infra/config
POST   /api/infra/restart
GET    /api/infra/health
GET    /api/infra/export-data
POST   /api/infra/import-data
GET    /api/infra/storage/files/count
GET    /api/infra/storage/export
POST   /api/infra/storage/import
```
