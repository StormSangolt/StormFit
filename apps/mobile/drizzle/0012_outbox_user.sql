ALTER TABLE `outbox` ADD `user_id` text;--> statement-breakpoint
-- Changes already queued get the user who made them. Routines, workouts and body measurements name it in the payload.
UPDATE `outbox` SET `user_id` = CASE `entity` WHEN 'workouts.routines' THEN json_extract(`payload`, '$.owner_id') ELSE json_extract(`payload`, '$.user_id') END
WHERE `op` = 'upsert' AND `entity` IN ('workouts.routines', 'workouts.workouts', 'workouts.body_measurements') AND json_valid(`payload`);--> statement-breakpoint
-- Their exercises and sets belong to the user of the parent row.
UPDATE `outbox` SET `user_id` = (SELECT r.`owner_id` FROM `routines` r WHERE r.`id` = json_extract(`outbox`.`payload`, '$.routine_id'))
WHERE `op` = 'upsert' AND `entity` = 'workouts.routine_exercises' AND json_valid(`payload`);--> statement-breakpoint
UPDATE `outbox` SET `user_id` = (SELECT w.`user_id` FROM `workouts` w WHERE w.`id` = json_extract(`outbox`.`payload`, '$.workout_id'))
WHERE `op` = 'upsert' AND `entity` = 'workouts.workout_exercises' AND json_valid(`payload`);--> statement-breakpoint
UPDATE `outbox` SET `user_id` = (SELECT w.`user_id` FROM `workout_exercises` we JOIN `workouts` w ON w.`id` = we.`workout_id` WHERE we.`id` = json_extract(`outbox`.`payload`, '$.workout_exercise_id'))
WHERE `op` = 'upsert' AND `entity` = 'workouts.sets' AND json_valid(`payload`);--> statement-breakpoint
-- A delete holds only an id. An upsert of the same row still waiting tells whose it is.
UPDATE `outbox` SET `user_id` = (SELECT o.`user_id` FROM `outbox` o WHERE o.`entity` = `outbox`.`entity` AND o.`entity_id` = `outbox`.`entity_id` AND o.`user_id` IS NOT NULL LIMIT 1)
WHERE `user_id` IS NULL;--> statement-breakpoint
-- Otherwise, when only one user has ever used this phone, it is theirs. With several users it stays null:
-- pull gives it to the user whose server data still has the row.
UPDATE `outbox` SET `user_id` = (SELECT min(u) FROM (SELECT `user_id` AS u FROM `workouts` UNION SELECT `owner_id` FROM `routines` UNION SELECT `user_id` FROM `body_measurements` UNION SELECT `user_id` FROM `exercise_rest` UNION SELECT `user_id` FROM `outbox` WHERE `user_id` IS NOT NULL UNION SELECT substr(`key`, 13) FROM `app_meta` WHERE `key` LIKE 'pull_cursor:%'))
WHERE `user_id` IS NULL AND 1 = (SELECT count(*) FROM (SELECT `user_id` AS u FROM `workouts` UNION SELECT `owner_id` FROM `routines` UNION SELECT `user_id` FROM `body_measurements` UNION SELECT `user_id` FROM `exercise_rest` UNION SELECT `user_id` FROM `outbox` WHERE `user_id` IS NOT NULL UNION SELECT substr(`key`, 13) FROM `app_meta` WHERE `key` LIKE 'pull_cursor:%'));--> statement-breakpoint
-- Pull everything once more: finds the owner of the deletes above, and repairs rows where two phones had already
-- ended up different (the server's version now wins, but an incremental pull would not fetch those rows again).
DELETE FROM `app_meta` WHERE `key` LIKE 'pull_cursor:%';
