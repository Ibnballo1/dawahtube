import {
  pgTable,
  text,
  varchar,
  boolean,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { lectures } from "./lectures";

export const pushTokens = pgTable(
  "push_tokens",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull(),
    platform: varchar("platform", { length: 16 }).notNull(),
    appVersion: varchar("app_version", { length: 32 }),
    newLectures: boolean("new_lectures").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("push_tokens_token_uidx").on(t.token),
    index("push_tokens_new_lectures_idx").on(t.newLectures),
  ],
);

export const lectureNotifications = pgTable(
  "lecture_notifications",
  {
    lectureId: text("lecture_id")
      .primaryKey()
      .references(() => lectures.id, { onDelete: "cascade" }),
    batchId: text("batch_id").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("lecture_notifications_sent_at_idx").on(t.sentAt)],
);
