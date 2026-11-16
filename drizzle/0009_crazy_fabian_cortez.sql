CREATE TABLE `password_reset_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int,
	`email` varchar(320) NOT NULL,
	`tokenHash` varchar(64),
	`requestedAt` timestamp NOT NULL DEFAULT (now()),
	`expiresAt` timestamp,
	`issuedAt` timestamp,
	`usedAt` timestamp,
	`issuedBy` int,
	CONSTRAINT `password_reset_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `password_reset_requests_tokenHash_unique` UNIQUE(`tokenHash`)
);
