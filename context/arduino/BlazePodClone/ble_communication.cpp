#include "ble_communication.h"
#include "game_modes.h"
#include "led_control.h"

// Forward declaration for command handler
void handleAppCommand(std::string value);

// External UUID references
extern const char* SERVICE_UUID;
extern const char* CHARACTERISTIC_UUID;
extern const char* HUB_SERVICE_UUID;
extern const char* HUB_CHARACTERISTIC_UUID;

// Initialize global variables
bool hubConnected = false;
BLEClient* pHubClient = nullptr;
BLERemoteCharacteristic* pHubRemoteCharacteristic = nullptr;
std::vector<String> connectedPods;
std::map<String, std::string> podStatusMap;
bool mtuNegotiated = false;
unsigned long connectTime = 0;
unsigned long connectionStabilizationTime = 0;

// New variables for hub-pod communication
// These are already defined in BlazePodClone.ino, so we use extern here
extern BLEServer* pServer;
extern BLECharacteristic* pCharacteristic;
BLEService* pService = nullptr;
std::map<std::string, int> podNumbers;
std::map<std::string, bool> podConnections;

// Class implementations for callback classes

// Implementation for ServerCallbacks (Handles connection events from the phone app)
void ServerCallbacks::onConnect(BLEServer* pServer) {
    Serial.println("App Client Connected");
    deviceConnected = true;
    updateLastActivityTime(); // Reset timer on connect
}

void ServerCallbacks::onDisconnect(BLEServer* pServer) {
    Serial.println("App Client Disconnected");
    deviceConnected = false;
    updateLastActivityTime(); // Reset timer on disconnect
    pServer->getAdvertising()->start(); // Restart advertising
}

// Implementation for CharacteristicCallbacks (Handles read/write events from the phone app)
void CharacteristicCallbacks::onWrite(BLECharacteristic* pCharacteristic) {
    Serial.println("App Characteristic Written");
    updateLastActivityTime(); // Reset timer on write
    
    std::string value = std::string(pCharacteristic->getValue().c_str());
    Serial.print("Received Value: ");
    Serial.println(value.c_str());
    
    // Ensure handleAppCommand function exists and processes the command
    handleAppCommand(value); 
}

void CharacteristicCallbacks::onRead(BLECharacteristic* pCharacteristic) {
     Serial.println("App Characteristic Read Request");
     updateLastActivityTime(); // Reset timer on read
     // Optionally set a value to be read, e.g., current status or pod ID
     // Example: pCharacteristic->setValue(podId.c_str()); 
}

// BLE Client callbacks for pod-to-hub communication
class HubConnectionCallbacks : public BLEClientCallbacks {
  void onConnect(BLEClient* pClient) {
    hubConnected = true;
    Serial.println("Connected to hub");
    setAllPixelsColor(COLOR_GREEN);
    delay(200);
    setAllPixelsColor(COLOR_OFF);
    updateLastActivityTime(); // Also update activity when connecting to hub
  }

  void onDisconnect(BLEClient* pClient) {
    hubConnected = false;
    Serial.println("Disconnected from hub");
    setAllPixelsColor(COLOR_RED);
    delay(200);
    setAllPixelsColor(COLOR_OFF);
    updateLastActivityTime(); // Also update activity on hub disconnect
  }
};

