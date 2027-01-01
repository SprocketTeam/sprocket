CREATE TABLE `team_reserve` (
	`team_id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`bytes` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `team_reserve_owner` ON `team_reserve` (`owner_id`);--> statement-breakpoint
ALTER TABLE `shared_project` ADD `tagline` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `shared_project` ADD `pending_tagline` text;--> statement-breakpoint
ALTER TABLE `shared_project` ADD `license` text DEFAULT 'reserved' NOT NULL;