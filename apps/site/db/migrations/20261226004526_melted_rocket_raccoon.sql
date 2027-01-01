CREATE TABLE `managed_account` (
	`user_id` text PRIMARY KEY NOT NULL,
	`organization_id` text,
	`organization_name` text NOT NULL,
	`origin` text NOT NULL,
	`notice_version` text,
	`agreed_at` integer,
	`created_at` integer NOT NULL,
	`ends_at` integer,
	`end_mailed_at` integer,
	`left_at` integer,
	`delete_at` integer,
	`policy` text,
	`courses` integer DEFAULT false NOT NULL,
	`personal_at` integer,
	`mailed` integer DEFAULT 0 NOT NULL,
	`mailed_at` integer,
	`request` text,
	`requested_at` integer,
	`answered_by` text,
	`personal_email` text,
	`age_answer` text,
	`adult_from` text,
	`shares_paused` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`answered_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `managed_account_organization_idx` ON `managed_account` (`organization_id`);--> statement-breakpoint
CREATE INDEX `managed_account_ends_idx` ON `managed_account` (`ends_at`);--> statement-breakpoint
CREATE INDEX `managed_account_delete_idx` ON `managed_account` (`delete_at`);--> statement-breakpoint
CREATE INDEX `managed_account_personal_email_idx` ON `managed_account` (`personal_email`);--> statement-breakpoint
CREATE TABLE `org_domain` (
	`organization_id` text PRIMARY KEY NOT NULL,
	`domain` text NOT NULL,
	`token` text NOT NULL,
	`verified_at` integer,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `org_domain_domain_idx` ON `org_domain` (`domain`);--> statement-breakpoint
CREATE TABLE `org_team` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`created_by` text,
	`by_member` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `org_team_organization_idx` ON `org_team` (`organization_id`);--> statement-breakpoint
CREATE TABLE `org_team_member` (
	`team_id` text NOT NULL,
	`user_id` text NOT NULL,
	`joined_at` integer,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`team_id`, `user_id`),
	FOREIGN KEY (`team_id`) REFERENCES `org_team`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `org_team_member_user_idx` ON `org_team_member` (`user_id`);--> statement-breakpoint
ALTER TABLE `child_request` ADD `user_id` text REFERENCES `user`(`id`) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `organization` ADD `leaving` text DEFAULT 'allowed' NOT NULL;--> statement-breakpoint
ALTER TABLE `organization` ADD `leaving_by` text DEFAULT 'admins' NOT NULL;--> statement-breakpoint
ALTER TABLE `organization` ADD `member_teams` integer DEFAULT false NOT NULL;--> statement-breakpoint
INSERT INTO `managed_account` (`user_id`, `organization_id`, `organization_name`, `origin`, `created_at`)
SELECT `member`.`user_id`, `organization`.`id`, `organization`.`name`,
	CASE WHEN EXISTS (
		SELECT 1 FROM `account` INNER JOIN `sso_provider` ON `sso_provider`.`provider_id` = `account`.`provider_id`
		WHERE `account`.`user_id` = `member`.`user_id` AND `sso_provider`.`organization_id` = `organization`.`id`
	) AND NOT EXISTS (
		SELECT 1 FROM `account` WHERE `account`.`user_id` = `member`.`user_id`
			AND `account`.`provider_id` NOT IN (SELECT `provider_id` FROM `sso_provider`)
	) THEN 'organization' ELSE 'personal' END,
	`member`.`created_at`
FROM `member` INNER JOIN `organization` ON `organization`.`id` = `member`.`organization_id`
WHERE `member`.`role` <> 'owner'
ORDER BY `member`.`created_at`
ON CONFLICT DO NOTHING;
