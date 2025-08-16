#ifndef BLE_COMMUNICATION_H
#define BLE_COMMUNICATION_H

#include "hardware_config.h"
#include <ArduinoJson.h>
#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEServer.h>
#include <Arduino.h>
#include <vector>
#include <map>
#include "game_modes.h"

// External UUID references
extern const char* SERVICE_UUID;
extern const char* CHARACTERISTIC_UUID;
extern const char* HUB_SERVICE_UUID;
extern const char* HUB_CHARACTERISTIC_UUID;

// External variables
extern bool deviceConnected;
extern bool isHub;
extern String podId;
extern int podNumber;
extern GameMode currentMode;

// Shared BLE resources
extern BLEServer* pServer;
extern BLECharacteristic* pCharacteristic;

// BLE Communication Functions
void setupBLECallbacks();
void handleBLEMessage(String message);
void sendGameStatus(const char* status, int round = 0, unsigned long reaction_time = 0);
void sendHealthCheck();

// Function declarations
void setupBLE();
void initializeBLE();
void setupHubServer();
void setupPodClient();
void connectToHub();
void setupBLECallbacks();
void sendPodStatusToHub(const char* message, int rssi);
void sendPendingUpdatesToHub();
void handlePodIncomingMessage(std::string value);
void broadcastGameCommand(const char* command, int mode, int targetPod = -1);
void handlePodTapped(int podNumber, unsigned long reactionTime);
// Helper for iOS-compatible BLE notifications
void sendNotification(BLECharacteristic* characteristic, bool checkConnected = true);
void setupNextRound();
void checkPodStatus();

// Hub-Pod Communication Functions
void registerWithHub();
void sendPodStatusToHub(const char* status, int gameData = 0);
void handleHubMessage(uint8_t* pData, size_t length);
void handleHubIncomingMessage(std::string value);
void syncGameState();
void cleanupDisconnectedPods();
bool isPodConnected(String podAddress);
void assignPodNumber(String podAddress, int number);

// BLE Callback Classes
class ServerCallbacks: public BLEServerCallbacks {
  void onConnect(BLEServer* pServer);
  void onDisconnect(BLEServer* pServer);
};

class CharacteristicCallbacks : public BLECharacteristicCallbacks {
public:
  void onWrite(BLECharacteristic* pCharacteristic);
  void onRead(BLECharacteristic* pCharacteristic);
  // Add notification handlers for iOS compatibility
  void onNotify(BLECharacteristic* pCharacteristic) {
    Serial.println("Notification sent to client");
  }
  void onStatus(BLECharacteristic* pCharacteristic, Status status, uint32_t code) {
    Serial.print("Status changed: ");
    Serial.print(status);
    Serial.print(", code: ");
    Serial.println(code);
  }
};

// Additional callback class declarations for pod communication
class HubConnectionCallbacks;
class HubScanCallbacks;
class PodServerCallbacks;
class PodCharacteristicCallbacks;

#endif // BLE_COMMUNICATION_H