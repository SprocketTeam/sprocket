ALTER TABLE `user` ADD `username` text;--> statement-breakpoint
-- Accounts from before usernames get one they can change. The same shape as `newUsername`.
UPDATE `user` SET `username` = 'player_' || lower(hex(randomblob(4))) WHERE `username` IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `user_username_unique` ON `user` (`username`);