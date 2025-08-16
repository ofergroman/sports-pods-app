# BLE Connectivity Troubleshooting Guide

## Common BLE Connection Issues

If your React Native app can't find or connect to the ESP32 device, follow these troubleshooting steps:

### 1. Verify BLE Device Naming

The React Native app is looking for devices that:
- Have "ESP32" in the device name OR
- Have "ESP32" in the localName OR
- Advertise the exact Service UUID: "4fafc201-1fb5-459e-8fcc-c5c9c331914b"

**Fix**: Make sure your ESP32 hub's device name is set to "ESP32 Hub" in the `BLEDevice::init()` function.

### 2. Check UUID Consistency

The UUIDs must match **exactly** between your ESP32 device and the app:

- Service UUID: "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
- Characteristic UUID: "beb5483e-36e1-4688-b7f5-ea07361b26a8"

Any mismatch, even a single character, will prevent connections.

### 3. BLE Advertising Settings

Proper advertising settings are crucial for device discovery:

```cpp
BLEAdvertising *pAdvertising = BLEDevice::getAdvertising();
pAdvertising->addServiceUUID(SERVICE_UUID);  // This is critical for iOS
pAdvertising->setScanResponse(true);
pAdvertising->setMinPreferred(0x06);  // Helps with iPhone connections
pAdvertising->setMaxPreferred(0x12);
```

### 4. Monitor Serial Output

Watch the ESP32's serial output during startup. You should see:
- "BLE Hub device started, advertising with name: ESP32 Hub"
- "Service UUID: 4fafc201-1fb5-459e-8fcc-c5c9c331914b"
- When a device connects, you should see a connection message

### 5. Physical Considerations

- **Distance**: Keep the ESP32 and mobile device within 10 meters
- **Interference**: Avoid electronic interference from other devices
- **Power**: Ensure the ESP32 has stable power and enough current

### 6. Mobile App Debugging

In your React Native app, enable more logging:

```typescript
bleManager.startDeviceScan(null, null, (error, device) => {
  if (error) {
    console.log("Scan error:", error);
  }
  
  // Log ALL devices found, not just ESP32 ones
  console.log("Device found:", device?.name || device?.localName || "Unnamed", device?.id);
  
  // Rest of your code...
});
```

### 7. Bluetooth Permissions

For Android, make sure your app has these permissions:
- ACCESS_FINE_LOCATION or BLUETOOTH_SCAN
- BLUETOOTH
- BLUETOOTH_ADMIN

For iOS, make sure your Info.plist has:
- NSBluetoothAlwaysUsageDescription

### 8. Try a Different BLE Scanner App

Use a generic BLE scanner app like "nRF Connect" or "LightBlue" to check if your ESP32 device is visible at all.

### 9. Reset BLE State

If nothing else works:
1. Power cycle the ESP32
2. Restart your mobile device's Bluetooth
3. Force close and restart your app

## BLE Connection Sequence

A successful BLE connection follows this sequence:

1. ESP32 advertises with name "ESP32 Hub" and service UUID
2. Mobile app scans and finds the device based on name or service UUID
3. App initiates connection with `connectToDevice()`
4. App discovers services and characteristics
5. App starts monitoring for notifications with `monitorCharacteristicForService()`
6. App writes commands to the characteristic with `writeCharacteristicWithResponseForService()` 