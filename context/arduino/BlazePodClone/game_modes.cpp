#include "game_modes.h"
#include "led_control.h"
#include "ble_communication.h"
#include <ArduinoJson.h>

// Game State Variables
GameMode currentMode = MODE_IDLE;
unsigned long gameStartTime = 0;
unsigned long stimulusTime = 0;
unsigned long reactionTime = 0;
unsigned long lastTapTime = 0;
int earlyTapCount = 0;
int roundsCompleted = 0;
unsigned long lastNotificationTime = 0;
int totalRounds = 5;
int minWaitTime = 1000; // Faster: 1 second minimum (was 2 seconds)
int maxWaitTime = 3000; // Faster: 3 seconds maximum (was 5 seconds)
bool waitingForTap = false;
bool earlyTap = false;

// Multi-pod Game Variables
int activePodNumber = -1;
int lastActivePodNumber = -1;
bool isActivePod = false;
int sequence[MAX_PODS];
int sequenceLength = 0;
int sequenceIndex = 0;

void startReactionTimeGame() {
    currentMode = MODE_REACTION_TIME;
    roundsCompleted = 0;
    earlyTapCount = 0;
    gameStartTime = millis();
    stimulusTime = 0;
    reactionTime = 0;
    lastTapTime = 0;
    waitingForTap = false;
    earlyTap = false;
  
    configureAccelerometerForTap();
    accel.readRegister(ADXL345_REG_INT_SOURCE);
    uint8_t initialTapSource = accel.readRegister(ADXL345_REG_INT_SOURCE);
    Serial.println("Game start - initial tapSource: " + String(initialTapSource, HEX));
  
    setAllPixelsColor(COLOR_BLUE); // Should now work with brightness reset
  
    Serial.println("=== Reaction Time Game Started ===");
    Serial.println("Total rounds to play: " + String(totalRounds));
    Serial.println("Waiting time range: " + String(minWaitTime) + "ms - " + String(maxWaitTime) + "ms");
    Serial.println("Round 1 starting...");
}

void startMultiPodReactionGame() {
  if (!isHub) {
    // Only the hub should start the multi-pod game
    Serial.println("Error: Only hub can start multi-pod game");
    return;
  }
  
  // Count connected pods
  int numConnectedPods = connectedPods.size();
  
  if (numConnectedPods < 1) {
    Serial.println("Error: No pods connected for multi-pod game");
    return;
  }
  
  currentMode = MODE_MULTI_POD_REACTION;
  roundsCompleted = 0;
  earlyTapCount = 0;
  gameStartTime = millis();
  stimulusTime = 0;
  reactionTime = 0;
  lastTapTime = 0;
  waitingForTap = false;
  earlyTap = false;
  
  // Generate random sequence for pods
  generateRandomSequence(numConnectedPods);
  
  Serial.println("=== Multi-Pod Reaction Game Started ===");
  Serial.println("Connected pods: " + String(numConnectedPods));
  Serial.println("Total rounds to play: " + String(totalRounds));
  
  // Send game start status to mobile app
  StaticJsonDocument<200> doc;
  doc["type"] = "game_status";
  doc["status"] = "game_started";
  doc["mode"] = "multi_pod_reaction";
  doc["pods"] = numConnectedPods;
  doc["rounds"] = totalRounds;
  
  String jsonString;
  serializeJson(doc, jsonString);
  
  if (deviceConnected) {
    pCharacteristic->setValue(jsonString.c_str());
    pCharacteristic->notify();
    lastNotificationTime = millis();
  }
  
  // Set all pods to blue
  broadcastGameCommand("start", MODE_MULTI_POD_REACTION);
  
  // Start with first pod in sequence
  activePodNumber = sequence[0];
  sequenceIndex = 0;
  
  // Set active pod
  delay(1000); // Short delay before starting
  broadcastGameCommand("set_target", MODE_MULTI_POD_REACTION, activePodNumber);
  Serial.println("First target: Pod " + String(activePodNumber));
  waitingForTap = true;
  stimulusTime = millis();
}

void generateRandomSequence(int numPods) {
  // Generate a sequence of pods to activate in order
  sequenceLength = totalRounds;
  
  for (int i = 0; i < sequenceLength; i++) {
    // Choose a random pod (1 to numPods)
    int podNum;
    // Avoid same pod twice in a row
    do {
      podNum = random(1, numPods + 1);
    } while (i > 0 && podNum == sequence[i-1]);
    
    sequence[i] = podNum;
  }
  
  // Log sequence
  Serial.print("Generated sequence: ");
  for (int i = 0; i < sequenceLength; i++) {
    Serial.print(sequence[i]);
    Serial.print(" ");
  }
  Serial.println();
}

void handleMultiPodReactionGame() {
  if (isHub) {
    // Hub logic for coordinating multi-pod game
    handleHubMultiPodGame();
  } else {
    // Individual pod logic for multi-pod game
    handlePodMultiPodGame();
  }
}

