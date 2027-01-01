CREATE TABLE `unused_account` (
	`user_id` text PRIMARY KEY NOT NULL,
	`years` integer NOT NULL,
	`used_at` integer NOT NULL,
	`warned_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
