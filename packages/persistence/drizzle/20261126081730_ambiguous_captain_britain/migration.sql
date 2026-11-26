ALTER TABLE `agents` ADD `model_parameters` text;--> statement-breakpoint
ALTER TABLE `agents` ADD `skills` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `agents` ADD `execution_config` text;--> statement-breakpoint
ALTER TABLE `agents` ADD `manager_agent_id` text;--> statement-breakpoint
ALTER TABLE `agents` ADD `parent_agent_id` text;