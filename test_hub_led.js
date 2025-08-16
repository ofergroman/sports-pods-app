const { BleManager } = require('react-native-ble-plx');

// Test script to send LED command to hub and verify tap detection during workout

const ESP32_SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
const ESP32_CHARACTERISTIC_UUID = "beb5483e-36e1-4688-b7f5-ea07361b26a8";

async function testHubLedAndTap() {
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
      
      connectAndTestLed(bleManager, device);
    }
  });
}

async function connectAndTestLed(bleManager, device) {
  try {
    console.log("🔗 Connecting to hub...");
    const connectedDevice = await bleManager.connectToDevice(device.id);
    
    console.log("📡 Discovering services...");
    await connectedDevice.discoverAllServicesAndCharacteristics();
    
    console.log("💡 Sending LED command (Red for 10 seconds)...");
    
    // Send LED command: LED:0:255:0:0:10000 (target hub, red light, 10 seconds)
    const base64Command = Buffer.from("LED:0:255:0:0:10000").toString('base64');
    await connectedDevice.writeCharacteristicWithResponseForService(
      ESP32_SERVICE_UUID,
      ESP32_CHARACTERISTIC_UUID,
      base64Command
    );
    
    console.log("🔴 Hub should now show RED LED for 10 seconds");
    console.log("👆 Try tapping the hub now - you should see white LED feedback!");
    console.log("⏰ After 10 seconds, tap detection will be disabled again");
    
    // Monitor for responses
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
        }
      }
    );
    
    // Keep connection alive for testing
    setTimeout(() => {
      console.log("🔌 Disconnecting...");
      bleManager.cancelDeviceConnection(device.id);
      process.exit(0);
    }, 15000);
    
  } catch (error) {
    console.error("❌ Error:", error);
  }
}

// Run the test
testHubLedAndTap();
