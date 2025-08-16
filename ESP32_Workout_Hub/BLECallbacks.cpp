#include "BLECallbacks.h"
#include <Arduino.h>
#include <esp_now.h>

// External NeoPixel functions defined in the main file
extern void setAllLeds(CRGB color);
extern void blinkLeds(CRGB color, int times, int duration);
extern void displayWorkoutMode(uint8_t mode);

// Implementation of ServerCallbacks methods
void ServerCallbacks::onConnect(BLEServer* pServer) {
  deviceConnected = true;
  Serial.println("BLE client connected!");
  
  // Visual feedback for connection
  blinkLeds(COLOR_GREEN, 2, 100);
}

void ServerCallbacks::onDisconnect(BLEServer* pServer) {
  deviceConnected = false;
  workoutActive = false;
  Serial.println("BLE client disconnected. Restarting advertising...");
  BLEDevice::startAdvertising();
  
  // Visual feedback for disconnection
  blinkLeds(COLOR_RED, 1, 500);
}

// Implementation of CharCallbacks methods
void CharCallbacks::onWrite(BLECharacteristic *pCharacteristic) {
  String value = pCharacteristic->getValue().c_str();
  
  Serial.print("Received command: ");
  Serial.println(value);
  
  if (value.startsWith("start:")) {
    uint8_t type = value.length() > 6 ? value.substring(6).toInt() : 0;
    currentWorkout = type;
    workoutActive = true;
    workoutStart = millis();
    lastLedChange = millis();
    ledState = false;
    setAllLeds(COLOR_OFF);
    
    // Show visual pattern based on workout type
    displayWorkoutMode(type);
    
    // Visual feedback that workout is starting
    blinkLeds(COLOR_BLUE, 3, 200);
    
    Serial.print("Starting workout of type: ");
    Serial.println(type);
    
    // Broadcast to pods
    EspMsg msg = {2, getBatteryLevel(), 0, currentWorkout};
    for (int i = 0; i < podCount; i++) {
      if (pods[i].connected) {
        esp_now_send(pods[i].mac, (uint8_t*)&msg, sizeof(EspMsg));
        Serial.print("Sent start command to pod ");
        Serial.println(i);
      }
    }
  } 
  else if (value == "stop") {
    Serial.println("Stopping workout");
    
    // Visual feedback that workout is stopping
    blinkLeds(COLOR_YELLOW, 2, 250);
    
    // Call stopWorkout - this function needs to be declared elsewhere
    // and it will be called from here
    workoutActive = false;
    setAllLeds(COLOR_OFF);
    
    // Broadcast stop to pods
    EspMsg msg = {3, getBatteryLevel(), 0, currentWorkout};
    for (int i = 0; i < podCount; i++) {
      if (pods[i].connected) {
        esp_now_send(pods[i].mac, (uint8_t*)&msg, sizeof(EspMsg));
        Serial.print("Sent stop command to pod ");
        Serial.println(i);
      }
    }
  }
} 