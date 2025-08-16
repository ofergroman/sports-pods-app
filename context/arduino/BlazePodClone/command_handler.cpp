// command_handler.cpp - Simplified BLE command handling for improved reliability
#include "command_handler.h"
#include <Arduino.h>

// Command type enum (must match the mobile app)
enum CommandType {
  START_GAME = 1,
  STOP_GAME = 2,
  SET_MODE = 3,
  SET_ROUNDS = 4
};

// Current state variables
static int currentMode = 0;
static int currentRounds = 5;

// BLE command handler for simplified binary commands
bool handleBinaryCommand(uint8_t* data, size_t length) {
  // Basic validation with detailed error logging
  if (data == NULL) {
    Serial.println("Error: Command data is NULL");
    return false;
  }
  
  if (length < 1) {
    Serial.println("Error: Command length too short");
    return false;
  }
  
  // Log the received command bytes in hex format
  Serial.print("Received command [");
  Serial.print(length);
  Serial.print(" bytes]: ");
  for (size_t i = 0; i < length && i < 10; i++) {
    if (data[i] < 0x10) Serial.print("0");
    Serial.print(data[i], HEX);
    Serial.print(" ");
  }
  Serial.println();
  
  // Parse the command type (first byte)
  uint8_t commandType = data[0];
  
  // Get parameters (if available)
  uint8_t param1 = (length > 1) ? data[1] : 0;
  uint8_t param2 = (length > 2) ? data[2] : 0;
  
  // Handle the command based on type
  switch (commandType) {
    case START_GAME:
      Serial.println("Starting game with current settings");
      Serial.print("Mode: ");
      Serial.print(currentMode);
      Serial.print(", Rounds: ");
      Serial.println(currentRounds);
      startGame(currentMode, currentRounds);
      return true;
      
    case STOP_GAME:
      Serial.println("Stopping game");
      stopGame();
      return true;
      
    case SET_MODE:
      if (param1 >= 0 && param1 <= MAX_GAME_MODE) {
        Serial.print("Setting mode to: ");
        Serial.println(param1);
        currentMode = param1;
        return true;
      } else {
        Serial.print("Invalid game mode: ");
        Serial.println(param1);
        return false;
      }
      
    case SET_ROUNDS:
      if (param1 >= 1 && param1 <= MAX_ROUNDS) {
        Serial.print("Setting rounds to: ");
        Serial.println(param1);
        currentRounds = param1;
        return true;
      } else {
        Serial.print("Invalid rounds value: ");
        Serial.println(param1);
        return false;
      }
      
    default:
      Serial.print("Unknown command type: 0x");
      Serial.println(commandType, HEX);
      return false;
  }
}

// Legacy JSON command handler - kept for backward compatibility
bool handleLegacyCommand(const char* jsonStr) {
  // This function should implement your existing JSON parsing logic
  // You can keep it for backward compatibility
  Serial.println("Processing legacy JSON command");
  
  // You would normally parse the JSON and extract command, mode, etc.
  // For now, just return true to indicate we processed something
  return true;
}

// Start a game with the specified mode and rounds
void startGame(int mode, int rounds) {
  // Implementation depends on your existing game logic
  Serial.print("Starting game - Mode: ");
  Serial.print(mode);
  Serial.print(", Rounds: ");
  Serial.println(rounds);
  
  // Add your game start logic here
}

// Stop the current game
void stopGame() {
  // Implementation depends on your existing game logic
  Serial.println("Game stopped");
  
  // Add your game stop logic here
}
