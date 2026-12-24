CREATE TABLE "lecture_notifications" (
	"lecture_id" text PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"platform" varchar(16) NOT NULL,
	"app_version" varchar(32),
	"new_lectures" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lecture_notifications" ADD CONSTRAINT "lecture_notifications_lecture_id_lectures_id_fk" FOREIGN KEY ("lecture_id") REFERENCES "public"."lectures"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lecture_notifications_sent_at_idx" ON "lecture_notifications" USING btree ("sent_at");--> statement-breakpoint
CREATE UNIQUE INDEX "push_tokens_token_uidx" ON "push_tokens" USING btree ("token");--> statement-breakpoint
CREATE INDEX "push_tokens_new_lectures_idx" ON "push_tokens" USING btree ("new_lectures");