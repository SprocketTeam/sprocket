ALTER TABLE `staff_member` ADD `role` text DEFAULT 'support' NOT NULL;--> statement-breakpoint
-- Someone with every permission was an admin. Anyone else starts over as support.
UPDATE `staff_member` SET `role` = 'admin' WHERE `elevated` = 0 AND json_array_length(`permissions`) = 6;--> statement-breakpoint
UPDATE `staff_member` SET `role` = 'elevated' WHERE `elevated` = 1;
