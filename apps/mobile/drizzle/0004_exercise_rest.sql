CREATE TABLE `exercise_rest` (
	`user_id` text NOT NULL,
	`exercise_id` text NOT NULL,
	`rest_sec` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `exercise_id`),
	FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE no action
);