// Class for scanning for hub devices
class HubScanCallbacks: public BLEAdvertisedDeviceCallbacks {
  void onResult(BLEAdvertisedDevice advertisedDevice) {
    // Check if the device is a hub
    if (advertisedDevice.haveName() && advertisedDevice.getName().indexOf("HubPod") >= 0) {
      Serial.print("Found hub device: ");
      Serial.println(advertisedDevice.toString().c_str());
      
      // Stop scanning
      BLEDevice::getScan()->stop();
      
      // Connect to hub
      pHubClient = BLEDevice::createClient();
      pHubClient->setClientCallbacks(new HubConnectionCallbacks());
      
      // Connect to the hub
      if (pHubClient->connect(&advertisedDevice)) {
        // Get hub service
        BLERemoteService* pRemoteService = pHubClient->getService(HUB_SERVICE_UUID);
        if (pRemoteService == nullptr) {
          Serial.println("Failed to find hub service");
          pHubClient->disconnect();
          return;
        }
        
        // Get hub characteristic
        pHubRemoteCharacteristic = pRemoteService->getCharacteristic(HUB_CHARACTERISTIC_UUID);
        if (pHubRemoteCharacteristic == nullptr) {
          Serial.println("Failed to find hub characteristic");
          pHubClient->disconnect();
          return;
        }
        
        // Register for notifications
        if(pHubRemoteCharacteristic->canNotify()) {
          pHubRemoteCharacteristic->registerForNotify([](
            BLERemoteCharacteristic* pBLERemoteCharacteristic,
            uint8_t* pData,
            size_t length,
            bool isNotify) {
              handleHubMessage(pData, length);
          });
        }
        
        // Send registration message to hub
        registerWithHub();
      } else {
        Serial.println("Failed to connect to hub");
      }
    }
  }
};

// Completely redefine setupBLECallbacks to be super simple
void setupBLECallbacks() {
  // Use regular callbacks for both hub and satellite
  pServer->setCallbacks(new ServerCallbacks());
  
  // Simple characteristic callbacks
  pCharacteristic->setCallbacks(new CharacteristicCallbacks());
}

