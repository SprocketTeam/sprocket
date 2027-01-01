CREATE TABLE `lesson_project` (
	`user_id` text NOT NULL,
	`lesson_id` text NOT NULL,
	`version` text NOT NULL,
	`size` integer NOT NULL,
	`save` text NOT NULL,
	`updated_at` integer NOT NULL,
	`file` text NOT NULL,
	PRIMARY KEY(`user_id`, `lesson_id`)
);
