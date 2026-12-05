-- Verified email sign-in, replacing ChatGPT Sites identity headers.
-- Additive only: no existing table is changed.
CREATE TABLE IF NOT EXISTS `users` (
 `id` text PRIMARY KEY NOT NULL,
 `email` text NOT NULL UNIQUE,
 `name` text,
 `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `auth_codes` (
 `email` text PRIMARY KEY NOT NULL,
 `code_hash` text NOT NULL,
 `expires` integer NOT NULL,
 `attempts` integer DEFAULT 0 NOT NULL,
 `sent_count` integer DEFAULT 1 NOT NULL,
 `window_start` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `sessions` (
 `token_hash` text PRIMARY KEY NOT NULL,
 `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE CASCADE,
 `expires` integer NOT NULL,
 `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `sessions_user_idx` ON `sessions` (`user_id`);
