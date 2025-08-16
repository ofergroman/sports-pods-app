#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <esp_now.h>
#include <WiFi.h>
#include <Wire.h>
#include <Adafruit_ADXL345_U.h>
#include <Adafruit_Sensor.h>

#include "Constants.h"
#include "BLECallbacks.h"
#include "ESPNowCallbacks.h"

// UUIDs
const char* SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
const char* CHARACTERISTIC_UUID = "beb5483e-36e1-4688-b7f5-ea07361b26a8";

// Pin definitions
#define SDA_PIN D4
#define SCL_PIN D5
#define LED_PIN D9
#define BATTERY_PIN 34
#define MAX_PODS 5 // Reduced from 10 to save memory

// ESP-NOW message structure (optimized)
typedef struct __attribute__((packed)) {
  uint8_t type; // 0=status, 1=tap, 2=start, 3=stop
  uint8_t battery;
  uint8_t podId;
  uint8_t workout;
} EspMsg;

// Pod info (optimized)
typedef struct __attribute__((packed)) {
  uint8_t mac[6];
  uint8_t battery;
  bool connected;
} PodInfo;

// Global variables
PodInfo pods[MAX_PODS];
uint8_t podCount = 0;
Adafruit_ADXL345_Unified accel = Adafruit_ADXL345_Unified(12345);
BLEServer* pServer = NULL;
BLECharacteristic* pCharacteristic = NULL;
bool deviceConnected = false;
bool workoutActive = false;
uint8_t currentWorkout = 0;
float baselineX = 0, baselineY = 0, baselineZ = 0;
unsigned long workoutStart = 0, lastLedChange = 0, lastTapTime = 0, lastBatteryCheck = 0;
bool ledState = false;
uint8_t batteryLevel = 0;

// Constants
const float TAP_THRESHOLD = 2.5;
const unsigned long 
  WORKOUT_DURATION = 60000,
  LED_ON_DURATION = 2000,
  LED_OFF_DURATION = 3000,
  BATTERY_INTERVAL = 10000,
  TAP_DEBOUNCE = 250;

// Function declarations
int getBatteryLevel();
void stopWorkout();

// BLE Callbacks
class ServerCallbacks: public BLEServerCallbacks {
    void onConnect(BLEServer* pServer) {
      deviceConnected = true;
    }
    void onDisconnect(BLEServer* pServer) {
      deviceConnected = false;
      workoutActive = false;
      BLEDevice::startAdvertising();
    }
};

class CharCallbacks: public BLECharacteristicCallbacks {
    void onWrite(BLECharacteristic *pCharacteristic) {
      String value = pCharacteristic->getValue().c_str();
      
      if (value.startsWith("start:")) {
        uint8_t type = value.length() > 6 ? value.substring(6).toInt() : 0;
        currentWorkout = type;
        workoutActive = true;
        workoutStart = millis();
        lastLedChange = millis();
        ledState = false;
        digitalWrite(LED_PIN, LOW);
        
        // Broadcast to pods
        EspMsg msg = {2, getBatteryLevel(), 0, currentWorkout};
        for (int i = 0; i < podCount; i++) {
          if (pods[i].connected) {
            esp_now_send(pods[i].mac, (uint8_t*)&msg, sizeof(EspMsg));
          }
        }
      } 
      else if (value == "stop") {
        stopWorkout();
      }
    }
};

// ESP-NOW callbacks
void OnDataSent(const uint8_t *mac_addr, esp_now_send_status_t status) {
  // Empty to save space - removed debug prints
}

