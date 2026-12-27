# Krikbuzz Live

Krikbuzz Live is a full-stack, real-time cricket match centre built for the OpenAI Full Stack Developer Round 2 assessment. It combines a live scorecard, ball-by-ball delivery stream, fan predictions, leaderboard, moderated fan chat, and grounded match AI.

## Architecture

The repository is a npm workspace monorepo:

```text
krikbuzz-live/
├── client/                 React + Vite + TypeScript frontend
│   └── src/
│       ├── components/     Dashboard, auth, score, chat, prediction UI
│       ├── hooks/          Live Socket.IO and match state hook
│       └── services/       Client score calculation
├── server/                 Express + Prisma + Socket.IO backend
│   ├── prisma/             Schema and initial migration
│   ├── src/
│   │   ├── middleware/     JWT and admin authorization
│   │   ├── services/       Simulator, score, AI, chat, predictions
│   │   └── socket.ts       Replay-safe WebSocket server
│   └── tests/              Vitest unit, integration and contract tests
├── .env.example
└── package.json
```

The backend owns all persistent state and authorization. The frontend never receives or trusts a role. Every live event is persisted before broadcast. AI commentary is generated asynchronously and never delays a ball.

## Technology

- React 19, Vite, TypeScript, Tailwind CSS 4, React Router
- Axios, Socket.IO Client, Lucide React
- Node.js, Express 5, TypeScript, Socket.IO
- PostgreSQL and Prisma ORM
- JWT authentication and bcrypt password hashing
- Zod request validation
- Google Gemini API with deterministic fallbacks
- Vitest and Supertest

## Prerequisites

- Node.js 20 or newer
- npm 10 or newer
- PostgreSQL 15 or newer
- A Gemini API key is optional

## Installation

```bash
npm install
npm run db:generate
cp .env.example .env
```

Set `DATABASE_URL` and `JWT_SECRET` in `.env`. The server reads `../.env` when started from the workspace package.

## PostgreSQL and migrations

Create a PostgreSQL database and user, then set `DATABASE_URL`:

```text
postgresql://krikbuzz:krikbuzz@localhost:5432/krikbuzz?schema=public
```

Apply the committed initial migration:

```bash
npm run db:deploy
```

For development migrations:

```bash
npm run db:migrate
```

The migration is at `server/prisma/migrations/0001_init/migration.sql`.

## Environment variables

Server:

- `PORT` — HTTP port, default `4000`
- `DATABASE_URL` — PostgreSQL connection string
- `JWT_SECRET` — long random secret used to sign JWTs
- `CLIENT_ORIGIN` — frontend origin, default `http://localhost:5173`
- `GEMINI_API_KEY` — optional Gemini key
- `GEMINI_MODEL` — Gemini model, default `gemini-2.0-flash`

Client:

- `VITE_API_URL` — backend HTTP URL
- `VITE_WS_URL` — backend WebSocket URL

Copy `.env.example` to `.env`. Never put Gemini keys in client environment variables.

## Running

Run both frontend and backend:

```bash
npm run dev
```

Or run separately:

```bash
npm run dev -w server
npm run dev -w client
```

The backend automatically creates/upserts the `demo` match and starts the simulator. A delivery is persisted and broadcast every three seconds.

## API

All routes below are implemented exactly:

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | Signup; always assigns FAN |
| POST | `/api/auth/login` | Login |
| GET | `/api/matches` | Match list and current score |
| GET | `/api/matches/:id/balls?since=<seq>` | Persisted balls after a sequence |
| POST | `/api/matches/:id/predictions` | Submit next-over prediction |
| GET | `/api/matches/:id/predictions` | Current user's predictions |
| GET | `/api/matches/:id/leaderboard` | Ranked prediction totals |
| GET | `/api/matches/:id/chat` | Recent match chat |
| POST | `/api/matches/:id/chat` | Moderated, rate-limited chat |
| POST | `/api/matches/:id/ask` | Grounded match question |
| POST | `/api/matches/:id/simulate` | Admin-only manual demo delivery |

Authentication routes return:

```json
{ "token": "...", "user": { "id": "...", "name": "...", "email": "...", "role": "FAN" } }
```

Protected routes use `Authorization: Bearer <token>`.

Admin creation/promotion is available through `POST /api/admin/users`, restricted to an existing admin. New signup requests cannot set a role.

## WebSocket protocol

The Socket.IO endpoint is `/ws`. The client connects with:

```text
/ws?matchId=demo&since=<lastSequenceNumber>
```

Authentication is provided in `socket.handshake.auth.token`. The server:

1. Verifies the JWT and match.
2. Joins the match room.
3. Marks the socket as replaying and buffers live events.
4. Queries persisted balls where `seq > since`.
5. Emits `replay` in ascending sequence.
6. Flushes buffered live events with deduplication.
7. Emits `ready`, then delivers normal `ball` events.