void handleHubMultiPodGame() {
  // Hub checks if a tap has been received or if timeout has occurred
  unsigned long currentTime = millis();
  
  // Check for timeout (faster: 2 seconds instead of 3 seconds)
  if (waitingForTap && (currentTime - stimulusTime > 2000)) {
    Serial.println("Timeout waiting for tap on Pod " + String(activePodNumber));
    roundsCompleted++;
    waitingForTap = false;
    
    // Notify mobile app of missed tap
    if (deviceConnected) {
      StaticJsonDocument<200> doc;
      doc["type"] = "game_status";
      doc["status"] = "missed_tap";
      doc["round"] = roundsCompleted;
      doc["pod"] = activePodNumber;
      String jsonString;
      serializeJson(doc, jsonString);
      pCharacteristic->setValue(jsonString.c_str());
      pCharacteristic->notify();
      lastNotificationTime = millis();
    }
    
    // Move to next pod in sequence if rounds not complete
    if (roundsCompleted < totalRounds) {
      sequenceIndex++;
      if (sequenceIndex < sequenceLength) {
        activePodNumber = sequence[sequenceIndex];
        broadcastGameCommand("set_target", MODE_MULTI_POD_REACTION, activePodNumber);
        Serial.println("Next target after timeout: Pod " + String(activePodNumber));
        waitingForTap = true;
        stimulusTime = millis();
      }
    } else {
      // End game if all rounds are complete
      endMultiPodGame();
    }
  }
  
  // Check for messages from pods (handled in handlePodIncomingMessage)
}

void handlePodMultiPodGame() {
  // Pod checks for tap if it's the active pod
  if (isActivePod) {
    unsigned long currentTime = millis();
    bool tapDetected = checkForTap();
    
    if (tapDetected && (currentTime - lastTapTime > debounceTime)) {
      lastTapTime = currentTime;
      unsigned long tapTime = millis();
      reactionTime = tapTime - stimulusTime;
      Serial.println("Tap detected on active pod " + String(podNumber) + ", reaction time: " + String(reactionTime));
      
      // Send tap event to hub
      String tapMessage = "POD_TAPPED Number:" + String(podNumber) + " Time:" + String(reactionTime);
      sendPodStatusToHub(tapMessage.c_str(), 0);
      
      // Turn off LED after tap
      setAllPixelsColor(COLOR_BLUE);
      isActivePod = false;
    }
  }
}

bool checkForTap() {
  // Check for tap using accelerometer data
  uint8_t tapSource = accel.readRegister(ADXL345_REG_INT_SOURCE);
  bool tapDetected = (tapSource & 0x40) > 0;
  return tapDetected;
}

void endMultiPodGame() {
  Serial.println("Multi-Pod Game Ended. Total rounds: " + String(roundsCompleted));
  
  // Notify mobile app of game end
  if (deviceConnected) {
    StaticJsonDocument<200> doc;
    doc["type"] = "game_status";
    doc["status"] = "game_ended";
    doc["mode"] = "multi_pod_reaction";
    doc["total_rounds"] = roundsCompleted;
    String jsonString;
    serializeJson(doc, jsonString);
    pCharacteristic->setValue(jsonString.c_str());
    pCharacteristic->notify();
    lastNotificationTime = millis();
  }
  
  // Set all pods to idle
  broadcastGameCommand("end", MODE_MULTI_POD_REACTION);
  
  // Reset game state
  currentMode = MODE_IDLE;
  activePodNumber = -1;
  sequenceIndex = 0;
  waitingForTap = false;
}

void setIdleMode() {
  currentMode = MODE_IDLE;
  setAllPixelsColor(COLOR_OFF);
  Serial.println("=== Entered Idle Mode ===");
  Serial.println("All LEDs turned off, waiting for next game command...");
}

void handleIdleMode() {
  setAllPixelsColor(COLOR_OFF);
  delay(100);
}

