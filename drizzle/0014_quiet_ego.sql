CREATE TABLE `content_submissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`kind` enum('testimonial','recipe') NOT NULL,
	`title` varchar(200) NOT NULL,
	`category` varchar(50) NOT NULL,
	`authorName` varchar(100) NOT NULL,
	`authorLabel` varchar(100),
	`content` text NOT NULL,
	`oilsUsed` text,
	`ingredients` text,
	`steps` text,
	`tips` text,
	`imageUrl` text,
	`status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`reviewNote` text,
	`reviewedBy` int,
	`reviewedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `content_submissions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `usage_color_settings` (
	`id` int NOT NULL,
	`bands` text NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `usage_color_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `video_categories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(128) NOT NULL,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `video_categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `video_categories_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
INSERT INTO `video_categories` (`name`)
SELECT DISTINCT `category` FROM `videos` WHERE TRIM(`category`) <> '';
--> statement-breakpoint
INSERT INTO `usage_color_settings` (`id`, `bands`) VALUES
(1, '[{"label":"30分未満","minMinutes":0,"color":"#E6E6E6"},{"label":"30分以上","minMinutes":30,"color":"#CDE5FA"},{"label":"2時間以上","minMinutes":120,"color":"#D4EDDB"},{"label":"5時間以上","minMinutes":300,"color":"#F9DFB1"}]');