Events:

- `replay` — `{ balls }`
- `ball` — full persisted ball
- `commentary` — `{ ballId, commentary }`
- `chat` — persisted chat message
- `leaderboard:update` — `{ matchId }`
- `ready` — `{ matchId, lastSequence }`
- `error` — `{ message }`

The server queues broadcasts per match so a single instance preserves sequence order. Socket.IO rooms isolate match traffic.

## Simulator and scoring

The demo simulator:

- Starts automatically.
- Persists at least one delivery every three seconds.
- Generates dots, singles, doubles, boundaries, sixes, extras and wickets.
- Tracks legal deliveries independently from displayed delivery notation.
- Switches innings after 120 legal deliveries.
- Resets to a new cycle after both innings and continues indefinitely.
- Allocates sequence numbers inside a transaction and retries unique conflicts.

Score calculation uses legal deliveries:

- `0.1` means one legal delivery.
- `9.4` means 58 legal deliveries.
- Wides/no-balls do not increment legal deliveries.
- Byes and leg-byes are legal deliveries.

## Predictions

Predictions are one per user/match/innings/over. A prediction locks as soon as the first delivery for that over is persisted. The database unique constraint prevents duplicates.

Scoring:

- Exact bucket: 10 points
- Adjacent bucket: 3 points
- Other bucket: 0 points

The server scores completed overs and leaderboard totals are calculated from persisted predictions.

## Chat and AI

Chat messages are:

- Authenticated
- Sanitized
- Limited to five messages per ten seconds per user
- Moderated before persistence
- Persisted and broadcast only after moderation

When Gemini is unavailable, moderation uses a conservative denylist. The server deliberately fails closed when a Gemini moderation response cannot be parsed.

The Ask the Match endpoint queries PostgreSQL for the current cycle and innings, computes the score deterministically, and sends only factual context to Gemini. Known questions such as run rate and wickets are answered from deterministic values. Missing information is explicitly reported.

AI ball commentary is generated asynchronously. The ball is broadcast immediately and a later `commentary` event updates the stored text.

## Testing

```bash
npm test
```

The suite covers:

- Signup/login and password hashing
- JWT and role authorization
- Health contract
- Duplicate predictions
- Sequence allocation
- Score and legal/illegal delivery handling
- Replay deduplication and ordering
- Prediction locking and scoring
- Chat rate limiting
- Moderation fallback
- Grounded Ask the Match answers

To run the 50-client WebSocket load test against a running backend:

```bash
npm run load:test -w server
```

The test connects 50 simultaneous clients to `demo`, triggers live balls,
checks delivery latency and sequence ordering, disconnects one client,
triggers missed balls, reconnects it with its last sequence, and verifies
replay completeness and deduplication.

Current verified result: 19 tests passing.

## Build

```bash
npm run build
```

This builds both server and client.

## Deployment

The repository includes `render.yaml` for a Render Blueprint deployment:

1. Push the repository to GitHub.
2. In Render, choose **Blueprint** and select the repository.
3. Render creates `krikbuzz-db`, `krikbuzz-backend`, and `krikbuzz-frontend`.
4. Set `GEMINI_API_KEY` in the backend service when Gemini is desired.
5. Deploy the Blueprint and wait for the database migration and backend health check.
6. Open the generated frontend URL.

The backend build command generates Prisma Client, builds TypeScript, and runs
`prisma migrate deploy`. The frontend build receives the backend hostname from
the Blueprint and normalizes it to HTTPS.

1. Provision PostgreSQL and set `DATABASE_URL`.
2. Set `JWT_SECRET`, `CLIENT_ORIGIN`, and optional Gemini variables.
3. Run `npm install`, `npm run db:generate`, and `npm run db:deploy`.
4. Build with `npm run build`.
5. Start the server with `npm run start -w server`.
6. Serve `client/dist` with a static host or CDN.
7. Configure the static host to route unknown paths to `index.html`.
8. Set `VITE_API_URL` and `VITE_WS_URL` at build time.

Use HTTPS/WSS in production and place the backend behind a load balancer with sticky sessions if Socket.IO is scaled.

## Scalability and limitations

This version supports a single backend instance. It uses per-match in-memory broadcast queues and per-user chat rate-limit state. It does not implement Redis Pub/Sub, so it cannot safely fan out events across multiple backend instances without additional infrastructure.

For 100,000 connected fans:

- Add Redis Adapter/Pub/Sub for Socket.IO.
- Move chat rate limiting to Redis with atomic counters.
- Use a connection-aware load balancer and sticky sessions.
- Add database read replicas and pagination.
- Monitor room fan-out and backpressure.
- Scale AI jobs through a queue rather than in-process promises.

The current server uses a single PostgreSQL connection pool and a single simulator. Database and network availability are intentionally surfaced as errors rather than replaced by fake UI data.
