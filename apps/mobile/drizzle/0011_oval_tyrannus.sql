CREATE TABLE `body_measurements` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`measured_at` integer NOT NULL,
	`weight_kg` real,
	`fat_percent` real,
	`neck_cm` real,
	`shoulder_cm` real,
	`chest_cm` real,
	`left_bicep_cm` real,
	`right_bicep_cm` real,
	`left_forearm_cm` real,
	`right_forearm_cm` real,
	`abdomen_cm` real,
	`waist_cm` real,
	`hips_cm` real,
	`left_thigh_cm` real,
	`right_thigh_cm` real,
	`left_calf_cm` real,
	`right_calf_cm` real,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `body_measurements_user_measured_idx` ON `body_measurements` (`user_id`,`measured_at`);