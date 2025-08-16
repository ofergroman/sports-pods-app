#ifndef COMMAND_HANDLER_H
#define COMMAND_HANDLER_H

#include <stdint.h>
#include <stddef.h>

// Function to handle binary command format (new implementation)
bool handleBinaryCommand(uint8_t* data, size_t length);

// Function to handle legacy JSON command format (for backward compatibility)
bool handleLegacyCommand(const char* jsonStr);

// Game control functions
void startGame(int mode, int rounds);
void stopGame();

#endif // COMMAND_HANDLER_H
