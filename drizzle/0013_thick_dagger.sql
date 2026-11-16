CREATE TABLE `member_access_audits` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`changedBy` int NOT NULL,
	`previousAccess` text NOT NULL,
	`nextAccess` text NOT NULL,
	`changedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `member_access_audits_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `users` ADD `membershipType` enum('unassigned','WA','WC') DEFAULT 'unassigned' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `wc125Access` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `mamaAccess` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `video_channels` ADD `accessTier` enum('common','wa') DEFAULT 'common' NOT NULL;--> statement-breakpoint
ALTER TABLE `videos` ADD `accessTier` enum('common','wa','wc125','mama') DEFAULT 'common' NOT NULL;