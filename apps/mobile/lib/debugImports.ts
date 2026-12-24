// TEMPORARY: reports which module throws while loading. Delete afterwards.
const loaders: Record<string, () => unknown> = {
  settingsStore: () =>
    require("@/features/notifications/store/notificationSettingsStore"),
  notificationService: () =>
    require("@/features/notifications/services/notificationService"),
  pushService: () => require("@/features/notifications/services/pushService"),
  dailyReminderUI: () =>
    require("@/features/notifications/components/DailyReminderSettings"),
  alertsUI: () =>
    require("@/features/notifications/components/NewLectureAlertsSettings"),
  bookmarksStore: () => require("@/features/bookmarks/store/bookmarksStore"),
  authActions: () => require("@/features/auth/services/authActions"),
};

for (const [name, load] of Object.entries(loaders)) {
  try {
    load();
  } catch (e) {
    console.warn(`IMPORT FAILED: ${name}`, e);
  }
}
