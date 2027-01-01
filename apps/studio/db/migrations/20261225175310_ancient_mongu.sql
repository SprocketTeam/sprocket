ALTER TABLE `cloud_project` ADD `made_at` integer;--> statement-breakpoint
ALTER TABLE `cloud_project` ADD `uploaded_at` integer;--> statement-breakpoint
ALTER TABLE `cloud_project` ADD `uploads` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `lesson_progress` ADD `started_at` integer;--> statement-breakpoint
ALTER TABLE `lesson_progress` ADD `checks` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `public_project` ADD `published_at` integer;--> statement-breakpoint
ALTER TABLE `shared_project` ADD `made_at` integer;--> statement-breakpoint
ALTER TABLE `shared_project` ADD `template` text;--> statement-breakpoint
ALTER TABLE `shared_project` ADD `remix_of` text;--> statement-breakpoint
ALTER TABLE `shared_project` ADD `copied` integer DEFAULT 0 NOT NULL;