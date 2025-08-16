#ifndef CONSTANTS_H
#define CONSTANTS_H

// UUIDs - MUST match the React Native app exactly
const char* SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
const char* CHARACTERISTIC_UUID = "beb5483e-36e1-4688-b7f5-ea07361b26a8";

// Pin definitions
#define SDA_PIN D4
#define SCL_PIN D5
#define NEOPIXEL_PIN D9  // NeoPixel data pin (was LED_PIN)
#define BATTERY_PIN 34
#define MAX_PODS 5

// FastLED settings
#define NUM_LEDS 16
#define LED_TYPE WS2812B
#define COLOR_ORDER GRB
#define LED_BRIGHTNESS 100  // 0-255

// RGB Colors
#define COLOR_OFF    CRGB(0, 0, 0)
#define COLOR_RED    CRGB(255, 0, 0)
#define COLOR_GREEN  CRGB(0, 255, 0)
#define COLOR_BLUE   CRGB(0, 0, 255)
#define COLOR_YELLOW CRGB(255, 255, 0)
#define COLOR_PURPLE CRGB(128, 0, 128)
#define COLOR_WHITE  CRGB(255, 255, 255)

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

// Constants
const float TAP_THRESHOLD = 2.5;
const unsigned long 
  WORKOUT_DURATION = 60000,
  LED_ON_DURATION = 2000,
  LED_OFF_DURATION = 3000,
  BATTERY_INTERVAL = 10000,
  TAP_DEBOUNCE = 250;

#endif // CONSTANTS_H 