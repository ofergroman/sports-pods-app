#ifndef LED_CONTROL_H
#define LED_CONTROL_H

#include "hardware_config.h"
#include <esp_system.h>
#include <ArduinoJson.h>

// Color Definitions
#define COLOR_OFF    0x000000
#define COLOR_RED    0xFF0000
#define COLOR_GREEN  0x00FF00
#define COLOR_BLUE   0x0000FF
#define COLOR_YELLOW 0xFFFF00
extern const uint32_t COLOR_PURPLE;
extern const uint32_t COLOR_WHITE;

// LED Control Functions
void setAllPixelsColor(uint32_t color);
void initializeLEDs();
void updateLEDStatus();
void shortPurplePulseAnimation();
void handleHubMultiPodGame();
void handlePodMultiPodGame();

#endif // LED_CONTROL_H