ALTER TABLE `shared_project` ADD `views` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `shared_project` ADD `hidden_at` integer;--> statement-breakpoint
ALTER TABLE `shared_project` ADD `alerted_at` integer;--> statement-breakpoint
ALTER TABLE `shared_project` ADD `pending_name` text;