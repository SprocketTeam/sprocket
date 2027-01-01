CREATE TABLE `public_project` (
	`number` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`share_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `public_project_share_id_unique` ON `public_project` (`share_id`);--> statement-breakpoint
ALTER TABLE `share_report` ADD `reporter_id` text;--> statement-breakpoint
ALTER TABLE `share_report` ADD `kept` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `shared_project` ADD `audience` text DEFAULT 'link' NOT NULL;--> statement-breakpoint
UPDATE `shared_project` SET `audience` = 'public' WHERE `listed` = 1;--> statement-breakpoint
INSERT INTO `public_project` (`share_id`) SELECT `id` FROM `shared_project` WHERE `listed` = 1 ORDER BY `created_at`, `id`;
