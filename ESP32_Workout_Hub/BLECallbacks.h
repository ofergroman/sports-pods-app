#ifndef BLE_CALLBACKS_H
#define BLE_CALLBACKS_H

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <esp_now.h>
#include "Constants.h"

// Forward declarations
extern bool deviceConnected;
extern bool workoutActive;
extern uint8_t currentWorkout;
extern unsigned long workoutStart, lastLedChange;
extern bool ledState;
extern uint8_t podCount;
extern PodInfo pods[];
int getBatteryLevel();

// BLE Server Callbacks
class ServerCallbacks: public BLEServerCallbacks {
    void onConnect(BLEServer* pServer);
    void onDisconnect(BLEServer* pServer);
};

// BLE Characteristic Callbacks
class CharCallbacks: public BLECharacteristicCallbacks {
    void onWrite(BLECharacteristic *pCharacteristic);
};

#endif // BLE_CALLBACKS_H 