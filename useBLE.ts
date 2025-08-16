/* eslint-disable no-bitwise */
import { useMemo, useState } from "react";
import { PermissionsAndroid, Platform } from "react-native";
import {
  BleError,
  BleManager,
  Characteristic,
  Device,
} from "react-native-ble-plx";

import * as ExpoDevice from "expo-device";

import base64 from "react-native-base64";

const ESP32_SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
const ESP32_CHARACTERISTIC_UUID = "beb5483e-36e1-4688-b7f5-ea07361b26a8";

interface PodData {
  device: Device;
  lastTapTimestamp: number | null;
  tapCount: number;
  batteryLevel: number;
  isHub: boolean;
  connected: boolean;
  podId?: number; // For virtual pods connected to the hub
  lastBatteryUpdate?: number; // Timestamp of last battery update
}

// Available workout types
export enum WorkoutType {
  REACTION_GAME = 0,
  SEQUENCE_GAME = 1,
  ENDURANCE_GAME = 2,
}

interface BluetoothLowEnergyApi {
  requestPermissions(): Promise<boolean>;
  scanForPeripherals(): void;
  stopScanning(): void;
  connectToDevice: (device: Device) => Promise<void>;
  disconnectFromDevice: (deviceId: string) => void;
  sendStartWorkoutCommand: (workoutType: WorkoutType, duration?: number) => void;
  sendStopWorkoutCommand: () => void;
  sendLedCommand: (r: number, g: number, b: number, duration: number) => void;
  sendTargetedLedCommand: (target: number, r: number, g: number, b: number, duration: number) => void;
  sendLedCommandToHub: (r: number, g: number, b: number, duration: number) => void;
  sendLedCommandToPod: (podId: number, r: number, g: number, b: number, duration: number) => void;
  sendLedCommandToAll: (r: number, g: number, b: number, duration: number) => void;
  requestConnectedDevices: () => void;
  requestBatteryLevels: () => void;
  // Configuration functions
  sendConfigCommand: (setting: string, value: number) => void;
  setTapLedDuration: (durationMs: number) => void;
  setTapFeedbackDuration: (durationMs: number) => void;
  setKnockThreshold: (threshold: number) => void;
  setLedBrightness: (brightness: number) => void;
  setHubTapDebounce: (durationMs: number) => void;
  setSleepTimeout: (timeoutMs: number) => void;
  wakeAllDevices: () => void;
  forceRefreshESPNowDevices: () => Promise<void>;
  hubDevice: Device | null;
  connectedDevices: Device[];
  allDevices: Device[];
  podsData: PodData[];
}

