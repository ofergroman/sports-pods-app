# ESP32 Workout System Architecture Overview

## System Architecture Changes

We've transformed the original single-device BLE system into a hub-and-spoke architecture with the following components:

### 1. ESP32 Hub Device
- **Role**: Central coordinator that communicates with the mobile app via BLE and with pods via ESP-NOW
- **Communication**:
  - Uses BLE to communicate with the mobile app
  - Uses ESP-NOW to communicate with pod devices
- **Functions**:
  - Receives workout commands from the mobile app
  - Forwards commands to all connected pods
  - Collects tap events from pods and forwards them to the mobile app
  - Monitors its own accelerometer for direct taps
  - Manages workout timers and LED activation sequences

### 2. ESP32 Pod Devices
- **Role**: Satellite devices that detect taps/punches and relay them to the hub
- **Communication**:
  - Uses ESP-NOW to communicate with the hub (one-way or two-way)
- **Functions**:
  - Listens for workout commands from the hub
  - Detects tap/punch events using the accelerometer
  - Sends tap events to the hub
  - Activates LEDs based on workout timing
  - Monitors and reports battery levels

### 3. Mobile App
- **Role**: User interface for controlling the workout system
- **Communication**:
  - Uses BLE to communicate only with the hub
- **Functions**:
  - Discovers and connects to the hub device
  - Displays hub and pod status (connection, battery levels)
  - Starts workout sessions
  - Counts and displays tap events
  - Provides workout timing and statistics

## Communication Protocol

### BLE Communication (App ↔ Hub)
- **Service UUID**: 4fafc201-1fb5-459e-8fcc-c5c9c331914b
- **Characteristic UUID**: beb5483e-36e1-4688-b7f5-ea07361b26a8
- **Commands from App to Hub**:
  - "start" - Begin a 60-second workout

- **Data from Hub to App**:
  - Tap events (value: 1)
  - Battery levels (future implementation)

### ESP-NOW Communication (Hub ↔ Pods)
- **Message Structure**:
  ```c
  typedef struct esp_now_message {
    uint8_t messageType; // 0 = status, 1 = tap event, 2 = start workout, 3 = stop workout
    uint8_t batteryLevel; // 0-100%
    uint8_t podId; // ID to identify which pod sent the message
  } EspNowMessage;
  ```

- **Message Types**:
  - **0**: Status update (pod → hub)
  - **1**: Tap event (pod → hub)
  - **2**: Start workout (hub → pod)
  - **3**: Stop workout (hub → pod)

## Advantages of This Architecture

1. **Scalability**: The system can support many pods without requiring each pod to maintain a BLE connection
2. **Extended Range**: ESP-NOW has better range than BLE, allowing pods to be placed further from the mobile device
3. **Battery Efficiency**: Pods use ESP-NOW which is more power-efficient than maintaining a BLE connection
4. **Simplified Mobile App**: The app only needs to manage a single BLE connection to the hub
5. **Dynamic Pod Discovery**: New pods can join the system at any time by communicating with the hub

## Future Enhancements

1. **Bidirectional Pod Communication**: Enable more complex pod-to-pod choreography
2. **Pod Identification**: Add unique visual indicators to identify which pod should be tapped
3. **Advanced Workout Patterns**: Create more complex workout routines with specific pod sequences
4. **Energy Management**: Improve battery monitoring and add power-saving modes
5. **Data Persistence**: Store workout data and statistics for tracking progress 