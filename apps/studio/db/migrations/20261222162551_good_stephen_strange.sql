CREATE TABLE `github_connection` (
	`user_id` text PRIMARY KEY NOT NULL,
	`login` text NOT NULL,
	`access_token` text NOT NULL,
	`refresh_token` text,
	`access_expires_at` integer,
	`updated_at` integer NOT NULL
);
