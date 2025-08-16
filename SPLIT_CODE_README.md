# Split Code Implementation for ESP32 Workout System

This document explains how the ESP32 code has been restructured into multiple files to reduce compiled sketch size and improve code organization.

## Benefits of Split Code Structure

1. **Reduced Compiled Size**: When Arduino compiles, it handles each translation unit (.cpp file) separately, which can reduce the overall compiled size.
2. **Better Organization**: Breaking the code into logical components makes it easier to maintain.
3. **Improved Readability**: Each file focuses on a specific piece of functionality.
4. **Reduced Memory Usage**: The compiler can optimize each part more effectively.

## Project Structure

### ESP32 Hub Files:

```
ESP32_Workout_Hub/
  ├── ESP32_Workout_Hub.ino   # Main sketch file
  ├── Constants.h             # Constants and data structures
  ├── BLECallbacks.h          # BLE callback declarations
  ├── BLECallbacks.cpp        # BLE callback implementations
  ├── ESPNowCallbacks.h       # ESP-NOW callback declarations
  └── ESPNowCallbacks.cpp     # ESP-NOW callback implementations
```

### ESP32 Pod Files:

```
ESP32_Workout_Pod/
  ├── ESP32_Workout_Pod.ino   # Main sketch file 
  ├── Constants.h             # Constants and data structures
  ├── ESPNowCallbacks.h       # ESP-NOW callback declarations
  └── ESPNowCallbacks.cpp     # ESP-NOW callback implementations
```

## How to Compile

When compiling with Arduino IDE:

1. Open the main `.ino` file (ESP32_Workout_Hub.ino or ESP32_Workout_Pod.ino)
2. The IDE should automatically recognize and include all the related files in the same directory
3. If you get errors about undeclared variables, make sure forward declarations are properly set up in header files

## Customizing for Your Project

### For Hub:

1. Update `Constants.h` to modify any parameters or pin definitions
2. The main `.ino` file contains the setup and main loop logic
3. BLE communication is handled in `BLECallbacks.cpp`
4. ESP-NOW communication is handled in `ESPNowCallbacks.cpp`

### For Pods:

1. Update `Constants.h` to modify any parameters or pin definitions
2. **IMPORTANT**: Update the `hubMac` array in `ESP32_Workout_Pod.ino` with your hub's MAC address
3. Change the `POD_ID` in `Constants.h` to a unique number for each pod
4. ESP-NOW communication is handled in `ESPNowCallbacks.cpp`

## Troubleshooting

If you still encounter "Sketch too big" errors:

1. Make sure you're compiling with the "Minimal SPIFFS" partition scheme:
   - Tools > Partition Scheme > Minimal SPIFFS

2. Remove any debug Serial.print statements that aren't essential

3. Optimize data types further:
   - Use appropriate data types for variables (uint8_t for small integers, etc.)
   - Use bit flags instead of booleans when you have many state variables

4. Reduce functionality if necessary:
   - Consider whether all features are required
   - Simplify more complex algorithms

5. Use PROGMEM for constant strings:
   - Store constant strings in program memory instead of RAM

6. If available for your board, try building in "Release" mode rather than "Debug"

## Additional Notes

- The hub communicates with the mobile app via BLE and with pods via ESP-NOW
- Pods only communicate with the hub via ESP-NOW
- ESP-NOW is more efficient than BLE for pod-to-hub communication, reducing power usage 