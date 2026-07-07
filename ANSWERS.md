# Written Answers

## 1. Why `skip()` is slow, and the cursor-based fix

`Activity.find({ tenantId }).sort({ createdAt: -1 }).skip(page * 20).limit(20)`
is slow because MongoDB can't jump straight to offset N — it has to walk
through and discard every document before the offset on every single
request. As `page` grows, `skip()` gets linearly more expensive, so page 500
is far slower than page 1 even though both return the same 20 documents.

**Rewrite with a cursor:**

```js
// First page
Activity.find({ tenantId })
  .sort({ createdAt: -1 })
  .limit(20);

// Next page — pass the createdAt of the last item you saw
Activity.find({ tenantId, createdAt: { $lt: lastSeenCreatedAt } })
  .sort({ createdAt: -1 })
  .limit(20);
```

**Correct index:** compound `{ tenantId: 1, createdAt: -1 }`. It lets Mongo
satisfy the `tenantId` filter, the `createdAt` range filter, and the sort
all from the same index scan — no in-memory sort, no scanning past
documents you've already returned.

**Metrics to monitor:** query `executionTimeMillis` / `totalDocsExamined`
vs `nReturned` (via `explain()`), index hit ratio, p95/p99 latency on the
`GET /activities` route, and MongoDB's `slow query log` threshold alerts.

## 2. Optimistic UI update — rollback logic

On submit: (1) generate a `temp-<timestamp>` id, (2) prepend the item to
the feed state immediately, (3) fire the API call. If it resolves, the temp
entry is swapped for the server-confirmed document (real `_id`, real
`createdAt`). If it rejects, the temp entry is simply filtered out of state
and an error banner is shown — no separate "snapshot buffer" is needed
because the rollback is just "remove the one item we speculatively added,"
which is O(1) and can't corrupt anything else in the list even if other
real-time events arrived in the meantime.

See `ActionCenter.tsx` (`onOptimisticAdd` / `onConfirm` / `onRollback`) and
`Dashboard.tsx` for the implementation.

## 3. Scaling to 50M activities per tenant

- **Indexing:** the compound `{ tenantId, createdAt: -1 }` index remains
  correct at this scale, but watch total index size vs available RAM —
  consider a **TTL index** or a separate cold-storage tier once history
  exceeds what needs to stay in the working set.
- **Sharding:** shard the collection on `tenantId` (or `{ tenantId,
  createdAt }` as a compound shard key) so each tenant's data — and its
  read/write load — lands on a predictable set of shards, and cross-tenant
  queries never happen anyway.
- **Hot tenant isolation:** a single very active tenant can still overload
  one shard even with tenant-based sharding ("jumbo chunk" problem).
  Mitigate with a hashed or bucketed shard key for oversized tenants (e.g.
  `tenantId + hash(actorId) % N`), or move known hot tenants to dedicated
  shards/clusters.
- **Data retention:** enforce a rolling window (e.g. 12–18 months "hot" in
  MongoDB) with older data archived to cheaper storage (S3 + Parquet, or a
  columnar warehouse) and a TTL index to auto-expire what's aged out of the
  hot tier.
- **Real-time delivery — WebSocket vs SSE:** WebSocket (what this project
  uses via Socket.io) is bidirectional, so it fits this app since clients
  also need to send join/leave room events. SSE is simpler and scales more
  cheaply over plain HTTP when the traffic is purely server-to-client
  (no client-to-server messages needed) — it's a reasonable alternative if
  the real-time need were "push-only" notifications rather than a
  room-based collaborative feed.

## 4. Code review — the `useEffect` bug

```js
useEffect(() => {
  fetchActivities().then(setActivities);
}, [activities]);
```

**Bug:** the effect depends on `activities`, but it also *sets*
`activities` inside itself. Every fetch triggers a state update, which
re-triggers the effect, which fetches again — an infinite request loop.

**Production impact:** the component hammers the API continuously, driving
up server load/cost and potentially rate-limiting or crashing the backend,
while the browser tab burns CPU and network non-stop.

**Fix:** depend on something that actually changes intentionally (e.g. the
cursor or a manual `refreshKey`), not the state the effect itself writes to:

```js
useEffect(() => {
  fetchActivities().then(setActivities);
}, []); // or [cursor] / [refreshKey] if refetching should be triggered explicitly
```

**Prevention:** enable the `react-hooks/exhaustive-deps` ESLint rule (it
would have flagged this), and treat "effect writes to a value in its own
dependency array" as a design smell during code review.

## 5. Bonus — event-driven redesign with a queue

Instead of writing to Mongo and broadcasting over the socket synchronously
inside the HTTP handler, decouple them:

```
Client → POST /activities → validate + enqueue message → 202 Accepted
                                     │
                                     ▼
                         Message Queue (e.g. RabbitMQ / BullMQ+Redis / Kafka)
                                     │
                                     ▼
                     Worker: write to MongoDB → emit Socket.io event
```

- **Tools:** RabbitMQ or Redis-backed BullMQ are a good fit for this
  workload's throughput; Kafka if activity volume grows into the
  millions/day and you want replayable event logs for analytics too.
- **Idempotency:** the client generates a UUID for each activity
  (`entityId` already plays this role for uploads) and the worker upserts
  on that id instead of blind-inserting, so a redelivered message (at-least-
  once delivery) never creates a duplicate activity.
- **Failure handling:** failed jobs go to a dead-letter queue after N
  retries with exponential backoff; the worker acknowledges a message only
  after the Mongo write and socket broadcast both succeed, so a crash
  mid-processing results in a safe redelivery rather than a silently lost
  activity.

This also directly solves the "high write throughput" requirement from
Task 1: the HTTP handler's only job becomes validate-and-enqueue, which is
fast and constant-time regardless of how backed-up the Mongo writes get.
