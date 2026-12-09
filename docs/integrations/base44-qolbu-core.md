# Qolbu Core Base44 integration

Canonical upstream: `https://qolbu-core-build.base44.app/api` (App ID `6b198ef8bf49517d2f6b2a0b`). The former `mungil-game-forge.base44.app` target is superseded.

## Server secrets
Configure in Vercel Project → Settings → Environment Variables (Production, Preview and Development as needed), or an equivalent server secret manager:
- `BASE44_API_BASE_URL=https://qolbu-core-build.base44.app/api`
- `BASE44_APP_ID=6b198ef8bf49517d2f6b2a0b`
- `BASE44_PERSONAL_ACCESS_TOKEN=<Base44 personal access token>`
- `MUNGIL_API_TOKEN=<independent random 32+ byte secret>`

Never use a `VITE_` prefix, commit tokens, put them in Android/client code, or paste them into chat. The Base44 PAT authenticates MungilEngine upstream; MUNGIL_API_TOKEN authenticates trusted callers to MungilEngine. These are different credentials.

## Routes
All routes require `Authorization: Bearer <MUNGIL_API_TOKEN>`.
- GET `/api/base44/projects?limit=50&skip=0`
- GET `/api/base44/projects/:id`
- POST `/api/base44/projects` (title and idea required)
- PUT `/api/base44/projects/:id`
- DELETE `/api/base44/projects/:id`

Only `GameProject` is exposed. User administration, bulk deletion, restore, arbitrary entities and arbitrary upstream URLs are not exposed. Limits: 40 req/min, 8s timeout, 1 MiB upstream response, max 100/page, 96 KiB blueprint. A shared gateway token is not end-user identity; multi-user cloud sync needs user/project ownership authorization before production enablement.
