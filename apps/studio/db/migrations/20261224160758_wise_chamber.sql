CREATE TABLE `public_room` (
	`code` text PRIMARY KEY NOT NULL,
	`share_id` text NOT NULL,
	`players` integer NOT NULL,
	`capacity` integer NOT NULL,
	`created_at` integer NOT NULL,
	`seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `public_room_share` ON `public_room` (`share_id`,`seen_at`);--> statement-breakpoint
ALTER TABLE `shared_project` ADD `comments` integer DEFAULT true NOT NULL;