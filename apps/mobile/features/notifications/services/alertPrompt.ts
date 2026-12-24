import { Alert } from "react-native";
import { useNotificationSettingsStore } from "../store/notificationSettingsStore";
import { enableNewLectureAlerts } from "./pushService";

export function maybeOfferNewLectureAlerts() {
  const s = useNotificationSettingsStore.getState();
  if (s.newLectures || s.promptedForAlerts) return;
  s.update({ promptedForAlerts: true });
  Alert.alert(
    "Stay up to date?",
    "Get a notification when new lectures are published. You can change this anytime in Profile.",
    [
      { text: "Not now", style: "cancel" },
      { text: "Turn on", onPress: () => void enableNewLectureAlerts() },
    ],
  );
}
