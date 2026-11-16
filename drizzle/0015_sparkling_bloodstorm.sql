CREATE TABLE `video_playback_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`videoId` int NOT NULL,
	`playbackId` varchar(36) NOT NULL,
	`startedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `video_playback_events_id` PRIMARY KEY(`id`),
	CONSTRAINT `video_playback_user_session_unique` UNIQUE(`userId`,`playbackId`)
);
--> statement-breakpoint
CREATE INDEX `video_playback_period_video_index` ON `video_playback_events` (`startedAt`,`videoId`);--> statement-breakpoint
CREATE INDEX `video_playback_user_video_index` ON `video_playback_events` (`userId`,`videoId`,`startedAt`);
--> statement-breakpoint
-- 過去の進捗から確実に確認できる初回視聴のみ移行。未再生・管理者のテスト視聴は対象外。
INSERT INTO `video_playback_events` (`userId`, `videoId`, `playbackId`, `startedAt`)
SELECT `v`.`userId`, `v`.`videoId`, CONCAT('legacy-', `v`.`id`), `v`.`viewedAt`
FROM `video_views` AS `v`
INNER JOIN `users` AS `u` ON `u`.`id` = `v`.`userId`
WHERE `v`.`lastPosition` > 0 AND `v`.`duration` > 0 AND `u`.`role` = 'user';
