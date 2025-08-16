# FastLED NeoPixel Integration for ESP32 Workout Hub

This document explains the integration of a 16-LED NeoPixel ring with the ESP32 Workout Hub using the FastLED library.

## Hardware Setup

1. **NeoPixel Connection:**
   - Connect the NeoPixel data pin to D9 on your ESP32 board
   - Connect power (5V) and ground
   - Make sure to use a proper power supply if running many LEDs at full brightness

2. **Required Components:**
   - 16-LED NeoPixel Ring (WS2812B)
   - ESP32 development board
   - Optional: 470Ω resistor between data pin and NeoPixel input
   - Optional: 1000μF capacitor across power supply

## Features

The NeoPixel integration provides rich visual feedback for various system events:

### Startup and Connection Indicators
- **BLE Startup:** Purple spinning effect while BLE initializes
- **BLE Ready:** Two green blinks when BLE advertising starts
- **Connection:** Double green flash when a client connects
- **Disconnection:** Single red flash when client disconnects

### Workout Feedback
- **Workout Start:** Shows pattern based on workout type, then triple blue blink
- **During Workout:** 
  - Rotating red segment for visual engagement
  - Progress meter (green to red gradient) every 5 seconds
- **Tap Detection:** Blue flash
- **Workout Completion:** Green "wipe" effect three times
- **Workout Stop:** Double yellow blink

### System Status
- **Battery Level:** Displayed briefly on LEDs periodically
  - Green: 70-100%
  - Yellow: 30-70%
  - Red: 0-30%
- **ESP-NOW Communication:**
  - Message Send Success: Quick green flash on LED 0
  - Message Send Failed: Quick red flash on LED 0
  - Message Received: Quick blue flash on LED 1

### Pod Management
- **New Pod Connection:** Triple purple flash on pod-specific LED
- **Pod Tap Events:** Yellow flash on pod-specific LED

## Customization

### LED Patterns
Workout modes (0-3) are visualized with different patterns:
- **Mode 0:** Every other LED in red
- **Mode 1:** Every other LED in blue
- **Mode 2:** Every third LED in green
- **Mode 3:** Half purple, half yellow
- **Default:** All white

### LED Effects
The code includes several reusable LED effects:
- `setAllLeds(color)` - Set all LEDs to a single color
- `blinkLeds(color, times, duration)` - Blink all LEDs
- `spinEffect(color, duration)` - Spin a single color around the ring
- `tapEffect()` - Blue flash for tap detection
- `showWorkoutProgress(elapsed, total)` - Visual progress bar 
- `displayWorkoutMode(mode)` - Pattern based on workout type
- `activeWorkoutEffect()` - Moving segment during active workout

## Troubleshooting

1. **No LEDs light up:**
   - Check power connections
   - Verify data pin is correctly connected to D9
   - Ensure FastLED library is installed

2. **Flickering or erratic behavior:**
   - Add a capacitor across power supply
   - Add a resistor between data pin and NeoPixel
   - Reduce brightness if power supply is insufficient

3. **Color issues:**
   - Try changing COLOR_ORDER in Constants.h to GRB, RGB, BGR, etc.
   - Verify LED_TYPE matches your NeoPixel type

4. **Performance issues:**
   - Reduce animation complexity
   - Call FastLED.show() less frequently
   - Lower brightness to reduce power consumption 