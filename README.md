# ESP32 Workout Pod System

This project implements a workout system with multiple ESP32 pods controlled by a central hub. The system uses:

- A central ESP32 "Hub" device that communicates with a mobile app via BLE
- Multiple ESP32 "Pod" devices that communicate with the hub via ESP-NOW
- A React Native mobile app that connects to the hub and displays workout information

## Hardware Requirements

- ESP32 development boards (1 for hub, multiple for pods)
- ADXL345 accelerometer for each ESP32 device
- LEDs for visual feedback
- Battery for each device (optional)

## System Architecture

```
┌──────────────┐       BLE       ┌──────────────┐
│  Mobile App  │◄────────────────►│  ESP32 Hub   │
└──────────────┘                  └──────┬───────┘
                                         │
                                         │ ESP-NOW
                                         │
                  ┌────────────┬─────────┴───────┬────────────┐
                  │            │                 │            │
              ┌───▼───┐    ┌───▼───┐         ┌───▼───┐    ┌───▼───┐
              │ Pod 1  │    │ Pod 2  │   ...  │ Pod N  │    │ Pod N+1│
              └───────┘    └───────┘         └───────┘    └───────┘
```

## Pin Configuration

- SDA: D4
- SCL: D5
- LED: D9 
- Battery Monitoring: Pin 34
- Charging Detection: Pin 35 (optional)

## Setup Instructions

### ESP32 Hub Setup

1. Open the `ESP32_Workout_Hub.ino` file in Arduino IDE
2. Install the required libraries:
   - ESP32 BLE Arduino
   - ESP-NOW
   - Adafruit ADXL345
   - Adafruit Unified Sensor
3. Connect the ADXL345 to the ESP32:
   - Connect SDA to pin D4
   - Connect SCL to pin D5
   - Connect VCC to 3.3V
   - Connect GND to GND
4. Connect an LED to pin D9
5. Upload the code to your ESP32 device
6. Note the MAC address displayed in the serial monitor

### ESP32 Pod Setup

1. Open the `ESP32_Workout_Pod.ino` file in Arduino IDE
2. **Important**: Update the `hubMacAddress` value with your Hub's MAC address (noted from step 6 above)
3. **Important**: Change the `POD_ID` number to be unique for each pod (1, 2, 3, etc.)
4. Install the required libraries (same as for the Hub)
5. Connect the ADXL345 to each ESP32 pod (same as for the Hub)
6. Connect an LED to pin D9
7. Upload the code to each pod device

### Mobile App Setup

1. Make sure you have React Native and Expo environment set up
2. Install the required dependencies:
   ```
   npm install
   ```
3. Start the development server:
   ```
   npm start
   ```
4. Build and run the app on your device (iOS or Android)

## Using the System

1. Turn on the ESP32 Hub and all Pod devices
2. Open the mobile app and tap "Connect Hub" to scan for the hub device
3. Connect to the "ESP32 Hub" device
4. Once connected, you'll see the hub in the devices list, and any pods that communicate with the hub will appear automatically
5. Press "Start Workout" to see available workout types
6. Select a workout type to begin (currently only the standard 60-second workout is available)
7. Tap/punch the pods during the workout to register hits
8. The app will count down the timer and show the total number of taps
9. You can stop the workout at any time by pressing "Stop Workout"

## Workout Types

The system currently supports:
- Standard 60-second Workout: A basic workout with 60 seconds duration

Additional workout types can be added by:
1. Adding new types to the `WorkoutType` enum in `useBLE.ts`
2. Adding corresponding type names in `WorkoutTypeNames` in `App.tsx`
3. Implementing the workout logic in the hub and pod code

## Troubleshooting

- If pods don't appear in the app, check that the pod's `hubMacAddress` is correctly set to the hub's MAC address
- Each pod must have a unique `POD_ID` value
- Make sure all ESP32 devices are powered and within range of each other
- For battery monitoring, adjust the ADC mapping values in the `getBatteryLevel()` function to match your specific battery
- If the ADXL345 is not found, check your I2C connections and ensure the accelerometer is properly powered

## Contributing

Feel free to modify this project to add more features such as:
- Additional workout types
- More sophisticated pod activation patterns
- Better battery monitoring
- Custom LED patterns or additional sensors

## License

This project is open source and available under the MIT License. 