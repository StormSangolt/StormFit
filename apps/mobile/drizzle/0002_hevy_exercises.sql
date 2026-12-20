ALTER TABLE `exercises` ADD `hevy_template_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `exercises_hevy_template_id_unique` ON `exercises` (`hevy_template_id`);