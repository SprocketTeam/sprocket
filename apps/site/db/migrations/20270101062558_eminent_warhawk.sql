ALTER TABLE `organization` ADD `staff_team` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `staff_member` ADD `member_id` text REFERENCES member(id) ON DELETE cascade;--> statement-breakpoint
-- The Sprocket Team organization that's already there. Staff approved it, so it isn't someone else's.
UPDATE `organization` SET `staff_team` = 1, `switching` = 1 WHERE `slug` = 'sprocket-team' AND `status` = 'approved';--> statement-breakpoint
INSERT INTO `organization` (`id`, `name`, `slug`, `status`, `switching`, `staff_team`, `created_at`)
SELECT 'sprocket-team', 'Sprocket Team',
  CASE WHEN EXISTS (SELECT 1 FROM `organization` WHERE `slug` = 'sprocket-team') THEN 'sprocket-team-staff' ELSE 'sprocket-team' END,
  'approved', 1, 1, unixepoch() * 1000
WHERE NOT EXISTS (SELECT 1 FROM `organization` WHERE `staff_team` = 1);--> statement-breakpoint
-- Everyone who is staff now is in it, and keeps their role.
INSERT INTO `member` (`id`, `organization_id`, `user_id`, `role`, `created_at`)
SELECT 'staff-' || s.`user_id`, o.`id`, s.`user_id`, CASE WHEN s.`role` = 'elevated' THEN 'owner' ELSE 'instructor' END, unixepoch() * 1000
FROM `staff_member` s JOIN `organization` o ON o.`staff_team` = 1
WHERE NOT EXISTS (SELECT 1 FROM `member` m WHERE m.`organization_id` = o.`id` AND m.`user_id` = s.`user_id`);--> statement-breakpoint
UPDATE `staff_member` SET `member_id` = (
  SELECT m.`id` FROM `member` m JOIN `organization` o ON o.`id` = m.`organization_id`
  WHERE o.`staff_team` = 1 AND m.`user_id` = `staff_member`.`user_id` LIMIT 1
) WHERE `member_id` IS NULL;--> statement-breakpoint
-- A plain member's profile is hidden, which is meant for schools.
UPDATE `member` SET `role` = 'instructor' WHERE `role` = 'member' AND `id` IN (SELECT `member_id` FROM `staff_member`);
