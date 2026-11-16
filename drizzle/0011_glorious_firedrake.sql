CREATE TABLE `campaigns` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`imageKey` text,
	`imageUrl` text,
	`ctaUrl` text,
	`ctaLabel` varchar(128),
	`audienceType` enum('all','team') NOT NULL DEFAULT 'all',
	`teamId` int,
	`isPublished` boolean NOT NULL DEFAULT true,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `campaigns_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exclusive_content_access` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`exclusiveContentId` int NOT NULL,
	`accessStatus` enum('approved','revoked') NOT NULL DEFAULT 'approved',
	`grantedBy` int,
	`grantedAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `exclusive_content_access_id` PRIMARY KEY(`id`),
	CONSTRAINT `exclusive_content_access_user_content_unique` UNIQUE(`userId`,`exclusiveContentId`)
);
--> statement-breakpoint
CREATE TABLE `exclusive_contents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`videoUrl` text NOT NULL,
	`thumbnailUrl` text,
	`accessMode` enum('passcode','admin_approval') NOT NULL,
	`passcodeHash` varchar(512),
	`isPublished` boolean NOT NULL DEFAULT true,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `exclusive_contents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `onboarding_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`completionMessage` text,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `onboarding_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `setup_step_completions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`setupStepId` int NOT NULL,
	`completedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `setup_step_completions_id` PRIMARY KEY(`id`),
	CONSTRAINT `setup_step_completions_user_step_unique` UNIQUE(`userId`,`setupStepId`)
);
--> statement-breakpoint
CREATE TABLE `teams` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(128) NOT NULL,
	`description` text,
	`isActive` boolean NOT NULL DEFAULT true,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `teams_id` PRIMARY KEY(`id`),
	CONSTRAINT `teams_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `video_channels` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(128) NOT NULL,
	`description` text,
	`isActive` boolean NOT NULL DEFAULT true,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `video_channels_id` PRIMARY KEY(`id`),
	CONSTRAINT `video_channels_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
ALTER TABLE `events` ADD `audienceType` enum('all','team') DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE `events` ADD `teamId` int;--> statement-breakpoint
ALTER TABLE `users` ADD `contentAccess` enum('full','limited') DEFAULT 'full' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `allowedVideoChannelId` int;--> statement-breakpoint
ALTER TABLE `users` ADD `teamId` int;--> statement-breakpoint
ALTER TABLE `videos` ADD `videoChannelId` int;--> statement-breakpoint
INSERT INTO `video_channels` (`name`, `description`, `isActive`, `sortOrder`)
SELECT '既存動画ライブラリ', '既存の学習動画・YouTube同期動画用の標準ソース', true, 0
WHERE NOT EXISTS (SELECT 1 FROM `video_channels` WHERE `name` = '既存動画ライブラリ');--> statement-breakpoint
UPDATE `videos`
SET `videoChannelId` = (SELECT `id` FROM `video_channels` WHERE `name` = '既存動画ライブラリ' LIMIT 1)
WHERE `videoChannelId` IS NULL;--> statement-breakpoint
INSERT INTO `onboarding_settings` (`completionMessage`)
SELECT 'すべてのステップを完了しました！これからも、あなたのペースでNatuLaboをお楽しみください。'
WHERE NOT EXISTS (SELECT 1 FROM `onboarding_settings`);
