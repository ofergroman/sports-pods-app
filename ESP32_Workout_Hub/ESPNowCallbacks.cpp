#include "ESPNowCallbacks.h"
#include <Arduino.h>

// External NeoPixel functions defined in the main file
extern void setAllLeds(CRGB color);
extern void blinkLeds(CRGB color, int times, int duration);

// ESP-NOW callbacks implementation
void OnDataSent(const uint8_t *mac_addr, esp_now_send_status_t status) {
  char macStr[18];
  snprintf(macStr, sizeof(macStr), "%02x:%02x:%02x:%02x:%02x:%02x",
           mac_addr[0], mac_addr[1], mac_addr[2], mac_addr[3], mac_addr[4], mac_addr[5]);
  
  Serial.print("ESP-NOW message sent to: ");
  Serial.print(macStr);
  Serial.print(" - Status: ");
  Serial.println(status == ESP_NOW_SEND_SUCCESS ? "Success" : "Failed");
  
  // Quick visual feedback of message send status
  if (status == ESP_NOW_SEND_SUCCESS) {
    leds[0] = COLOR_GREEN;
    FastLED.show();
    delay(10);
    leds[0] = COLOR_OFF;
    FastLED.show();
  } else {
    leds[0] = COLOR_RED;
    FastLED.show();
    delay(10);
    leds[0] = COLOR_OFF;
    FastLED.show();
  }
}

#if ESP_ARDUINO_VERSION_MAJOR >= 2
void OnDataRecv(const esp_now_recv_info_t *recv_info, const uint8_t *data, int len) {
  const uint8_t *mac = recv_info->src_addr;
#else
void OnDataRecv(const uint8_t *mac, const uint8_t *data, int len) {
#endif
  char macStr[18];
  snprintf(macStr, sizeof(macStr), "%02x:%02x:%02x:%02x:%02x:%02x",
           mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
  
  Serial.print("ESP-NOW message received from: ");
  Serial.print(macStr);
  Serial.print(" - Length: ");
  Serial.println(len);
  
  // Quick visual feedback of message received
  leds[1] = COLOR_BLUE;
  FastLED.show();
  delay(10);
  leds[1] = COLOR_OFF;
  FastLED.show();
  
  if (len == sizeof(EspMsg)) {
    EspMsg *msg = (EspMsg*)data;
    
    Serial.print("Message type: ");
    Serial.print(msg->type);
    Serial.print(", Battery: ");
    Serial.print(msg->battery);
    Serial.print("%, Pod ID: ");
    Serial.println(msg->podId);
    
    // Update or add pod
    bool found = false;
    for (int i = 0; i < podCount; i++) {
      if (memcmp(pods[i].mac, mac, 6) == 0) {
        pods[i].battery = msg->battery;
        found = true;
        Serial.print("Updated existing pod at index ");
        Serial.println(i);
        break;
      }
    }
    
    if (!found && podCount < MAX_PODS) {
      memcpy(pods[podCount].mac, mac, 6);
      pods[podCount].connected = true;
      pods[podCount].battery = msg->battery;
      Serial.print("Added new pod at index ");
      Serial.println(podCount);
      
      // Visual feedback for new pod connection
      for (int i = 0; i < 3; i++) {
        leds[podCount+2] = COLOR_PURPLE;  // Use different LEDs for each pod
        FastLED.show();
        delay(100);
        leds[podCount+2] = COLOR_OFF;
        FastLED.show();
        delay(100);
      }
      
      podCount++;
    }
    
    // Handle message
    if (msg->type == 1 && deviceConnected) { // Tap event
      Serial.println("Tap event received, notifying BLE client");
      
      // Visual feedback for tap from a pod
      uint8_t podLed = msg->podId % NUM_LEDS;  // Make sure within range
      leds[podLed] = COLOR_YELLOW;
      FastLED.show();
      delay(50);
      leds[podLed] = COLOR_OFF;
      FastLED.show();
      
      uint8_t tapEvent = 1;
      pCharacteristic->setValue(&tapEvent, 1);
      pCharacteristic->notify();
    }
  }
} 