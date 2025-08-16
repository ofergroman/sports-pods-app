#ifndef HARDWARE_CONFIG_H
#define HARDWARE_CONFIG_H

#include <Wire.h>
#include <Adafruit_Sensor.h>
#include <Adafruit_ADXL345_U.h>
#include <Adafruit_NeoPixel.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <BLEClient.h>
#include <BLEAdvertisedDevice.h>
#include <map>
#include <vector>
#include <string>
#include <esp_sleep.h>
#include <esp_bt.h>
#include <esp_adc/adc_oneshot.h>
#include <esp_wifi.h>
#include <esp_system.h>

// Pin Definitions for XIAO ESP32-C6
#define SDA_PIN D4
#define SCL_PIN D5
#define NEOPIXEL_PIN D9
#define BATTERY_PIN 34  // ADC1_CHANNEL_6
#define CHARGING_PIN 35 // Optional: for charging status detection
#define NUMPIXELS 16

// Battery Configuration
#define BATTERY_CHECK_INTERVAL 60000  // Check battery every 60 seconds
#define BATTERY_VOLTAGE_DIVIDER 2.0   // Voltage divider ratio (R1=10k, R2=10k)
#define BATTERY_FULL_VOLTAGE 5.0      // Full voltage of 5V power rail
#define BATTERY_LOW_VOLTAGE 4.2       // Low voltage threshold (about 84%)
#define BATTERY_CRITICAL_VOLTAGE 4.0  // Critical voltage threshold (about 80%)
#define ADC_REFERENCE_VOLTAGE 3.3     // ESP32's ADC reference voltage

// Sleep Mode Configuration
#define SLEEP_TIMEOUT_MINUTES 5
#define SLEEP_TIMEOUT_MICROS (SLEEP_TIMEOUT_MINUTES * 60 * 1000000ULL)
#define BLE_WAKEUP_PIN_MASK ((uint64_t)(1) << (uint64_t)(ESP_EXT1_WAKEUP_GPIO_NUM))
#define ESP_EXT1_WAKEUP_GPIO_NUM 13  // ESP32-C6 GPIO for wakeup

// Hub-Pod Communication Configuration
#define MAX_PODS 5  // Maximum number of pods in the system
#define HUB_SCAN_INTERVAL 10000  // Scan for pods every 10 seconds
#define POD_UPDATE_INTERVAL 1000  // Send status to hub every second
#define HUB_CONNECTION_ATTEMPT_INTERVAL 5000 // Interval for pod to try connecting to hub (ms)

// BLE UUIDs
extern const char* SERVICE_UUID;
extern const char* CHARACTERISTIC_UUID;
extern const char* BATTERY_SERVICE_UUID;
extern const char* BATTERY_CHARACTERISTIC_UUID;
extern const char* HUB_SERVICE_UUID;
extern const char* HUB_CHARACTERISTIC_UUID;

// Hardware Objects
extern Adafruit_ADXL345_Unified accel;
extern Adafruit_NeoPixel pixels;
extern BLEServer* pServer;
extern BLECharacteristic* pCharacteristic;
extern BLECharacteristic* pBatteryCharacteristic;
extern adc_oneshot_unit_handle_t adc1_handle;

// Hardware State
extern bool deviceConnected;
extern bool isSleeping;
extern bool isCharging;
extern unsigned long lastActivityTime;
extern unsigned long lastBatteryCheck;
extern uint8_t batteryLevel;
extern float batteryVoltage;

// Pod Communication State
extern std::vector<String> connectedPods;
extern std::map<String, std::string> podStatusMap;
extern bool hubConnected;
extern BLEClient* pHubClient;
extern String podId;
extern int podNumber;
extern bool isHub;

// Function Declarations
void initializeI2C();
void initializeNeoPixel();
void initializeAccelerometer();
void configureAccelerometerForTap();
void initializeBLE();
void setupHubServer();
void setupPodClient();
void connectToHub();
void sendPendingUpdatesToHub();
void checkPodStatus();
void syncGameState();
void enterSleepMode();
void wakeUp();
void updateLastActivityTime();
void initializeBatteryMonitoring();
void checkBatteryStatus();
void updateBatteryLEDs();
void sendBatteryStatus();
void onMtuChanged(BLEServer* pServer, uint16_t mtu);

#endif // HARDWARE_CONFIG_H