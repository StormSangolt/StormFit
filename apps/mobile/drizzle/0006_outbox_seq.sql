ALTER TABLE `outbox` ADD `seq` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Rows already queued keep the order they were inserted in.
UPDATE `outbox` SET `seq` = rowid;--> statement-breakpoint
CREATE UNIQUE INDEX `outbox_seq_idx` ON `outbox` (`seq`);
