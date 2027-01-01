CREATE TABLE `parent_link` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`email` text NOT NULL,
	`token_hash` text,
	`created_at` integer NOT NULL,
	`expires_at` integer,
	`parent_id` text,
	`agreed_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `parent_link_user_id_unique` ON `parent_link` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `parent_link_token_hash_unique` ON `parent_link` (`token_hash`);--> statement-breakpoint
CREATE INDEX `parent_link_email_idx` ON `parent_link` (`email`);--> statement-breakpoint
CREATE INDEX `parent_link_parent_id_idx` ON `parent_link` (`parent_id`);