# Kindora — Together We Make a Difference (Backend)

A production-ready, secure, and scalable REST API for the **Kindora** Social Development Events Platform built with Node.js, Express 5, TypeScript, MongoDB, Better Auth integration, and Zod.

## Features

- **Event Management**: Create, browse, search, filter, paginate, update, and delete social development events.
- **Upcoming & Recent Feeds**: Public endpoints automatically exclude past events and sort by `eventDate` ascending.
- **Atomic Event Joining**: Join events with duplicate-join prevention, future-date enforcement, and MongoDB transactions (with atomic fallback) to keep `participantsCount` consistent.
- **User Profiles**: View and update the authenticated user's profile (`name`, `photoURL`) with strict self-only authorization.
- **Better Auth + JWT Integration**: Secure token exchange endpoint (`POST /api/auth/token`) that verifies Better Auth sessions (or HMAC-signed BFF requests) before issuing backend HS256 JWTs with `issuer`, `audience`, and `exp` verification.
- **Better Auth JWT Plugin**: Better Auth is hosted under `/api/better-auth`, with the JWT plugin and a seven-day JWT session cookie cache.
- **Security Hardening**: Helmet headers, strict CORS allowlist, request body size limits, rate limiting, Zod validation, safe ObjectId & regex handling, and centralized error handling without stack trace leaks in production.

## Technology Stack

- **Runtime**: Node.js (ESM)
- **Framework**: Express.js v5
- **Language**: TypeScript
- **Database**: MongoDB (Native Driver)
- **Authentication**: Better Auth + `jose` (HS256 JWT)
- **Validation**: Zod
- **Security & Logging**: `helmet`, `cors`, `express-rate-limit`, `morgan`, `dotenv`

## Project Structure

```text
src/
  config/
    auth.ts
    db.ts
    env.ts
  middleware/
    auth.middleware.ts
    error.middleware.ts
    rateLimit.middleware.ts
    validate.middleware.ts
  modules/
    auth/
      auth.controller.ts
      auth.routes.ts
      auth.service.ts
      auth.validation.ts
    events/
      event.controller.ts
      event.routes.ts
      event.service.ts
      event.validation.ts
    participants/
      participant.controller.ts
      participant.routes.ts
      participant.service.ts
    users/
      user.controller.ts
      user.routes.ts
      user.service.ts
      user.validation.ts
  types/
    index.ts
  utils/
    ApiError.ts
    ApiResponse.ts
    catchAsync.ts
    objectId.ts
  app.ts
  server.ts
```

## Installation

```bash
npm install
cp .env.example .env
```

Fill in `.env` with your MongoDB URI and secrets, then run:

```bash
# Development (hot reload)
npm run dev

# Type-check & build
npm run build

# Tests (the API integration suite requires an isolated MongoDB test database)
npm test

# Production start
npm start
```

The API integration suite uses `TEST_MONGODB_URI` and `TEST_DB_NAME`; the
database name must be distinct from `DB_NAME` and contain `test`. It skips
without those isolated-test settings rather than writing to the configured
application database. Integration-created records are cleaned up afterward.

### Deploy to Vercel

`api/index.js` is the Vercel serverless entry point: it exports the Kindora
Express app. Vercel exposes `api/index.js` at `/api`; the single catch-all
rewrite in `vercel.json` sends requests there, leaving Express to handle the
original paths (including `/api/*`). The Vercel build command runs
`npm run build`, and the function explicitly includes the generated `dist/`
files imported by `api/index.js`. The TypeScript server at `src/server.ts`
remains the local/standalone `npm start` entry point. The root `index.js` is a
convenience re-export and is **not** the configured Vercel function.

For Vercel, set **Framework Preset** to **Other**, **Root Directory** to the
repository root, **Build Command** to `npm run build` (or use the checked-in
override), and leave **Output Directory** empty. This is an API-only deployment;
do not set `public` or `dist` as its static output directory.

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | HTTP port (default `5000`) |
| `NODE_ENV` | No | `development`, `production`, or `test` (set to `production` when deployed) |
| `MONGODB_URI` | Yes | MongoDB Atlas or local connection string |
| `DB_NAME` | No | Database name (default `kindora_db`) |
| `BETTER_AUTH_URL` | Yes | Backend origin serving Better Auth (for example, `http://localhost:5000`) |
| `BETTER_AUTH_SECRET` | Yes | Shared secret (min 16 chars) for BFF token exchange |
| `JWT_SECRET` | Yes | Secret key (min 16 chars) used to sign/verify backend JWTs |
| `JWT_ISSUER` | No | Expected `iss` claim (default `kindora-api`) |
| `JWT_AUDIENCE` | No | Expected `aud` claim (default `kindora-client`) |
| `JWT_EXPIRES_IN` | No | Token lifetime (default `7d`) |
| `CLIENT_URL` | Yes | Comma-separated frontend origins allowed by CORS and Better Auth |

`BETTER_AUTH_URL` must be the backend's `http(s)` origin without a path, and
each `CLIENT_URL` entry must be an exact `http(s)` origin (no wildcard or path).

## Authentication Flow (Better Auth -> Backend JWT)

