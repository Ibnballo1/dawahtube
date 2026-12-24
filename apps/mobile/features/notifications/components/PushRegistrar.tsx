import { useEffect } from "react";
import { useNetworkStatus } from "@/lib/network/useNetworkStatus";
import { refreshPushRegistration } from "../services/pushService";

export function PushRegistrar() {
  const { isConnected } = useNetworkStatus();
  useEffect(() => {
    if (isConnected) void refreshPushRegistration();
  }, [isConnected]);
  return null;
}
