# CylukWa

**CylukWa** is a custom WhatsApp API gateway adapted for **Cyluk**.

This project is based on the open-source **OpenWA** project and is being customized to fit Cyluk's own workflows, branding, dashboard experience, and WhatsApp automation needs.

## What It Does

CylukWa lets us connect a WhatsApp account through a self-hosted API and manage it from a web dashboard.

With it, we can:

- Connect WhatsApp sessions using QR codes.
- Send WhatsApp messages through HTTP API calls.
- Manage sessions from a dashboard.
- Use API keys to protect access.
- Receive events through webhooks.
- Extend or customize the dashboard, branding, colors, and behavior.

## Local URLs

When running locally:

```text
Dashboard: http://localhost:2886
API:       http://localhost:2785/api
Swagger:   http://localhost:2785/api/docs
```

## Development

Install dependencies:

```bash
npm install
```

Start the API and dashboard:

```bash
npm run dev
```

## API Key

In development, the default API key is:

```text
dev-admin-key
```

For real usage, create a new API key from the dashboard and revoke the default development key.

## WhatsApp Sessions

A session represents one connected WhatsApp account.

The usual flow is:

1. Create a session.
2. Start the session.
3. Scan the QR code with WhatsApp.
4. Use the API or dashboard to send and manage messages.

## Example: Send a Message

```bash
curl -X POST http://localhost:2785/api/sessions/SESSION_ID/messages/send-text \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR_API_KEY" \
  -d '{"chatId":"51999999999@c.us","text":"Hello from CylukWa"}'
```

## Project Origin

CylukWa is a customized fork of:

```text
https://github.com/rmyndharis/OpenWA
```

Original project: **OpenWA - Open Source WhatsApp API Gateway**.

Credits and attribution belong to **Yudhi Armyndharis and the OpenWA Contributors** for the original MIT-licensed codebase.

This repository keeps the spirit of the original open-source project while adapting it for Cyluk's internal needs.

## License

This project inherits the original OpenWA MIT license terms. See [LICENSE](./LICENSE).
