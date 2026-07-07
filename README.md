# Multi-Tenant Real-Time Audit Feed & Collaboration Dashboard

A full-stack MERN (Mongo, Express, React, Node) app demonstrating:
tenant/team isolation, cursor-based pagination, RBAC, Multer uploads, and
real-time sync over Socket.io.

```
project/
├── backend/     Express + TypeScript + MongoDB + Socket.io + Multer
└── frontend/    React + TypeScript + Tailwind + Axios + socket.io-client
```

## 1. Prerequisites
- Node.js 18+
- A running MongoDB instance (local `mongod`, or a connection string like Atlas)

## 2. Backend setup

```bash
cd backend
npm install
cp .env.example .env      # edit MONGO_URI if not using local Mongo
npm run dev                # starts on http://localhost:4000
```

Health check: `GET http://localhost:4000/health`

## 3. Frontend setup

```bash
cd frontend
npm install
npm run dev                # starts on http://localhost:5173
```

Open http://localhost:5173, pick a profile (Lokesh / Rahul / Amit) and log in.

## 4. How the isolation works

- Every API request is stamped with `x-tenant-id`, `x-actor-id`,
  `x-actor-name`, `x-actor-role` headers by the frontend (set from the
  profile chosen at login). `middleware/tenant.ts` rejects any request
  missing these.
- Every Mongo query/write filters or stamps by `tenantId`, backed by the
  compound index `{ tenantId: 1, createdAt: -1 }`.
- Socket.io clients join a room named `tenant:<tenantId>`; the server only
  ever broadcasts into that room, so Beta Workspace never sees Alpha
  Workspace's real-time events, and vice versa.
- Deletes are additionally guarded by `actorRole === "Admin"` in the same
  route, returning `403` for Members.

## 5. Try the isolation yourself

Open two browser windows: log in as **Lokesh** (Alpha, Admin) in one and
**Amit** (Beta, Admin) in the other. Post from Lokesh's tab — it appears
instantly in Lokesh's feed, never in Amit's, because they're in different
socket rooms and different tenant-scoped queries.

Log in as **Rahul** (Alpha, Member) and try deleting a post — the UI blocks
it client-side, and even a raw `DELETE` request would be rejected server-side
with `403 Unauthorized: Only Workspace Admins can purge audit records.`

See `ANSWERS.md` for the written explanations (performance debugging,
optimistic-update rollback, scaling to 50M activities/tenant, the
`useEffect` bug fix, and the bonus event-driven redesign).