void setupHubServer() {
  Serial.println("Setting up BLE Hub Server");
  // Create a BLE server
  ServerCallbacks* serverCallbacks = new ServerCallbacks();
  pServer = BLEDevice::createServer();
  pServer->setCallbacks(serverCallbacks);
  
  // Create the hub service with EXACT UUID expected by mobile app
  pService = pServer->createService(BLEUUID(SERVICE_UUID));
  
  // Create hub characteristic with extended MTU for better compatibility
  pCharacteristic = pService->createCharacteristic(
    BLEUUID(CHARACTERISTIC_UUID),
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
  
  // Add a User Description Descriptor (0x2901) for better device identification
  BLEDescriptor* pUserDescriptor = new BLEDescriptor(BLEUUID((uint16_t)0x2901));
  pUserDescriptor->setValue("BlazePodClone Hub");
  pCharacteristic->addDescriptor(pUserDescriptor);
  
  // Set callback for receiving data
  CharacteristicCallbacks* charCallbacks = new CharacteristicCallbacks();
  pCharacteristic->setCallbacks(charCallbacks);
  
  // Start the service
  pService->start();
  
  // Create a separate scan response characteristic and packet
  // This helps with iOS compatibility
  BLEAdvertisementData scanResponse;
  scanResponse.setName("HubPod" + podId);
  scanResponse.setCompleteServices(BLEUUID(SERVICE_UUID));
  
  // Configure advertising with optimal parameters for iOS
  BLEAdvertising *hubAdvertising = BLEDevice::getAdvertising();
  hubAdvertising->setAdvertisementType(ADV_TYPE_IND); // Connectable undirected advertising
  hubAdvertising->addServiceUUID(BLEUUID(SERVICE_UUID));
  hubAdvertising->setScanResponseData(scanResponse);
  hubAdvertising->setScanResponse(true);
  
  // Set advertising interval - not too fast, not too slow (300-500ms)
  hubAdvertising->setMinInterval(0x20); // 0x20 * 0.625ms = ~20ms
  hubAdvertising->setMaxInterval(0x40); // 0x40 * 0.625ms = ~40ms
  
  // BLE stack parameters for iOS compatibility
  hubAdvertising->setMinPreferred(0x06); // 0x00 = minimum
  hubAdvertising->setMaxPreferred(0x12); // 0x12 = maximum
  
  BLEDevice::startAdvertising();
  Serial.println("Hub Server is ready, UUID: " + String(SERVICE_UUID));
}

void setupPodClient() {
  Serial.println("Setting up BLE Pod Client");
  // Create client for connecting to hub
  pHubClient = BLEDevice::createClient();
  HubConnectionCallbacks* connectionCallbacks = new HubConnectionCallbacks();
  pHubClient->setClientCallbacks(connectionCallbacks);
  
  // Set up scan callbacks to find hub
  HubScanCallbacks* scanCallbacks = new HubScanCallbacks();
  BLEScan* pBLEScan = BLEDevice::getScan();
  pBLEScan->setAdvertisedDeviceCallbacks(scanCallbacks);
  pBLEScan->setInterval(1349);
  pBLEScan->setWindow(449);
  pBLEScan->setActiveScan(true);
  pBLEScan->start(5, false);
  
  Serial.println("Pod Client setup complete");
}

void connectToHub() {
  if (hubConnected) {
    Serial.println("Already connected to hub");
    return;
  }
  
  Serial.println("Attempting to connect to hub");
  BLEScan* pBLEScan = BLEDevice::getScan();
  pBLEScan->start(5, false);
}

void registerWithHub() {
  // Already handled in HubConnectionCallbacks::onConnect
  Serial.println("Called registerWithHub");
}

void sendPodStatusToHub(const char* status, int gameData) {
  if (!hubConnected || !pHubRemoteCharacteristic) {
    Serial.println("Hub not connected, can't send status");
    return;
  }
  
  String message = String(status);
  if (gameData > 0) {
    message += " Data:" + String(gameData);
  }
  
  Serial.print("Sending to hub: ");
  Serial.println(message);
  pHubRemoteCharacteristic->writeValue(message.c_str(), message.length());
}

void sendPendingUpdatesToHub() {
  // Process any pending updates that need to be sent to the hub
  Serial.println("Checking for pending updates to send to hub");
}

void handleHubMessage(uint8_t* pData, size_t length) {
  // Process messages from the hub
  std::string value(reinterpret_cast<char*>(pData), length);
  handleHubIncomingMessage(value);
}

void handleHubIncomingMessage(std::string value) {
  Serial.print("Received from hub: ");
  Serial.println(value.c_str());
  
  // Process hub command
  String message = String(value.c_str());
  
  if (message.indexOf("START_GAME") >= 0) {
    Serial.println("Hub commanded to start game");
    // Handle game start
  } else if (message.indexOf("STOP_GAME") >= 0) {
    Serial.println("Hub commanded to stop game");
    // Handle game stop
  }
}

void handlePodIncomingMessage(std::string value) {
  Serial.print("Received from pod: ");
  Serial.println(value.c_str());
  
  // Process pod message
  String message = String(value.c_str());
  String podId = "";
  
  if (message.indexOf("POD_TAPPED") >= 0) {
    Serial.println("Pod tapped notification");
    // Extract pod number and reaction time
    int podStart = message.indexOf("Number:") + 7;
    int podEnd = message.indexOf(" ", podStart);
    int timeStart = message.indexOf("Time:") + 5;
    int podNumber = message.substring(podStart, podEnd).toInt();
    unsigned long reactionTime = message.substring(timeStart).toInt();
    
    // Update game state
    if (currentMode == MODE_MULTI_POD_REACTION && podNumber == activePodNumber && waitingForTap) {
      Serial.println("Valid tap on active pod " + String(podNumber) + ", reaction time: " + String(reactionTime));
      roundsCompleted++;
      waitingForTap = false;
      
      // Notify mobile app
      if (deviceConnected) {
        StaticJsonDocument<200> doc;
        doc["type"] = "game_status";
        doc["status"] = "round_complete";
        doc["round"] = roundsCompleted;
        doc["pod"] = podNumber;
        doc["reaction_time"] = reactionTime;
        String jsonString;
        serializeJson(doc, jsonString);
        pCharacteristic->setValue(jsonString.c_str());
        pCharacteristic->notify();
        lastNotificationTime = millis();
      }
      
      // Move to next pod in sequence if rounds not complete
      if (roundsCompleted < totalRounds) {
        sequenceIndex++;
        if (sequenceIndex < sequenceLength) {
          activePodNumber = sequence[sequenceIndex];
          broadcastGameCommand("set_target", MODE_MULTI_POD_REACTION, activePodNumber);
          Serial.println("Next target: Pod " + String(activePodNumber));
          waitingForTap = true;
          stimulusTime = millis();
        }
      } else {
        // End game if all rounds are complete
        endMultiPodGame();
      }
    } else {
      Serial.println("Invalid tap or not waiting for tap on pod " + String(podNumber));
    }
  } else if (message.indexOf("POD_STATUS") >= 0) {
    Serial.println("Pod status update");
    // Update pod status in the map
    // Extract pod ID and status if needed
  }
}

void broadcastGameCommand(const char* command, int mode, int targetPod) {
  if (!isHub) {
    Serial.println("Only hub can broadcast commands");
    return;
  }
  
  // Create JSON document for the command
  DynamicJsonDocument commandDoc(256);
  commandDoc["command"] = command;
  commandDoc["mode"] = mode;
  
  if (targetPod >= 0) {
    commandDoc["target_pod"] = targetPod;
  }
  
  // Serialize the JSON document to a string
  String message;
  serializeJson(commandDoc, message);
  
  // If we're a hub, send to all connected pods
  if (isHub) {
    Serial.print("Broadcasting command to all pods: ");
    Serial.println(message);
    // Broadcast to all pods via BLE notify
    if (deviceConnected) {
      pCharacteristic->setValue(message.c_str());
      // Use standard notify for now until sendNotification helper is properly implemented
      pCharacteristic->notify();
      lastNotificationTime = millis();
    }
  }
}

void handlePodTapped(int podNumber, unsigned long reactionTime) {
  Serial.print("Pod ");
  Serial.print(podNumber);
  Serial.print(" tapped with reaction time: ");
  Serial.println(reactionTime);
  
  if (isHub) {
    // If this is the hub, update game state
    if (currentMode == MODE_MULTI_POD_REACTION && podNumber == activePodNumber && waitingForTap) {
      roundsCompleted++;
      waitingForTap = false;
      
      // Notify mobile app
      if (deviceConnected) {
        StaticJsonDocument<200> doc;
        doc["type"] = "game_status";
        doc["status"] = "round_complete";
        doc["round"] = roundsCompleted;
        doc["pod"] = podNumber;
        doc["reaction_time"] = reactionTime;
        String jsonString;
        serializeJson(doc, jsonString);
        pCharacteristic->setValue(jsonString.c_str());
        sendNotification(pCharacteristic);
        lastNotificationTime = millis();
      }
      
      // Move to next pod in sequence if rounds not complete
      if (roundsCompleted < totalRounds) {
        sequenceIndex++;
        if (sequenceIndex < sequenceLength) {
          activePodNumber = sequence[sequenceIndex];
          broadcastGameCommand("set_target", MODE_MULTI_POD_REACTION, activePodNumber);
          Serial.println("Next target: Pod " + String(activePodNumber));
          waitingForTap = true;
          stimulusTime = millis();
        }
      } else {
        // End game if all rounds are complete
        endMultiPodGame();
      }
    } else {
      Serial.println("Invalid tap or not waiting for tap on pod " + String(podNumber));
    }
  } else {
    // If this is a pod, send the tap to hub
    String tapMessage = "POD_TAPPED Number:" + String(podNumber) + " Time:" + String(reactionTime);
    sendPodStatusToHub(tapMessage.c_str(), 0);
  }
}

void handleAppCommand(std::string value) {
  Serial.print("Handling App Command: ");
  Serial.println(value.c_str());
  
  // Example parsing (adapt to your command format):
  String command = String(value.c_str());
  if (command.startsWith("START_GAME")) {
    // Extract mode if provided
    int mode = MODE_REACTION_TIME; // Default mode
    if (command.indexOf("Mode:") > 0) {
      int modeStart = command.indexOf("Mode:") + 5;
      mode = command.substring(modeStart).toInt();
    }
    
    if (mode == MODE_REACTION_TIME) {
      startReactionTimeGame();
      Serial.println("-> Start single pod reaction game command received");
    } else if (mode == MODE_MULTI_POD_REACTION) {
      startMultiPodReactionGame();
      Serial.println("-> Start multi-pod reaction game command received");
    }
  } else if (command.startsWith("SET_COLOR")) {
    // Extract color parameters if needed
    // For now, just log
    Serial.println("-> Set color command received");
  } else {
    Serial.println("-> Unknown command");
  }
  
  // Always update activity time when a command is processed
  updateLastActivityTime(); 
}