#include "hardware_config.h"
#include "game_modes.h"
#include "led_control.h"
#include "ble_communication.h"
#include <esp_wifi.h>  // For ESP_MAC_WIFI_STA
#include <esp_system.h> // For esp_read_mac
#include <esp_mac.h> // For ESP_MAC_* constants

// BLE UUIDs - Defined as variables not macros
const char* SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
const char* CHARACTERISTIC_UUID = "beb5483e-36e1-4688-b7f5-ea07361b26a8";
const char* HUB_SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914c"; // For pod-to-hub communication
const char* HUB_CHARACTERISTIC_UUID = "beb5483e-36e1-4688-b7f5-ea07361b26a9"; // For pod-to-hub communication

// Hardware Objects
Adafruit_ADXL345_Unified accel = Adafruit_ADXL345_Unified(12345);
Adafruit_NeoPixel pixels(NUMPIXELS, NEOPIXEL_PIN, NEO_GRB + NEO_KHZ800);
BLEServer* pServer = nullptr;
BLECharacteristic* pCharacteristic = nullptr;
BLECharacteristic* pBatteryCharacteristic = nullptr;
adc_oneshot_unit_handle_t adc1_handle;
bool deviceConnected = false;
bool isHub = true; // Set to true for the hub device, false for satellite pods

// Pod ID is unique for each device in the system
String podId = ""; // Will be initialized with MAC address suffix
int podNumber = 0; // Will be assigned by the hub

void setup() {
  Serial.begin(115200);
  
  // Get a unique ID from MAC address
  uint8_t macAddr[6];
  esp_read_mac(macAddr, ESP_MAC_WIFI_STA);  // Use ESP_MAC_WIFI_STA from esp_mac.h
  podId = String(macAddr[4], HEX) + String(macAddr[5], HEX);
  podId.toUpperCase();
  
  Serial.println("Pod ID: " + podId);
  
  // Initialize I2C
  Wire.begin(SDA_PIN, SCL_PIN);
  
  // Initialize NeoPixel
  initializeLEDs();
  
  // Initialize ADXL345
  if (!accel.begin()) {
    Serial.println("No ADXL345 detected");
    setAllPixelsColor(COLOR_RED);
    delay(2000);
    // Continue without accelerometer
  } else {
    configureAccelerometerForTap();
  }
  
  // Initialize battery monitoring
  initializeBatteryMonitoring();
  
  // Initialize BLE with unique name based on pod ID
  String deviceName = isHub ? "HubPod" + podId : "SatPod" + podId;
  BLEDevice::init(deviceName.c_str());
  
  // Set MTU size
  BLEDevice::setMTU(512);  // Match the mobile app's requested MTU size
  
  // Setup as server for mobile app to connect to
  pServer = BLEDevice::createServer();
  
  // Create service with complete properties for iOS compatibility
  BLEService* pService = pServer->createService(SERVICE_UUID);
  pCharacteristic = pService->createCharacteristic(
    CHARACTERISTIC_UUID,
    BLECharacteristic::PROPERTY_READ |
    BLECharacteristic::PROPERTY_WRITE |
    BLECharacteristic::PROPERTY_NOTIFY |
    BLECharacteristic::PROPERTY_INDICATE
  );
  
  // Add Client Characteristic Configuration Descriptor (CCCD)
  // This is REQUIRED for notifications to work on iOS
  BLEDescriptor* pCCCD = new BLEDescriptor(BLEUUID((uint16_t)0x2902));
  uint8_t initialValue[2] = {0, 0};
  pCCCD->setValue(initialValue, 2);
  pCharacteristic->addDescriptor(pCCCD);
  
  // Add a User Description Descriptor for better device identification
  BLEDescriptor* pUserDescriptor = new BLEDescriptor(BLEUUID((uint16_t)0x2901));
  pUserDescriptor->setValue(isHub ? "HubPod Communication" : "SatPod Communication");
  pCharacteristic->addDescriptor(pUserDescriptor);
  
  // Start service first
  pService->start();
  
  // Setup callbacks after service is started
  setupBLECallbacks();
  
  // If this is a satellite pod, also set up as a client to connect to hub
  if (!isHub) {
    setupPodClient();
  } 
  // If this is a hub, set up to accept connections from satellite pods
  else {
    setupHubServer();
  }
  
  // Configure advertising
  // Set up iOS-compatible advertising with enhanced parameters
  BLEAdvertisementData advData;
  advData.setCompleteServices(BLEUUID(SERVICE_UUID));
  advData.setName(isHub ? "HubPod" + podId : "SatPod" + podId);
  
  BLEAdvertisementData scanResponse;
  scanResponse.setName(isHub ? "HubPod" + podId : "SatPod" + podId);
  scanResponse.setCompleteServices(BLEUUID(SERVICE_UUID));
  
  // Configure advertising with optimal parameters for iOS
  BLEAdvertising* pAdvertising = pServer->getAdvertising();
  pAdvertising->setAdvertisementType(ADV_TYPE_IND); // Connectable undirected advertising
  pAdvertising->setAdvertisementData(advData);
  pAdvertising->setScanResponseData(scanResponse);
  pAdvertising->setScanResponse(true);
  
  // Set advertising interval - not too fast, not too slow (300-500ms)
  pAdvertising->setMinInterval(0x20); // 0x20 * 0.625ms = ~20ms
  pAdvertising->setMaxInterval(0x40); // 0x40 * 0.625ms = ~40ms
  
  // These help with iPhone connection issues
  pAdvertising->setMinPreferred(0x06); 
  pAdvertising->setMaxPreferred(0x12);
  
  pAdvertising->start();

  Serial.println("Device ready, mode: " + String(isHub ? "Hub" : "Satellite"));
  setIdleMode();
  updateLastActivityTime();
}