#if ESP_ARDUINO_VERSION_MAJOR >= 2
void OnDataRecv(const esp_now_recv_info_t *recv_info, const uint8_t *data, int len) {
  const uint8_t *mac = recv_info->src_addr;
#else
void OnDataRecv(const uint8_t *mac, const uint8_t *data, int len) {
#endif
  if (len == sizeof(EspMsg)) {
    EspMsg *msg = (EspMsg*)data;
    
    // Update or add pod
    bool found = false;
    for (int i = 0; i < podCount; i++) {
      if (memcmp(pods[i].mac, mac, 6) == 0) {
        pods[i].battery = msg->battery;
        found = true;
        break;
      }
    }
    
    if (!found && podCount < MAX_PODS) {
      memcpy(pods[podCount].mac, mac, 6);
      pods[podCount].connected = true;
      pods[podCount].battery = msg->battery;
      podCount++;
    }
    
    // Handle message
    if (msg->type == 1 && deviceConnected) { // Tap event
      uint8_t tapEvent = 1;
      pCharacteristic->setValue(&tapEvent, 1);
      pCharacteristic->notify();
    }
  }
}

int getBatteryLevel() {
  int val = analogRead(BATTERY_PIN);
  return constrain(map(val, 2000, 2800, 0, 100), 0, 100);
}

void stopWorkout() {
  if (workoutActive) {
    workoutActive = false;
    digitalWrite(LED_PIN, LOW);
    
    // Broadcast stop to pods
    EspMsg msg = {3, getBatteryLevel(), 0, currentWorkout};
    for (int i = 0; i < podCount; i++) {
      if (pods[i].connected) {
        esp_now_send(pods[i].mac, (uint8_t*)&msg, sizeof(EspMsg));
      }
    }
  }
}

void setup() {
  Serial.begin(115200);
  
  // Initialize GPIO
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);
  
  // Initialize WiFi for ESP-NOW
  WiFi.mode(WIFI_STA);
  Serial.println("MAC: " + WiFi.macAddress());
  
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
  
  // Initialize I2C and ADXL345
  Wire.begin(SDA_PIN, SCL_PIN);
  if (accel.begin()) {
    accel.setRange(ADXL345_RANGE_16_G);
    sensors_event_t event;
    accel.getEvent(&event);
    baselineX = event.acceleration.x;
    baselineY = event.acceleration.y;
    baselineZ = event.acceleration.z;
  }
  
  // Setup BLE
  BLEDevice::init("ESP32 Hub");
  if (!BLEDevice::getInitialized()) {
    Serial.println("BLE initialization failed");
    return;
  }
  Serial.println("BLE initialized successfully");
  Serial.println("BLE device name set to: ESP32 Hub");
  
  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new ServerCallbacks());
  
  BLEService *pService = pServer->createService(SERVICE_UUID);
  pCharacteristic = pService->createCharacteristic(
    CHARACTERISTIC_UUID,
    BLECharacteristic::PROPERTY_READ | 
    BLECharacteristic::PROPERTY_WRITE | 
    BLECharacteristic::PROPERTY_NOTIFY | 
    BLECharacteristic::PROPERTY_INDICATE
  );
  pCharacteristic->setCallbacks(new CharCallbacks());
  pCharacteristic->addDescriptor(new BLE2902());
  
  // Start BLE service
  pService->start();
  
  // Configure BLE advertising
  BLEAdvertising *pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(SERVICE_UUID); // Include service UUID
  pAdvertising->setScanResponse(true);       // Include scan response
  pAdvertising->setMinPreferred(0x06);       // Set preferred connection interval
  pAdvertising->setMinPreferred(0x12);       // Optional: Adjust for compatibility
  pAdvertising->start();                     // Start advertising
  
  Serial.println("BLE advertising started with device name and service UUID");
  
  // Disable WiFi if not needed
  WiFi.mode(WIFI_OFF);
  btStop(); // Optional: Stop Bluetooth Classic if not needed
  
  // Power management configuration
  esp_pm_config_esp32_t pm_config = {
    .max_freq_mhz = 240,
    .min_freq_mhz = 80,
    .light_sleep_enable = false,
  };
  esp_pm_configure(&pm_config);
  
  Serial.println("Ready");
}

void loop() {
  // Handle workout logic
  if (workoutActive) {
    unsigned long now = millis();
    if (now - workoutStart >= WORKOUT_DURATION) {
      stopWorkout();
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
  
  // Check for taps
  if (deviceConnected) {
    sensors_event_t event;
    accel.getEvent(&event);
    
    float dx = abs(event.acceleration.x - baselineX);
    float dy = abs(event.acceleration.y - baselineY);
    float dz = abs(event.acceleration.z - baselineZ);
    unsigned long now = millis();
    
    // Detect tap
    if ((dx > TAP_THRESHOLD || dy > TAP_THRESHOLD || dz > TAP_THRESHOLD) && 
        (now - lastTapTime >= TAP_DEBOUNCE)) {
      uint8_t tapEvent = 1;
      pCharacteristic->setValue(&tapEvent, 1);
      pCharacteristic->notify();
      lastTapTime = now;
    }
  }
  
  // Check battery periodically
  unsigned long now = millis();
  if (now - lastBatteryCheck >= BATTERY_INTERVAL) {
    lastBatteryCheck = now;
    batteryLevel = getBatteryLevel();
  }
  
  delay(10);
}