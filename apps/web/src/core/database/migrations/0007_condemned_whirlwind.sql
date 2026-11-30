ALTER TABLE "pending_recordings" ADD COLUMN "lecture_id" text;--> statement-breakpoint
ALTER TABLE "pending_recordings" ADD COLUMN "reviewed_by" text;--> statement-breakpoint
ALTER TABLE "pending_recordings" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pending_recordings" ADD CONSTRAINT "pending_recordings_scholar_id_scholars_id_fk" FOREIGN KEY ("scholar_id") REFERENCES "public"."scholars"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_recordings" ADD CONSTRAINT "pending_recordings_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_recordings" ADD CONSTRAINT "pending_recordings_audio_asset_id_media_assets_id_fk" FOREIGN KEY ("audio_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_recordings" ADD CONSTRAINT "pending_recordings_lecture_id_lectures_id_fk" FOREIGN KEY ("lecture_id") REFERENCES "public"."lectures"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_recordings" ADD CONSTRAINT "pending_recordings_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pending_recordings_audio_asset_uidx" ON "pending_recordings" USING btree ("audio_asset_id") WHERE "pending_recordings"."audio_asset_id" is not null;