#include <Wire.h>
#include <Adafruit_ADXL345_U.h>
#include <Adafruit_Sensor.h>
#include <WiFi.h>
#include <esp_now.h>

#include "Constants.h"
#include "ESPNowCallbacks.h"

// Pin definitions
#define SDA_PIN D4
#define SCL_PIN D5
#define LED_PIN D9
#define BATTERY_PIN 34
#define POD_ID 1  // Change for each pod

// Hub MAC Address - REPLACE WITH YOUR HUB MAC ADDRESS
uint8_t hubMac[] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

// ESP-NOW message structure (optimized)
typedef struct __attribute__((packed)) {
  uint8_t type; // 0=status, 1=tap, 2=start, 3=stop
  uint8_t battery;
  uint8_t podId;
  uint8_t workout;
} EspMsg;

// Global variables
Adafruit_ADXL345_Unified accel = Adafruit_ADXL345_Unified(12345);
bool workoutActive = false;
uint8_t batteryLevel = 0;
uint8_t currentWorkout = 0;
float baselineX = 0, baselineY = 0, baselineZ = 0;
unsigned long workoutStart = 0, lastLedChange = 0, lastTapTime = 0, lastBatteryCheck = 0;
bool ledState = false;

// Constants
const float TAP_THRESHOLD = 2.5;
const unsigned long 
  WORKOUT_DURATION = 60000,
  LED_ON_DURATION = 2000,
  LED_OFF_DURATION = 3000,
  BATTERY_INTERVAL = 30000,
  TAP_DEBOUNCE = 250;

// Function declarations
int getBatteryLevel();
void sendTapEvent();
void sendStatusUpdate();

// ESP-NOW callback functions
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

int getBatteryLevel() {
  int val = analogRead(BATTERY_PIN);
  return constrain(map(val, 2000, 2800, 0, 100), 0, 100);
}

void sendTapEvent() {
  EspMsg msg = {1, batteryLevel, POD_ID, currentWorkout};
  esp_now_send(hubMac, (uint8_t*)&msg, sizeof(EspMsg));
}

void sendStatusUpdate() {
  EspMsg msg = {0, batteryLevel, POD_ID, currentWorkout};
  esp_now_send(hubMac, (uint8_t*)&msg, sizeof(EspMsg));
}

void setup() {
  Serial.begin(115200);
  
  // Initialize GPIO
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);
  
  // Initialize WiFi for ESP-NOW
  WiFi.mode(WIFI_STA);
  Serial.println("Pod MAC: " + WiFi.macAddress());
  
  // Initialize ESP-NOW
  if (esp_now_init() != ESP_OK) {
    Serial.println("ESP-NOW init failed");
    return;
  }
  
  // Register callbacks
  esp_now_register_send_cb(OnDataSent);
#if ESP_ARDUINO_VERSION_MAJOR >= 2
  esp_now_register_recv_cb(OnDataRecv);
#else
  esp_now_register_recv_cb(OnDataRecv);
#endif
  
  // Register hub as peer
  esp_now_peer_info_t peerInfo;
  memcpy(peerInfo.peer_addr, hubMac, 6);
  peerInfo.channel = 0;  
  peerInfo.encrypt = false;
  
  if (esp_now_add_peer(&peerInfo) != ESP_OK) {
    Serial.println("Failed to add hub");
    return;
  }
  
  // Initialize I2C and ADXL345
  Wire.begin(SDA_PIN, SCL_PIN);
  if (accel.begin()) {
    accel.setRange(ADXL345_RANGE_16_G);
    sensors_event_t event;
    accel.getEvent(&event);
    baselineX = event.acceleration.x;
    baselineY = event.acceleration.y;
    baselineZ = event.acceleration.z;
  } else {
    Serial.println("ADXL345 not found");
    while (1) delay(100);
  }
  
  // Get battery level and send initial status
  batteryLevel = getBatteryLevel();
  sendStatusUpdate();
  
  Serial.println("Ready");
}

void loop() {
  // Handle workout logic
  if (workoutActive) {
    unsigned long now = millis();
    
    // Check if workout ended
    if (now - workoutStart >= WORKOUT_DURATION) {
      workoutActive = false;
      digitalWrite(LED_PIN, LOW);
    } else {
      // Handle LED timing
      if (ledState && now - lastLedChange >= LED_ON_DURATION) {
        ledState = false;
        digitalWrite(LED_PIN, LOW);
        lastLedChange = now;
      } else if (!ledState && now - lastLedChange >= LED_OFF_DURATION) {
        ledState = true;
        digitalWrite(LED_PIN, HIGH);
        lastLedChange = now;
      }
    }
  }
  
  // Read accelerometer and detect taps
  sensors_event_t event;
  accel.getEvent(&event);
  
  float dx = abs(event.acceleration.x - baselineX);
  float dy = abs(event.acceleration.y - baselineY);
  float dz = abs(event.acceleration.z - baselineZ);
  
  unsigned long now = millis();
  
  // Detect tap
  if ((dx > TAP_THRESHOLD || dy > TAP_THRESHOLD || dz > TAP_THRESHOLD) && 
      (now - lastTapTime >= TAP_DEBOUNCE)) {
    sendTapEvent();
    
    // Blink LED for feedback
    digitalWrite(LED_PIN, HIGH);
    delay(50);
    digitalWrite(LED_PIN, LOW);
    
    lastTapTime = now;
  }
  
  // Check battery periodically
  if (now - lastBatteryCheck >= BATTERY_INTERVAL) {
    batteryLevel = getBatteryLevel();
    sendStatusUpdate();
    lastBatteryCheck = now;
  }
  
  delay(10);
} 