Set `BETTER_AUTH_URL` in `.env` to this backend's public origin (not the frontend origin); set the frontend origin in `CLIENT_URL`.

1. The frontend authenticates with Better Auth at `${BETTER_AUTH_URL}/api/better-auth`. Its client should enable the JWT client plugin:
   ```js
   import { createAuthClient } from "better-auth/client";
   import { jwtClient } from "better-auth/client/plugins";

   export const authClient = createAuthClient({
     baseURL: `${process.env.NEXT_PUBLIC_API_URL}/api/better-auth`,
     plugins: [jwtClient()],
   });
   ```
   Better Auth caches the session cookie as a JWT for seven days. The JWT plugin also exposes its token and JWKS endpoints under `/api/better-auth`.
2. The frontend (or Next.js BFF) calls `POST /api/auth/token`:
   - **Browser/Session flow**: forwards the Better Auth session cookie or `Authorization: Bearer <session_token>` so the backend verifies it against `${BETTER_AUTH_URL}/api/better-auth/get-session`.
   - **BFF HMAC flow**: sends `{ authUserId, email, name, photoURL, timestamp }` with `x-auth-signature: HMAC_SHA256(BETTER_AUTH_SECRET, "${authUserId}:${email}:${timestamp}")`.
3. The backend upserts the user in MongoDB (`users` collection) and returns its own signed HS256 API JWT.
4. All protected API endpoints require `Authorization: Bearer <jwt>` from this exchange. The backend verifies signature, expiration, `iss`, and `aud`, and derives `req.user` exclusively from the verified token claims.

The JWT plugin's token endpoint is separate from the backend API JWT exchange; protected REST endpoints continue to require the token returned by `POST /api/auth/token`.

## API Endpoints

### Health
- `GET /api/health` — Server and MongoDB connectivity status.

### Auth
- `/api/better-auth/*` — Better Auth endpoints, including the JWT plugin.
- `POST /api/auth/token` — Exchange a verified Better Auth session for a backend JWT.

### Events
- `GET /api/events` — List upcoming events (`?page=1&limit=10&search=&eventType=`).
- `GET /api/events/recent` — Return up to 6 nearest upcoming events.
- `GET /api/events/:id` — Get full event details with organizer info.
- `POST /api/events` *(Auth)* — Create a new upcoming event.
- `GET /api/events/my-events` *(Auth)* — List events created by the authenticated user.
- `PUT /api/events/:id` *(Auth, Owner)* — Update an event.
- `DELETE /api/events/:id` *(Auth, Owner)* — Delete an event and clean up its participant records.

### Participants
- `POST /api/events/:id/join` *(Auth)* — Join an upcoming event (prevents duplicates, updates `participantsCount` atomically).
- `DELETE /api/events/:id/leave` *(Auth)* — Leave an upcoming event (removes the registration, decrements `participantsCount` without going below zero, `404` if not joined).
- `GET /api/events/:id/participants` — List participants of an event.
- `GET /api/participants/my-events` *(Auth)* — List events joined by the authenticated user, sorted by `eventDate` ascending.

### Users
- `GET /api/users/me` *(Auth)* — Get authenticated user's profile, including `stats` (`joinedEventsCount`, `createdEventsCount`).
- `PATCH /api/users/me` *(Auth)* — Update authenticated user's `name` and/or `photoURL`.

### Stats
- `GET /api/stats` — Public platform-wide counters (`totalEvents`, `upcomingEvents`, `completedActivities`, `activeVolunteers`, `communitiesReached`).

## Response Format

Success:
```json
{
  "success": true,
  "message": "Event created successfully",
  "data": {}
}
```

Error:
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [
    { "field": "eventDate", "message": "eventDate must be in the future" }
  ]
}
```

## Vercel and MongoDB Atlas deployment

Deploy the backend repository with Vercel's **Framework Preset** set to
**Other**, **Root Directory** set to the repository root (the directory
containing `vercel.json`), the build command `npm run build`, and **Output
Directory** left empty. The checked-in `vercel.json` routes requests to the
Express function in `api/index.js`.

Configure these backend environment variables in Vercel for every environment
that should serve the API:

- `MONGODB_URI`: the existing Atlas connection string; keep it private.
- `DB_NAME`: the existing database name (do not change it during deployment).
- `BETTER_AUTH_URL`: the backend's public origin, without a path.
- `BETTER_AUTH_SECRET` and `JWT_SECRET`: strong secrets, with `BETTER_AUTH_SECRET`
  matching the frontend's value.
- `CLIENT_URL`: the exact frontend origin(s), comma-separated.
- Do not set `NODE_ENV=development` in Vercel. If omitted, Vercel deployments
  use production-safe error handling.

If `/api/health` reports a disconnected database, inspect the Vercel function
logs for the MongoDB driver error and confirm the URI credentials, cluster
availability, database user's permissions, and Atlas Network Access rules allow
connections from the deployed function. Do not expose the URI in logs or client
environment variables. `GET /api/health` should return 200 before testing
protected event creation; a connectivity outage returns 503, while a database
initialization/configuration failure returns 500.
