# Stale-Primary Concurrency Tests

Focused local coverage verifies missing authority rejection, expired lease
rejection, successful fenced mutation, newer-epoch transition, stale-owner
rejection, and absence of the rejected application row.

The test uses the actual SQLite database and `BEGIN IMMEDIATE` ordering. It does
not claim cross-machine fencing because independent SQLite files cannot share a
transaction lock.
