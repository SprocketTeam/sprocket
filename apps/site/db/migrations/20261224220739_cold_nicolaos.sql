-- NOCASE by hand: Drizzle can't say it. Comparisons and the unique index then ignore capitals (ADR 0096).
ALTER TABLE `user` ADD `handle` text COLLATE NOCASE;--> statement-breakpoint
ALTER TABLE `user` ADD `username_sign_in` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `user` SET `handle` = `username` WHERE `handle` IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `user_handle_idx` ON `user` (`handle`);--> statement-breakpoint
CREATE UNIQUE INDEX `child_request_name_idx` ON `child_request` (`username` COLLATE NOCASE);--> statement-breakpoint
-- Sprocket's own account. It has no password: Forgot Password sends a link to its email.
INSERT INTO `user` (`id`, `name`, `email`, `email_verified`, `handle`, `username`, `age_group`, `profile`, `created_at`, `updated_at`)
VALUES ('sprocket-team', 'Sprocket Team', 'postmaster@sprocket.ethen.net', 1, 'SprocketTeam', 'sprocketteam', 'adult', '{"color":"blue","bio":"The team behind Sprocket.","shown":true}', 1798156800000, 1798156800000)
ON CONFLICT DO NOTHING;
