ALTER TABLE `setup_steps` ADD `stepKey` varchar(64);--> statement-breakpoint
ALTER TABLE `setup_steps` ADD `actions` text;--> statement-breakpoint
ALTER TABLE `setup_steps` ADD `accessCode` varchar(64);--> statement-breakpoint
ALTER TABLE `setup_steps` ADD `actionStyle` enum('buttons','icons') DEFAULT 'buttons' NOT NULL;--> statement-breakpoint
ALTER TABLE `setup_steps` ADD CONSTRAINT `setup_steps_stepKey_unique` UNIQUE(`stepKey`);