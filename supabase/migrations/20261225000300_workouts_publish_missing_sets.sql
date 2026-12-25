-- workout-service: workouts already in the feed get their sets, without anyone editing them (#270).
--
-- In a migration of its own, so it starts after the last v1 to the feed was sent: an event has the
-- time its transaction started, and the feed keeps the newest one.
select workouts.publish_missing_sets();
