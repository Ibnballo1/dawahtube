import { relations, sql } from "drizzle-orm";
import {
  pgTable,
  text,
  integer,
  timestamp,
  boolean,
  varchar,
  date,
  jsonb,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { scholars } from "./scholars";
import { user } from "./auth";
import { mediaAssets } from "./media-assets";
import { lectureCategories, lectures, series } from "./lectures";

// Status values in use today: 'pending' | 'approved' | 'rejected'.
// ('uploaded' | 'processing' | 'failed' arrive if a processing worker is added.)
export const pendingRecordings = pgTable(
  "pending_recordings",
  {
    id: text("id").primaryKey(),
    title: text("title"),

    // Foreign keys now declared to match the database, so drizzle-kit
    // does not propose dropping them.
    scholarId: text("scholar_id").references(() => scholars.id, {
      onDelete: "set null",
    }),
    seriesId: text("series_id").references(() => series.id, {
      onDelete: "set null",
    }),
    episodeNumber: integer("episode_number"),
    categoryId: text("category_id").references(() => lectureCategories.id, {
      onDelete: "set null",
    }),
    recordedBy: text("recorded_by").references(() => user.id, {
      onDelete: "set null",
    }),
    audioAssetId: text("audio_asset_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),

    durationSecs: integer("duration_secs"),
    notes: text("notes"),
    status: text("status").notNull().default("pending"),

    consentGiven: boolean("consent_given").notNull().default(false),
    consentAt: timestamp("consent_at", { withTimezone: true }),
    language: varchar("language", { length: 10 }),
    speakerName: varchar("speaker_name", { length: 255 }),
    recordedOn: date("recorded_on", { mode: "string" }),
    venue: text("venue"),
    appVersion: varchar("app_version", { length: 32 }),
    deviceModel: varchar("device_model", { length: 128 }),
    markers: jsonb("markers")
      .$type<Array<{ atMs: number; label: string }>>()
      .notNull()
      .default([]),
    trimStartMs: integer("trim_start_ms"),
    trimEndMs: integer("trim_end_ms"),

    // Review outcome
    rejectedReason: text("rejected_reason"),
    lectureId: text("lecture_id").references(() => lectures.id, {
      onDelete: "set null",
    }),
    reviewedBy: text("reviewed_by").references(() => user.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // One submission per audio asset: makes POST /recorder/recordings idempotent.
    uniqueIndex("pending_recordings_audio_asset_uidx")
      .on(t.audioAssetId)
      .where(sql`${t.audioAssetId} is not null`),
  ],
);

export const pendingRecordingsRelations = relations(
  pendingRecordings,
  ({ one }) => ({
    scholar: one(scholars, {
      fields: [pendingRecordings.scholarId],
      references: [scholars.id],
    }),
    series: one(series, {
      fields: [pendingRecordings.seriesId],
      references: [series.id],
    }),
    category: one(lectureCategories, {
      fields: [pendingRecordings.categoryId],
      references: [lectureCategories.id],
    }),
    // Named `recorder`, not `recordedBy`: a relation with the same name as a
    // column overwrites the column value (the id) in query results.
    recorder: one(user, {
      fields: [pendingRecordings.recordedBy],
      references: [user.id],
    }),
    audioAsset: one(mediaAssets, {
      fields: [pendingRecordings.audioAssetId],
      references: [mediaAssets.id],
    }),
    lecture: one(lectures, {
      fields: [pendingRecordings.lectureId],
      references: [lectures.id],
    }),
  }),
);
