CREATE TABLE `sharing_ban` (
	`user_id` text PRIMARY KEY NOT NULL,
	`until` integer,
	`created_at` integer NOT NULL
);
