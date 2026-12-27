# Turnbell design

## One queue, three views

The laptop runs a single Node HTTP process. The staff page writes commands. Guest browsers can join, leave or yield their own turn. A display reads the public numbers. The HTML demo calls the same functions in memory, so queue rules do not drift between the demo and server.

```mermaid
stateDiagram-v2
    [*] --> Waiting: Join or walk in
    Waiting --> Waiting: Yield one place once
    Waiting --> Serving: Call first
    Waiting --> Left: Visitor leaves
    Waiting --> Removed: Staff removes
    Serving --> Done: Finish
    Serving --> Absent: No-show
    Done --> [*]
    Absent --> [*]
    Left --> [*]
    Removed --> [*]
```

A ticket's ID never changes. Its rank determines order while waiting. A swap checks the initiating ticket, its current successor and the once-only flag inside one write transaction. If that successor just left, the stale request fails without moving another visitor.

## HTTP contract

| Request | Result |
| --- | --- |
| GET /api/state | Snapshot for the current device. First request sets the visitor cookie. |
| GET /api/events | Server-sent events. Refetch state on ready or changed. |
| POST /api/action | One JSON command. Returns the updated snapshot. |
| GET /qr.svg | Locally encoded visitor URL with a four-module quiet zone. |

Commands require the matching HTTP Origin, a JSON content type and the X-Turnbell header set to 1. The browser client sends them automatically. All staff commands include the last observed revision. A conflict returns HTTP 409. Refresh before retrying to avoid acting on an unexpected ticket.

| Actor | Command | Additional fields |
| --- | --- | --- |
| Visitor | join | service index and exact current label |
| Visitor | yield | own id and current successor id in next |
| Visitor | leave | own id |
| Staff | walkin | service index and label |
| Staff | call | none |
| Staff | finish, advance, absent | serving id |
| Staff | remove | waiting id |
| Staff | pause | paused boolean |
| Staff | settings | name and three objects in services, each with name and minutes |

For example, a browser joining the default printing service sends

```json
{"type":"join","service":0,"label":"Document printing"}
```

The visitor snapshot includes the number being served, up to four upcoming numbers, queue size, estimate for a new arrival, and the visitor's own ticket if present. Only the staff snapshot includes the full waiting list, daily metrics and revision. Browser session tokens are never part of the JSON.

## Tradeoffs

An in-process cache keeps reads simple for one counter. SQLite serializes changes, and only changed ticket rows are written. At this scale, sorting a bounded waiting list and computing medians in memory keeps the domain logic testable. A larger installation would need authenticated operators, HTTPS, a shared event bus and a separate queue per desk.

Reassigning a service label clears its previous duration samples. Historical completed tickets still count toward that day's totals. This prevents a renamed service from inheriting estimates from an unrelated job.