void loop() {
  // Check if we should enter sleep mode
  if (!isSleeping && !deviceConnected && 
      (millis() - lastActivityTime > SLEEP_TIMEOUT_MINUTES * 60 * 1000)) {
    enterSleepMode();
    return;
  }

  // Check battery status periodically
  if (millis() - lastBatteryCheck >= BATTERY_CHECK_INTERVAL) {
    checkBatteryStatus();
  }

  // Special handling for hub vs satellite
  if (isHub) {
    handleHubOperations();
  } else {
    handleSatelliteOperations();
  }

  // Game state handling
  switch (currentMode) {
    case MODE_REACTION_TIME:
      handleReactionTimeGame();
      break;
    case MODE_MULTI_POD_REACTION:
      handleMultiPodReactionGame();
      break;
    case MODE_IDLE:
    default:
      handleIdleMode();
      break;
  }
}

void handleHubOperations() {
  // Check for incoming messages from pods
  // This assumes a mechanism to receive messages from pods via BLE
  // In a real implementation, this might be handled via callbacks or a queue
  // For now, we'll simulate checking for pod messages
  
  // Placeholder for checking pod messages (actual implementation depends on BLE setup)
  // If there are messages from pods, process them
  // Pseudo-code: Process each pod message
  // String podMessage = getPodMessage();
  // handlePodIncomingMessage(podMessage);
  // For now, this is handled in ble_communication.cpp callbacks
  
  // Manage connected pods (example: check connection status periodically)
  static unsigned long lastPodCheck = 0;
  const unsigned long POD_CHECK_INTERVAL = 5000; // Check every 5 seconds
  if (millis() - lastPodCheck >= POD_CHECK_INTERVAL) {
    Serial.print("Number of connected pods: ");
    Serial.println(connectedPods.size());
    
    // Send status update to mobile app if connected
    if (deviceConnected) {
      StaticJsonDocument<200> doc;
      doc["type"] = "hub_status";
      doc["connected_pods"] = connectedPods.size();
      String jsonString;
      serializeJson(doc, jsonString);
      pCharacteristic->setValue(jsonString.c_str());
      pCharacteristic->notify();
      lastNotificationTime = millis();
      Serial.println("Sent hub status to mobile app");
    }
    lastPodCheck = millis();
  }
  
  // Additional hub logic can be added here as needed
  // For example, sending game commands or updates to pods
  // This is already handled in game_modes.cpp for specific game logic
}

void handleSatelliteOperations() {
  // If not connected to hub, try to connect periodically
  static unsigned long lastHubConnectionAttempt = 0;
  if (!hubConnected && millis() - lastHubConnectionAttempt > HUB_CONNECTION_ATTEMPT_INTERVAL) {
    connectToHub();
    lastHubConnectionAttempt = millis();
  }
  
  // Handle any pending messages to send to hub
  sendPendingUpdatesToHub();
}