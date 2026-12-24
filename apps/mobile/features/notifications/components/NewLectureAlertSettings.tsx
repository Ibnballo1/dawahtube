import { useState } from "react";
import { Alert, Switch, Text, View } from "react-native";
import { useNotificationSettingsStore } from "../store/notificationSettingsStore";
import {
  enableNewLectureAlerts,
  disableNewLectureAlerts,
} from "../services/pushService";

export function NewLectureAlertsSettings() {
  const newLectures = useNotificationSettingsStore((s) => s.newLectures);
  const [busy, setBusy] = useState(false);

  const handleToggle = async (value: boolean) => {
    setBusy(true);
    if (value) {
      const result = await enableNewLectureAlerts();
      if (result === "denied") {
        Alert.alert(
          "Notifications are off",
          "Allow notifications for Da'wahTube in your phone's settings to get new lecture alerts.",
        );
      } else if (result === "failed") {
        Alert.alert(
          "Couldn't turn on alerts",
          "Check your connection and try again.",
        );
      }
    } else {
      await disableNewLectureAlerts();
    }
    setBusy(false);
  };

  return (
    <View className="bg-card rounded-xl p-4">
      <View className="flex-row items-center justify-between">
        <View className="flex-1 mr-3">
          <Text className="text-text font-medium">New lecture alerts</Text>
          <Text className="text-muted text-xs mt-1">
            Get a notification when new lectures are published.
          </Text>
        </View>
        <Switch
          value={newLectures}
          onValueChange={handleToggle}
          disabled={busy}
          accessibilityLabel="New lecture alerts"
        />
      </View>
    </View>
  );
}
