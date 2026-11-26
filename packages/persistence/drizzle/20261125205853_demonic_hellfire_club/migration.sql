ALTER TABLE `provider_connections` ADD `base_url` text;--> statement-breakpoint
ALTER TABLE `provider_connections` ADD `credential_ref` text;--> statement-breakpoint
ALTER TABLE `provider_connections` ADD `model_ids` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `provider_connections` ADD `is_default` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `provider_connections` ADD `request_config` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `usage_records` ADD `model` text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE `usage_records` ADD `cached_tokens` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `usage_records` ADD `cost_micros` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `usage_records` ADD `duration_ms` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `usage_records` ADD `retry_count` integer DEFAULT 0 NOT NULL;