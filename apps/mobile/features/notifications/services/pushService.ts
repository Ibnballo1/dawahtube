import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { apiFetch } from "@/lib/api/client";
import { useNotificationSettingsStore } from "../store/notificationSettingsStore";
import {
  ensurePermission,
  configureAndroidChannel,
} from "./notificationService";

export type EnableResult = "ok" | "denied" | "failed";

const store = () => useNotificationSettingsStore.getState();

async function obtainToken(): Promise<string | null> {
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;
  if (!projectId) return null;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  return data;
}

/** Tell the server our current preference. Idempotent, safe to repeat. */
export async function syncPushPreference(): Promise<boolean> {
  const { newLectures, pushToken, pushDirty } = store();
  if (!pushToken) return true;
  try {
    await apiFetch("/push-tokens", {
      method: "POST",
      retry: true,
      body: {
        token: pushToken,
        platform: Platform.OS === "ios" ? "ios" : "android",
        appVersion: Constants.expoConfig?.version,
        newLectures,
      },
    });
    if (pushDirty) store().update({ pushDirty: false });
    return true;
  } catch {
    return false; // stays dirty; retried on next launch or reconnect
  }
}

export async function enableNewLectureAlerts(): Promise<EnableResult> {
  if (!(await ensurePermission())) return "denied";
  await configureAndroidChannel();
  try {
    const token = await obtainToken();
    if (!token) return "failed";
    if (__DEV__) console.log("Expo push token:", token);
    store().update({ pushToken: token, newLectures: true, pushDirty: true });
  } catch {
    return "failed"; // no network, or Firebase isn't configured in this build yet
  }
  await syncPushPreference();
  return "ok";
}

export async function disableNewLectureAlerts(): Promise<void> {
  store().update({ newLectures: false, pushDirty: true });
  await syncPushPreference();
}

/** Run on launch and when connectivity returns. */
export async function refreshPushRegistration(): Promise<void> {
  if (store().newLectures) {
    try {
      const perm = await Notifications.getPermissionsAsync();
      if (perm.granted) {
        const token = await obtainToken();
        if (token && token !== store().pushToken)
          store().update({ pushToken: token, pushDirty: true });
      }
    } catch {
      // keep the old token
    }
  }
  if (store().newLectures || store().pushDirty) await syncPushPreference();
}
