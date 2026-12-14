ALTER TABLE "payments" ADD COLUMN "replaces_subscription_id" text;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "previous_paystack_plan_codes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "paystack_authorization_code" text;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "pending_sub_code" text;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "pending_sub_token" text;