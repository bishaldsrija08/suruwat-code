# suruwat-code

Run `npm start` or `npm run dev` from the Backend directory to start the
development server. The server restarts when TypeScript source files change.

To run compiled JavaScript instead, run `npm run build` followed by
`node dist/server.js`. Rebuild after changing source files.

Search published courses by title with `GET /api/courses/search?title=...`.
Title matching is case-insensitive.

Create demo bookings with `POST /api/demo-bookings`. Send `demoSlotId`,
`courseId`, `parentName`, `parentEmail`, `parentPhone`, an optional `message`,
and `students` (an array of 1–8 objects with `studentName` and `studentAge`,
ages 4–18). The response contains a `bookingReferences` array. The slot must
be upcoming, scheduled, match the course, and have enough capacity.
MongoDB transactions require a replica set or sharded cluster.

Update a booking with `PATCH /api/demo-bookings/:bookingId/status` and a JSON
body containing only `bookingStatus`: `pending`, `confirmed`, `rejected`,
`cancelled`, `completed`, `no_show`, or `rescheduled`. Rejected and cancelled bookings release
their seat; restoring one requires available capacity. This route currently has
no authentication middleware, like the other administrative routes.

Reschedule a pending, confirmed, or rescheduled booking with
`PATCH /api/demo-booking/:bookingId/reschedule` and
`{"newDemoSlot": "<slot ID>"}`. The original slot must be upcoming and not
completed, and the new slot must be upcoming, scheduled, have available
capacity, and belong to the same course. Its status becomes `rescheduled`,
including when it was previously confirmed.
This administrative route currently has no authentication middleware.
