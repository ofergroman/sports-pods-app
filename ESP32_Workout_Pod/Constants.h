#ifndef CONSTANTS_H
#define CONSTANTS_H

// Pin definitions
#define SDA_PIN D4
#define SCL_PIN D5
#define LED_PIN D9
#define BATTERY_PIN 34
#define POD_ID 1  // Change for each pod

// ESP-NOW message structure (optimized)
typedef struct __attribute__((packed)) {
  uint8_t type; // 0=status, 1=tap, 2=start, 3=stop
  uint8_t battery;
  uint8_t podId;
  uint8_t workout;
} EspMsg;

// Constants
const float TAP_THRESHOLD = 2.5;
const unsigned long 
  WORKOUT_DURATION = 60000,
  LED_ON_DURATION = 2000,
  LED_OFF_DURATION = 3000,
  BATTERY_INTERVAL = 30000,
  TAP_DEBOUNCE = 250;

#endif // CONSTANTS_H 