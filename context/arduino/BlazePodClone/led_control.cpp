#include "led_control.h"

// Only define the ones that aren't #defined
const uint32_t COLOR_PURPLE = 0x800080;
const uint32_t COLOR_WHITE = 0xFFFFFF;

void initializeLEDs() {
  pixels.begin();
  pixels.setBrightness(50);
  pixels.clear();
  pixels.show();
}

void setAllPixelsColor(uint32_t color) {
  for (int i = 0; i < NUMPIXELS; i++) {
    pixels.setPixelColor(i, color);
  }
  pixels.show();
}

void shortPurplePulseAnimation() {
  const int PULSE_COUNT = 3;    // Number of pulses
  const int PULSE_DURATION = 200; // 200ms per state (on/off)

  // Set full brightness and color once
  pixels.setBrightness(255);
  Serial.println("Starting purple pulse animation");

  for (int pulse = 0; pulse < PULSE_COUNT; pulse++) {
    Serial.println("Pulse " + String(pulse + 1) + " - On");
    setAllPixelsColor(COLOR_PURPLE); // Set purple
    delay(PULSE_DURATION);           // Show for 200ms
    Serial.println("Pulse " + String(pulse + 1) + " - Off");
    setAllPixelsColor(COLOR_OFF);    // Turn off
    delay(PULSE_DURATION);           // Off for 200ms
  }
  pixels.setBrightness(127); // Reset for next use
  Serial.println("Animation complete");
}

void updateLEDStatus() {
  pixels.show();
}