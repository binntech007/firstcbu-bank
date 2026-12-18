ALTER TABLE "verification_codes" ADD COLUMN "full_name" text NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_codes" ADD COLUMN "phone" text NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_codes" ADD COLUMN "country" text NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_codes" ADD COLUMN "gender" text NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_codes" ADD COLUMN "street_address" text NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_codes" ADD COLUMN "primary_currency" text NOT NULL;