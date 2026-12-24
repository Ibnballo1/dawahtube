ALTER TABLE "pending_recordings" ADD COLUMN "series_id" text;--> statement-breakpoint
ALTER TABLE "pending_recordings" ADD COLUMN "episode_number" integer;--> statement-breakpoint
ALTER TABLE "pending_recordings" ADD COLUMN "category_id" text;--> statement-breakpoint
ALTER TABLE "pending_recordings" ADD CONSTRAINT "pending_recordings_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_recordings" ADD CONSTRAINT "pending_recordings_category_id_lecture_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."lecture_categories"("id") ON DELETE set null ON UPDATE no action;