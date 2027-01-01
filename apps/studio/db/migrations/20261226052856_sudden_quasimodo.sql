CREATE TABLE `share_day` (
	`share_id` text NOT NULL,
	`day` integer NOT NULL,
	`views` integer NOT NULL,
	PRIMARY KEY(`share_id`, `day`)
);
--> statement-breakpoint
CREATE INDEX `share_day_day` ON `share_day` (`day`);--> statement-breakpoint
ALTER TABLE `cloud_project` ADD `type` text;--> statement-breakpoint
ALTER TABLE `cloud_trash` ADD `type` text;