void handleReactionTimeGame() {
  unsigned long currentTime = millis();
  uint8_t tapSource = accel.readRegister(ADXL345_REG_INT_SOURCE);
  bool tapDetected = (tapSource & 0x40) > 0;

  Serial.println("Tap check - tapSource: " + String(tapSource, HEX) + ", tapDetected: " + String(tapDetected) + ", waitingForTap: " + String(waitingForTap) + ", roundsCompleted: " + String(roundsCompleted) + ", earlyTapCount: " + String(earlyTapCount));

  // Cap roundsCompleted to prevent overflow
  if (roundsCompleted > totalRounds) {
    roundsCompleted = totalRounds;
  }

  // Check for game completion first
  if (roundsCompleted >= totalRounds) {
    if (deviceConnected) {
      StaticJsonDocument<200> doc;
      doc["type"] = "game_status";
      doc["status"] = "game_ended";
      doc["rounds_completed"] = roundsCompleted;
      doc["early_taps"] = earlyTapCount;
      String jsonString;
      serializeJson(doc, jsonString);
      pCharacteristic->setValue(jsonString.c_str());
      pCharacteristic->notify();
      lastNotificationTime = millis();
      Serial.println("Sent game_ended notification");
    }
    // Run short purple pulse animation
    shortPurplePulseAnimation();
    currentMode = MODE_IDLE;
    waitingForTap = false;
    earlyTap = false;
    gameStartTime = 0;
    stimulusTime = 0;
    earlyTapCount = 0;
    Serial.println("Game ended, roundsCompleted: " + String(roundsCompleted));
    return;
  }

  if (!waitingForTap) {
    setAllPixelsColor(COLOR_BLUE);
    unsigned long timeSinceStart = currentTime - gameStartTime;
    unsigned long waitTime = random(minWaitTime, maxWaitTime);
    Serial.println("Round " + String(roundsCompleted + 1) + " - timeSinceStart: " + String(timeSinceStart) + ", waitTime: " + String(waitTime));

    if (roundsCompleted == 0 && timeSinceStart < 500) {
      if (tapDetected) {
        accel.readRegister(ADXL345_REG_INT_SOURCE);
        Serial.println("Ignoring startup noise at: " + String(currentTime));
      }
    } else if (tapDetected && (currentTime - lastTapTime > debounceTime) && !earlyTap) {
      lastTapTime = currentTime;
      accel.readRegister(ADXL345_REG_INT_SOURCE);
      earlyTapCount++;
      Serial.println("Early tap at: " + String(currentTime) + ", earlyTapCount: " + String(earlyTapCount));
      setAllPixelsColor(COLOR_RED);
      delay(200);
      setAllPixelsColor(COLOR_BLUE);
      earlyTap = true;

      if (deviceConnected) {
        StaticJsonDocument<200> doc;
        doc["type"] = "game_status";
        doc["status"] = "early_tap";
        doc["round"] = roundsCompleted + 1;
        doc["early_tap_count"] = earlyTapCount;
        String jsonString;
        serializeJson(doc, jsonString);
        pCharacteristic->setValue(jsonString.c_str());
        pCharacteristic->notify();
        lastNotificationTime = millis();
      }
    } else if (timeSinceStart > waitTime) {
      stimulusTime = currentTime;
      waitingForTap = true;
      earlyTap = false;
      setAllPixelsColor(COLOR_YELLOW);
      Serial.println("Stimulus presented at: " + String(currentTime) + " for round " + String(roundsCompleted + 1));

      if (deviceConnected) {
        StaticJsonDocument<200> doc;
        doc["type"] = "game_status";
        doc["status"] = "stimulus_presented";
        doc["round"] = roundsCompleted + 1;
        String jsonString;
        serializeJson(doc, jsonString);
        pCharacteristic->setValue(jsonString.c_str());
        pCharacteristic->notify();
        lastNotificationTime = millis();
      }
    }
  } else {
    if (tapDetected && (currentTime - lastTapTime > debounceTime)) {
      lastTapTime = currentTime;
      unsigned long tapTime = millis();
      reactionTime = tapTime - stimulusTime;
      roundsCompleted++;
      Serial.println("Valid tap at: " + String(tapTime) + ", reactionTime: " + String(reactionTime));
      setAllPixelsColor(COLOR_BLUE);
      waitingForTap = false;
      gameStartTime = millis();
      stimulusTime = 0;

      if (deviceConnected) {
        StaticJsonDocument<200> doc;
        doc["type"] = "game_status";
        doc["status"] = "round_complete";
        doc["round"] = roundsCompleted;
        doc["reaction_time"] = reactionTime;
        String jsonString;
        serializeJson(doc, jsonString);
        pCharacteristic->setValue(jsonString.c_str());
        pCharacteristic->notify();
        lastNotificationTime = millis();
      }

      if (roundsCompleted < totalRounds) {
        Serial.println("Preparing round " + String(roundsCompleted + 1));
      }
    } else if (currentTime - stimulusTime > 3000) {
      roundsCompleted++;
      waitingForTap = false;
      gameStartTime = millis();
      stimulusTime = 0;
      setAllPixelsColor(COLOR_BLUE);
      Serial.println("Missed tap detected at: " + String(currentTime) + " for round " + String(roundsCompleted));

      if (deviceConnected) {
        StaticJsonDocument<200> doc;
        doc["type"] = "game_status";
        doc["status"] = "missed_tap";
        doc["round"] = roundsCompleted;
        String jsonString;
        serializeJson(doc, jsonString);
        pCharacteristic->setValue(jsonString.c_str());
        pCharacteristic->notify();
        lastNotificationTime = millis();
      }

      if (roundsCompleted < totalRounds) {
        Serial.println("Preparing round " + String(roundsCompleted + 1));
      }
    }
  }

  if (deviceConnected && (currentTime - lastNotificationTime > 5000)) {
    StaticJsonDocument<50> doc;
    doc["type"] = "health_check";
    String jsonString;
    serializeJson(doc, jsonString);
    pCharacteristic->setValue(jsonString.c_str());
    pCharacteristic->notify();
    lastNotificationTime = millis();
  }
}