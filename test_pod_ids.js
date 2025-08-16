const { BleManager } = require('react-native-ble-plx');

// Simple test to verify hub is reporting correct pod IDs

const ESP32_SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
const ESP32_CHARACTERISTIC_UUID = "beb5483e-36e1-4688-b7f5-ea07361b26a8";

async function testPodIds() {
  const bleManager = new BleManager();
  
  console.log("🔍 Scanning for ESP32 Hub...");
  
  bleManager.startDeviceScan(null, null, (error, device) => {
    if (error) {
      console.error("Scan error:", error);
      return;
    }
    
    if (device && (device.name === "ESP32 Hub" || device.localName === "ESP32 Hub")) {
      console.log("✅ Found ESP32 Hub:", device.name, device.id);
      bleManager.stopDeviceScan();
      
      connectAndTest(bleManager, device);
    }
  });
}

async function connectAndTest(bleManager, device) {
  try {
    console.log("🔗 Connecting to hub...");
    const connectedDevice = await bleManager.connectToDevice(device.id);
    
    console.log("📡 Discovering services...");
    await connectedDevice.discoverAllServicesAndCharacteristics();
    
    console.log("📨 Requesting connected devices...");
    
    // Send request for connected devices
    const base64Command = Buffer.from("DEVICES").toString('base64');
    await connectedDevice.writeCharacteristicWithResponseForService(
      ESP32_SERVICE_UUID,
      ESP32_CHARACTERISTIC_UUID,
      base64Command
    );
    
    // Listen for response
    connectedDevice.monitorCharacteristicForService(
      ESP32_SERVICE_UUID,
      ESP32_CHARACTERISTIC_UUID,
      (error, characteristic) => {
        if (error) {
          console.error("Monitor error:", error);
          return;
        }
        
        if (characteristic && characteristic.value) {
          const response = Buffer.from(characteristic.value, 'base64').toString();
          console.log("📱 Hub response:", response);
          
          // Parse response
          if (response.startsWith("DEVICES:")) {
            const parts = response.split(':');
            const deviceCount = parseInt(parts[1], 10);
            console.log(`📊 Hub reports ${deviceCount} connected ESP-NOW devices`);
            
            if (deviceCount > 0) {
              const deviceIds = [];
              for (let i = 2; i < parts.length && deviceIds.length < deviceCount; i++) {
                const id = parseInt(parts[i], 10);
                if (!isNaN(id)) {
                  deviceIds.push(id);
                }
              }
              console.log("🆔 Pod IDs:", deviceIds);
              
              // Test sending LED command to pod ID 1
              if (deviceIds.includes(1)) {
                console.log("🔴 Testing LED command to Pod ID 1...");
                testLedCommand(connectedDevice, 1);
              }
            }
          }
        }
      }
    );
    
  } catch (error) {
    console.error("Connection error:", error);
  }
}

async function testLedCommand(device, podId) {
  try {
    // Send LED command targeting pod ID 1: LED:1:255:0:0:1000 (red light for 1 second)
    const command = `LED:${podId}:255:0:0:1000`;
    console.log("📤 Sending command:", command);
    
    const base64Command = Buffer.from(command).toString('base64');
    await device.writeCharacteristicWithResponseForService(
      ESP32_SERVICE_UUID,
      ESP32_CHARACTERISTIC_UUID,
      base64Command
    );
    
    console.log("✅ LED command sent successfully!");
    
  } catch (error) {
    console.error("LED command error:", error);
  }
}

// Run the test
testPodIds();