function useBLE(): BluetoothLowEnergyApi {
  const bleManager = useMemo(() => new BleManager(), []);
  const [allDevices, setAllDevices] = useState<Device[]>([]);
  const [connectedDevices, setConnectedDevices] = useState<Device[]>([]);
  const [podsData, setPodsData] = useState<PodData[]>([]);
  const [hubDevice, setHubDevice] = useState<Device | null>(null);

  const requestAndroid31Permissions = async () => {
    const bluetoothScanPermission = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      {
        title: "Location Permission",
        message: "Bluetooth Low Energy requires Location",
        buttonPositive: "OK",
      }
    );
    const bluetoothConnectPermission = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      {
        title: "Location Permission",
        message: "Bluetooth Low Energy requires Location",
        buttonPositive: "OK",
      }
    );
    const fineLocationPermission = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: "Location Permission",
        message: "Bluetooth Low Energy requires Location",
        buttonPositive: "OK",
      }
    );

    return (
      bluetoothScanPermission === "granted" &&
      bluetoothConnectPermission === "granted" &&
      fineLocationPermission === "granted"
    );
  };

  const requestPermissions = async () => {
    if (Platform.OS === "android") {
      if ((ExpoDevice.platformApiLevel ?? -1) < 31) {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          {
            title: "Location Permission",
            message: "Bluetooth Low Energy requires Location",
            buttonPositive: "OK",
          }
        );
        return granted === PermissionsAndroid.RESULTS.GRANTED;
      } else {
        const isAndroid31PermissionsGranted =
          await requestAndroid31Permissions();
        return isAndroid31PermissionsGranted;
      }
    } else {
      return true;
    }
  };

  const isDuplicteDevice = (devices: Device[], nextDevice: Device) =>
    devices.findIndex((device) => nextDevice.id === device.id) > -1;

  const scanForPeripherals = () => {
    console.log("🔍 Starting comprehensive device scan...");
    
    // Clear previous devices to get fresh scan results
    setAllDevices([]);
    
    bleManager.startDeviceScan(null, null, (error, device) => {
      if (error) {
        console.log("❌ Scan error:", error);
        return;
      }
      if (device) {
        // Strict ESP32 device detection - only devices that clearly match our criteria
        const hasESP32ServiceUUID = device.serviceUUIDs?.includes(ESP32_SERVICE_UUID);
        const hasESP32Name = device.name?.toLowerCase().includes("esp32");
        const hasHubName = device.name?.toLowerCase().includes("hub") && !device.name?.toLowerCase().includes("airpods");
        const hasPodName = device.name?.toLowerCase().includes("pod") && !device.name?.toLowerCase().includes("airpods");
        
        // STRICT filtering - only accept devices that clearly match our ESP32 criteria
        const isESP32Device = hasESP32ServiceUUID || hasESP32Name || hasHubName || hasPodName;

        // Only log and add devices that actually match our criteria
        if (isESP32Device) {
          console.log("� ESP32 DEVICE FOUND:", {
            name: device.name,
            localName: device.localName,
            id: device.id.substring(0, 8) + "...",
            hasServiceUUID: hasESP32ServiceUUID,
            rssi: device.rssi,
          });

          setAllDevices((prevState: Device[]) => {
            if (!isDuplicteDevice(prevState, device)) {
              console.log("✅ Adding ESP32 device:", device.name || "Unknown ESP32");
              return [...prevState, device];
            }
            return prevState;
          });
        }
      }
    });

    // Stop scanning after 10 seconds (reduced from 15 to prevent too much logging)
    setTimeout(() => {
      bleManager.stopDeviceScan();
      console.log("🛑 Stopped scanning for devices.");
    }, 10000);
  };

  const stopScanning = () => {
    bleManager.stopDeviceScan();
    console.log("🛑 Manually stopped scanning for devices.");
  };

  const connectToDevice = async (device: Device) => {
    try {
      console.log(`🔗 Attempting to connect to device: ${device.name || device.id.substring(0, 8)}`);
      const deviceConnection = await bleManager.connectToDevice(device.id);
      console.log(`✅ Successfully connected to: ${device.name || device.id.substring(0, 8)}`);
      
      setConnectedDevices((prev) => {
        if (!isDuplicteDevice(prev, deviceConnection)) {
          return [...prev, deviceConnection];
        }
        return prev;
      });

      // Enhanced hub detection logic
      const isHub = device.name?.toLowerCase().includes("hub") || 
                    device.localName?.toLowerCase().includes("hub") ||
                    device.name?.toLowerCase().includes("esp32 hub");
      
      if (isHub) {
        console.log("🔌 Setting as hub device:", device.name);
        setHubDevice(deviceConnection);
      }

      setPodsData((prev) => {
        if (!prev.some((pod) => pod.device.id === deviceConnection.id)) {
          return [
            ...prev,
            {
              device: deviceConnection,
              lastTapTimestamp: null,
              tapCount: 0,
              batteryLevel: -1,
              isHub: !!isHub,
              connected: true,
            },
          ];
        }
        return prev;
      });

      await deviceConnection.discoverAllServicesAndCharacteristics();
      console.log(`🔍 Discovered services for: ${device.name || device.id.substring(0, 8)}`);
      
      bleManager.stopDeviceScan();
      startStreamingData(deviceConnection);
      
      // If this is a hub device, automatically request connected ESP-NOW devices
      if (isHub) {
        console.log("🔍 Connected to hub, requesting ESP-NOW connected devices...");
        // Wait a moment for the connection to stabilize, then request devices
        setTimeout(async () => {
          try {
            console.log("📡 Requesting connected devices from hub...");
            await deviceConnection.writeCharacteristicWithResponseForService(
              ESP32_SERVICE_UUID,
              ESP32_CHARACTERISTIC_UUID,
              base64.encode("REQUEST_DEVICES")
            );
            
            // Also request battery levels
            setTimeout(async () => {
              try {
                console.log("🔋 Requesting battery levels from hub...");
                await deviceConnection.writeCharacteristicWithResponseForService(
                  ESP32_SERVICE_UUID,
                  ESP32_CHARACTERISTIC_UUID,
                  base64.encode("REQUEST_BATTERY")
                );
              } catch (error) {
                console.log("Error requesting battery levels:", error);
              }
            }, 1000);
            
          } catch (error) {
            console.log("Error requesting connected devices:", error);
          }
        }, 1000);
      }
    } catch (e) {
      console.log(`❌ FAILED TO CONNECT to ${device.name || device.id.substring(0, 8)}:`, e);
      // Don't throw the error, just log it so the app doesn't crash
    }
  };

  const disconnectFromDevice = (deviceId: string) => {
    const device = connectedDevices.find((d) => d.id === deviceId);
    if (device) {
      bleManager.cancelDeviceConnection(deviceId);

      if (hubDevice && hubDevice.id === deviceId) {
        setHubDevice(null);

        setPodsData((prev) => prev.filter((pod) => !pod.podId));
      }

      setConnectedDevices((prev) => prev.filter((d) => d.id !== deviceId));
      setPodsData((prev) => {
        const updatedPods = prev.map((pod) => {
          if (pod.device.id === deviceId) {
            return { ...pod, connected: false };
          }
          return pod;
        });
        return updatedPods;
      });
    }
  };

  const handleDeviceListResponse = (response: string) => {
    // Parse response format: DEVICES:<count>:<id1>:<id2>:...
    const parts = response.split(':');
    if (parts.length < 2 || parts[0] !== 'DEVICES') {
      console.log("Invalid device list response format:", response);
      return;
    }

    const deviceCount = parseInt(parts[1], 10);
    console.log(`📱 Hub reports ${deviceCount} connected ESP-NOW devices`);

    if (deviceCount === 0) {
      // Remove any existing virtual pods
      setPodsData((prev) => prev.filter((pod) => !pod.podId));
      return;
    }

    // Extract device IDs
    const deviceIds: number[] = [];
    for (let i = 2; i < parts.length && deviceIds.length < deviceCount; i++) {
      const id = parseInt(parts[i], 10);
      if (!isNaN(id)) {
        deviceIds.push(id);
      }
    }

    console.log("📱 Creating virtual pods for ESP-NOW devices:", deviceIds);

    // Create virtual pod entries for ESP-NOW connected devices
    setPodsData((prev) => {
      // Remove existing virtual pods
      const physicalPods = prev.filter((pod) => !pod.podId);
      
      // Create new virtual pods
      const virtualPods: PodData[] = deviceIds.map((podId) => ({
        device: {
          id: `virtual-pod-${podId}`,
          name: `ESP-NOW Pod ${podId}`,
          localName: `Pod ${podId}`,
        } as Device,
        lastTapTimestamp: null,
        tapCount: 0,
        batteryLevel: -1,
        isHub: false,
        connected: true,
        podId: podId,
      }));

      console.log(`📱 Added ${virtualPods.length} virtual pods to device list`);
      return [...physicalPods, ...virtualPods];
    });
  };

  const handleBatteryResponse = (response: string) => {
    // Parse response format: BATTERY:<hub_battery>:<pod1_id>:<pod1_battery>:<pod2_id>:<pod2_battery>:...
    const parts = response.split(':');
    if (parts.length < 2 || parts[0] !== 'BATTERY') {
      console.log("Invalid battery response format:", response);
      return;
    }

    const hubBattery = parseInt(parts[1], 10);
    console.log(`🔋 Hub battery: ${hubBattery}%`);

    // Update battery levels in podsData
    setPodsData((prev) => {
      return prev.map((pod) => {
        // Update hub battery
        if (pod.isHub) {
          console.log(`🔋 Updating hub battery: ${pod.batteryLevel}% → ${hubBattery}%`);
          return {
            ...pod,
            batteryLevel: hubBattery,
            lastBatteryUpdate: Date.now(),
          };
        }

        // Update pod batteries
        for (let i = 2; i < parts.length - 1; i += 2) {
          const podId = parseInt(parts[i], 10);
          const battery = parseInt(parts[i + 1], 10);
          
          if (pod.podId === podId && !isNaN(battery)) {
            console.log(`🔋 Updating pod ${podId} battery: ${pod.batteryLevel}% → ${battery}%`);
            return {
              ...pod,
              batteryLevel: battery,
              lastBatteryUpdate: Date.now(),
            };
          }
        }

        return pod;
      });
    });
  };

  const onDataUpdate = (
    error: BleError | null,
    characteristic: Characteristic | null,
    deviceId: string
  ) => {
    if (error) {
      console.log("Error receiving data:", error);
      return;
    } else if (!characteristic?.value) {
      console.log("No data received");
      return;
    }

    const rawData = base64.decode(characteristic.value);
    
    // Check if this is a text response (e.g., device list or battery info)
    if (rawData.startsWith("DEVICES:")) {
      console.log("📱 Received device list from hub:", rawData);
      handleDeviceListResponse(rawData);
      return;
    }
    
    if (rawData.startsWith("BATTERY:")) {
      console.log("🔋 Received battery info from hub:", rawData);
      handleBatteryResponse(rawData);
      return;
    }
    
    // Handle tap detection with new 2-byte format: [tap_type, pod_id]
    if (rawData.length >= 2) {
      const tapType = rawData.charCodeAt(0);  // 1=hub tap, 2=child tap
      const podId = rawData.charCodeAt(1);    // 0=hub, 1+=child pod ID

      if (tapType === 1 || tapType === 2) {
        console.log("🔔 Tap detected:", {
          deviceId: deviceId.substring(0, 8),
          tapType: tapType === 1 ? 'hub' : 'child',
          podId,
          isHubTap: tapType === 1,
          isChildTap: tapType === 2
        });

        const isHub = podsData.find((pod) => pod.device.id === deviceId)?.isHub ?? false;
        
        setPodsData((prev) => {
          return prev.map((pod) => {
            // For hub taps (tapType=1): update the hub device
            // For child taps (tapType=2): update the virtual child pod with matching podId
            if (tapType === 1 && pod.device.id === deviceId && pod.isHub) {
              // Hub tap - update hub device
              console.log("📝 Updating hub device tap data:", {
                deviceId: deviceId.substring(0, 8),
                oldTapCount: pod.tapCount,
                newTapCount: pod.tapCount + 1,
                timestamp: Date.now()
              });
              return {
                ...pod,
                lastTapTimestamp: Date.now(),
                tapCount: pod.tapCount + 1,
              };
            } else if (tapType === 2 && pod.podId === podId && !pod.isHub) {
              // Child tap - update the virtual child pod with matching podId
              console.log("📝 Updating child pod tap data:", {
                podId,
                deviceName: pod.device.name,
                oldTapCount: pod.tapCount,
                newTapCount: pod.tapCount + 1,
                timestamp: Date.now()
              });
              return {
                ...pod,
                lastTapTimestamp: Date.now(),
                tapCount: pod.tapCount + 1,
              };
            }
            return pod;
          });
        });
      }
    }
    
    // Fallback: Handle legacy single-byte format for backward compatibility
    else if (rawData.length === 1) {
      const dataValue = rawData.charCodeAt(0);

      if (dataValue === 1) {
        console.log("🔔 Legacy tap detected on device:", deviceId);

        setPodsData((prev) => {
          return prev.map((pod) => {
            if (pod.device.id === deviceId) {
              console.log("📝 Updating device tap data (legacy):", {
                deviceId: deviceId.substring(0, 8),
                isHub: pod.isHub,
                oldTapCount: pod.tapCount,
                newTapCount: pod.tapCount + 1,
                timestamp: Date.now()
              });
              return {
                ...pod,
                lastTapTimestamp: Date.now(),
                tapCount: pod.tapCount + 1,
              };
            }
            return pod;
          });
        });
      }
    }
  };

  const startStreamingData = async (device: Device) => {
    if (device) {
      device.monitorCharacteristicForService(
        ESP32_SERVICE_UUID,
        ESP32_CHARACTERISTIC_UUID,
        (error, characteristic) =>
          onDataUpdate(error, characteristic, device.id)
      );
    } else {
      console.log("No Device Connected");
    }
  };

  const sendStartWorkoutCommand = async (
    workoutType: WorkoutType = WorkoutType.REACTION_GAME,
    duration: number = 60000
  ) => {
    if (hubDevice) {
      try {
        // ESP32 expects format: START:<timer_ms>
        const command = `START:${duration}`;
        await hubDevice.writeCharacteristicWithResponseForService(
          ESP32_SERVICE_UUID,
          ESP32_CHARACTERISTIC_UUID,
          base64.encode(command)
        );
        console.log(
          `Start workout command sent to hub with workout type: ${workoutType}, duration: ${duration}ms`
        );
      } catch (error) {
        console.log("Error sending start command:", error);
      }
    } else {
      console.log("No hub device connected to send command");
    }
  };

  const sendStopWorkoutCommand = async () => {
    if (hubDevice) {
      try {
        // Send STOP command to put devices in idle mode
        await hubDevice.writeCharacteristicWithResponseForService(
          ESP32_SERVICE_UUID,
          ESP32_CHARACTERISTIC_UUID,
          base64.encode("STOP")
        );
        console.log("Stop training command sent to hub - devices returning to idle mode");
      } catch (error) {
        console.log("Error sending stop command:", error);
      }
    } else {
      console.log("No hub device connected to send command");
    }
  };

  const sendLedCommand = async (r: number, g: number, b: number, duration: number) => {
    // Backward compatibility: send to all devices (target=255)
    await sendTargetedLedCommand(255, r, g, b, duration);
  };

  const sendTargetedLedCommand = async (target: number, r: number, g: number, b: number, duration: number) => {
    if (hubDevice) {
      try {
        // ESP32 expects format: LED:<target>:<r>:<g>:<b>:<duration_ms>
        // target: 0=hub only, 1-254=specific pod, 255=all devices
        const command = `LED:${target}:${r}:${g}:${b}:${duration}`;
        await hubDevice.writeCharacteristicWithResponseForService(
          ESP32_SERVICE_UUID,
          ESP32_CHARACTERISTIC_UUID,
          base64.encode(command)
        );
        console.log(`Targeted LED command sent: Target=${target}, R=${r}, G=${g}, B=${b}, Duration=${duration}ms`);
      } catch (error) {
        console.log("Error sending targeted LED command:", error);
      }
    } else {
      console.log("No hub device connected to send LED command");
    }
  };

  const sendLedCommandToHub = async (r: number, g: number, b: number, duration: number) => {
    await sendTargetedLedCommand(0, r, g, b, duration);
  };

  const sendLedCommandToPod = async (podId: number, r: number, g: number, b: number, duration: number) => {
    if (podId < 1 || podId > 254) {
      console.log(`Invalid pod ID: ${podId}. Must be between 1 and 254.`);
      return;
    }
    await sendTargetedLedCommand(podId, r, g, b, duration);
  };

  const sendLedCommandToAll = async (r: number, g: number, b: number, duration: number) => {
    await sendTargetedLedCommand(255, r, g, b, duration);
  };

  const requestConnectedDevices = async () => {
    if (hubDevice) {
      try {
        console.log("Requesting connected devices from hub...");
        await hubDevice.writeCharacteristicWithResponseForService(
          ESP32_SERVICE_UUID,
          ESP32_CHARACTERISTIC_UUID,
          base64.encode("REQUEST_DEVICES")
        );
      } catch (error) {
        console.log("Error requesting connected devices:", error);
      }
    } else {
      console.log("No hub device connected to request devices from");
    }
  };

  const sendConfigCommand = async (setting: string, value: number) => {
    if (hubDevice) {
      try {
        // ESP32 expects format: CONFIG:<setting>:<value>
        // Examples: CONFIG:tap_duration:300, CONFIG:brightness:80
        const command = `CONFIG:${setting}:${value}`;
        await hubDevice.writeCharacteristicWithResponseForService(
          ESP32_SERVICE_UUID,
          ESP32_CHARACTERISTIC_UUID,
          base64.encode(command)
        );
        console.log(`Configuration command sent: ${setting}=${value}`);
      } catch (error) {
        console.log(`Error sending config command for ${setting}:`, error);
      }
    } else {
      console.log("No hub device connected to send config command");
    }
  };

  // Convenience functions for common configuration settings
  const setTapLedDuration = async (durationMs: number) => {
    await sendConfigCommand("tap_duration", durationMs);
  };

  const setTapFeedbackDuration = async (durationMs: number) => {
    await sendConfigCommand("tap_feedback", durationMs);
  };

  const setKnockThreshold = async (threshold: number) => {
    await sendConfigCommand("knock_threshold", threshold);
  };

  const setLedBrightness = async (brightness: number) => {
    // Ensure brightness is within valid range (0-255)
    const clampedBrightness = Math.min(255, Math.max(0, brightness));
    await sendConfigCommand("brightness", clampedBrightness);
  };

  const setHubTapDebounce = async (durationMs: number) => {
    await sendConfigCommand("hub_debounce", durationMs);
  };

  const setSleepTimeout = async (timeoutMs: number) => {
    await sendConfigCommand("sleep_timeout", timeoutMs);
  };

  const requestBatteryLevels = async () => {
    if (hubDevice) {
      try {
        console.log("🔋 Requesting battery levels from hub...");
        await hubDevice.writeCharacteristicWithResponseForService(
          ESP32_SERVICE_UUID,
          ESP32_CHARACTERISTIC_UUID,
          base64.encode("REQUEST_BATTERY")
        );
      } catch (error) {
        console.log("Error requesting battery levels:", error);
      }
    } else {
      console.log("No hub device connected to request battery levels");
    }
  };

  const wakeAllDevices = async () => {
    await sendConfigCommand("wake_all", 1);
  };

  // Force refresh ESP-NOW devices from hub
  const forceRefreshESPNowDevices = async () => {
    if (!hubDevice) {
      console.log("❌ No hub connected to refresh ESP-NOW devices");
      return;
    }

    try {
      console.log("🔄 Force refreshing ESP-NOW devices...");
      await hubDevice.writeCharacteristicWithResponseForService(
        ESP32_SERVICE_UUID,
        ESP32_CHARACTERISTIC_UUID,
        base64.encode("REQUEST_DEVICES")
      );
      
      // Also refresh battery levels
      setTimeout(async () => {
        try {
          await hubDevice.writeCharacteristicWithResponseForService(
            ESP32_SERVICE_UUID,
            ESP32_CHARACTERISTIC_UUID,
            base64.encode("REQUEST_BATTERY")
          );
        } catch (error) {
          console.log("Error requesting battery levels:", error);
        }
      }, 1000);
      
    } catch (error) {
      console.log("❌ Error refreshing ESP-NOW devices:", error);
    }
  };

  return {
    requestPermissions,
    scanForPeripherals,
    stopScanning,
    connectToDevice,
    disconnectFromDevice,
    sendStartWorkoutCommand,
    sendStopWorkoutCommand,
    sendLedCommand,
    sendTargetedLedCommand,
    sendLedCommandToHub,
    sendLedCommandToPod,
    sendLedCommandToAll,
    requestConnectedDevices,
    requestBatteryLevels,
    wakeAllDevices,
    forceRefreshESPNowDevices,
    // Configuration functions
    sendConfigCommand,
    setTapLedDuration,
    setTapFeedbackDuration,
    setKnockThreshold,
    setLedBrightness,
    setHubTapDebounce,
    setSleepTimeout,
    hubDevice,
    connectedDevices,
    allDevices,
    podsData,
  };
}

export default useBLE;