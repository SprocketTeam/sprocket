CREATE TABLE `project_view` (
	`user_id` text NOT NULL,
	`share_id` text NOT NULL,
	`viewed_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `share_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `project_view_user_idx` ON `project_view` (`user_id`,`viewed_at`);--> statement-breakpoint
CREATE INDEX `project_view_share_idx` ON `project_view` (`share_id`);--> statement-breakpoint
CREATE INDEX `project_view_viewed_idx` ON `project_view` (`viewed_at`);--> statement-breakpoint
ALTER TABLE `organization` ADD `switching` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `badge` text;--> statement-breakpoint
ALTER TABLE `user` ADD `switching` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `keeps_views` integer DEFAULT true NOT NULL;