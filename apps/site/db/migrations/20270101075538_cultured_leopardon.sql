CREATE TABLE `profile_pin` (
	`user_id` text NOT NULL,
	`share_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `share_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `profile_pin_share_idx` ON `profile_pin` (`share_id`);