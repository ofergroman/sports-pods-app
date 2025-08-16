#include "ESPNowCallbacks.h"
#include <Arduino.h>
#include <esp_now.h>

// External variables
extern uint8_t batteryLevel;
extern uint8_t hubMac[];

// ESP-NOW callbacks implementation
void OnDataSent(const uint8_t *mac_addr, esp_now_send_status_t status) {
  // Empty to save space
}

#if ESP_ARDUINO_VERSION_MAJOR >= 2
void OnDataRecv(const esp_now_recv_info_t *recv_info, const uint8_t *data, int len) {
  const uint8_t *mac = recv_info->src_addr;
#else
void OnDataRecv(const uint8_t *mac, const uint8_t *data, int len) {
#endif
  if (len == sizeof(EspMsg)) {
    EspMsg *msg = (EspMsg*)data;
    
    switch (msg->type) {
      case 2: // Start workout
        workoutActive = true;
        workoutStart = millis();
        lastLedChange = millis();
        ledState = false;
        digitalWrite(LED_PIN, LOW);
        currentWorkout = msg->workout;
        break;
      
      case 3: // Stop workout
        workoutActive = false;
        digitalWrite(LED_PIN, LOW);
        break;
    }
  }
}

// Send tap event to hub
void sendTapEvent() {
  EspMsg msg = {1, batteryLevel, POD_ID, currentWorkout};
  esp_now_send(hubMac, (uint8_t*)&msg, sizeof(EspMsg));
}

// Send status update to hub
void sendStatusUpdate() {
  EspMsg msg = {0, batteryLevel, POD_ID, currentWorkout};
  esp_now_send(hubMac, (uint8_t*)&msg, sizeof(EspMsg));
} 