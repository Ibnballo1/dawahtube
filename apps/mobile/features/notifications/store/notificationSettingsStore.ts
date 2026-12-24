import { create } from "zustand";
import { createMMKV } from "react-native-mmkv";

const storage = createMMKV({ id: "dawahtube-notifications" });
const KEY = "settings";

export interface NotificationSettings {
  enabled: boolean; // daily reminder
  hour: number;
  minute: number;
  newLectures: boolean; // new-lecture push alerts
  pushToken: string | null;
  pushDirty: boolean; // changed locally, server not told yet
  promptedForAlerts: boolean; // soft prompt shown once
}

const DEFAULTS: NotificationSettings = {
  enabled: false,
  hour: 6,
  minute: 0,
  newLectures: false,
  pushToken: null,
  pushDirty: false,
  promptedForAlerts: false,
};

function load(): NotificationSettings {
  const raw = storage.getString(KEY);
  if (!raw) return DEFAULTS;
  try {
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return DEFAULTS;
  }
}

interface State extends NotificationSettings {
  update: (patch: Partial<NotificationSettings>) => void;
}

export const useNotificationSettingsStore = create<State>((set, get) => ({
  ...load(),
  update: (patch) => {
    const s = get();
    const next: NotificationSettings = {
      enabled: s.enabled,
      hour: s.hour,
      minute: s.minute,
      newLectures: s.newLectures,
      pushToken: s.pushToken,
      pushDirty: s.pushDirty,
      promptedForAlerts: s.promptedForAlerts,
      ...patch,
    };
    storage.set(KEY, JSON.stringify(next));
    set(patch);
  },
}));
