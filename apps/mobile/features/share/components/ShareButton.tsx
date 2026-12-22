import { useState } from "react";
import { Alert, Pressable, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { shareLecture, type ShareLectureInput } from "../services/shareLecture";
import { formatTime } from "@/lib/format/time";

interface Props extends Omit<ShareLectureInput, "atSecs"> {
  atSecs?: number;
  /** Offer "whole lecture" vs "from this moment" (used on the full player). */
  offerTimestamp?: boolean;
  size?: number;
}

export function ShareButton({
  atSecs,
  offerTimestamp = false,
  size = 22,
  ...lecture
}: Props) {
  const [busy, setBusy] = useState(false);

  const run = async (at?: number) => {
    setBusy(true);
    const ok = await shareLecture({ ...lecture, atSecs: at });
    setBusy(false);
    if (!ok) {
      Alert.alert(
        "Couldn't share",
        "We couldn't create the link. Check your connection and try again.",
      );
    }
  };

  const handlePress = () => {
    if (busy) return;
    if (offerTimestamp && atSecs && atSecs >= 5) {
      Alert.alert("Share", undefined, [
        { text: "Share lecture", onPress: () => void run() },
        {
          text: `Share from ${formatTime(atSecs)}`,
          onPress: () => void run(atSecs),
        },
        { text: "Cancel", style: "cancel" },
      ]);
      return;
    }
    void run(atSecs);
  };

  const label =
    atSecs && !offerTimestamp
      ? `Share at ${formatTime(atSecs)}`
      : "Share lecture";

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
    >
      {busy ? (
        <ActivityIndicator size="small" color="#F8FAFC" />
      ) : (
        <Ionicons name="share-outline" size={size} color="#F8FAFC" />
      )}
    </Pressable>
  );
}
