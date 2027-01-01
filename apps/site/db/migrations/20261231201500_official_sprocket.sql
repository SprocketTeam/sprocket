-- Sprocket's own account is @Sprocket, and everyone but children follows it.
UPDATE `user` SET `handle` = 'Sprocket', `username` = 'sprocket' WHERE `id` = 'sprocket-team';--> statement-breakpoint
INSERT INTO `follow` (`follower_id`, `followed_id`, `created_at`)
SELECT `id`, 'sprocket-team', unixepoch() * 1000 FROM `user`
WHERE `id` <> 'sprocket-team' AND `age_group` IS NOT 'child'
  AND EXISTS (SELECT 1 FROM `user` WHERE `id` = 'sprocket-team')
ON CONFLICT DO NOTHING;
