CREATE TABLE `agent_children` (
	`id` text PRIMARY KEY,
	`parent_session_id` text NOT NULL,
	`child_session_id` text NOT NULL,
	`run_id` text NOT NULL,
	`depth` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`result` text,
	`error` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `child_aggregates` (
	`id` text PRIMARY KEY,
	`run_id` text NOT NULL,
	`aggregate` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `workspaces` ADD `agent_id` text;--> statement-breakpoint
ALTER TABLE `workspaces` ADD `session_id` text;--> statement-breakpoint
ALTER TABLE `workspaces` ADD `read_only` integer DEFAULT false NOT NULL;