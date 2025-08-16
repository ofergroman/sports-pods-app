#ifndef GAME_MODES_H
#define GAME_MODES_H

#include "hardware_config.h"

// Game Mode Definitions
enum GameMode {
  MODE_IDLE = 0,
  MODE_REACTION_TIME = 1,
  MODE_MULTI_POD_REACTION = 2
};

// Game State Variables
extern GameMode currentMode;
extern unsigned long gameStartTime;
extern unsigned long stimulusTime;
extern unsigned long reactionTime;
extern unsigned long lastTapTime;
extern int roundsCompleted;
extern unsigned long lastNotificationTime;
extern int totalRounds;
extern int minWaitTime;
extern int maxWaitTime;
extern bool waitingForTap;
extern bool earlyTap;

// Multi-pod Game Variables
extern int activePodNumber;
extern int lastActivePodNumber;
extern bool isActivePod;
extern int sequence[];
extern int sequenceLength;
extern int sequenceIndex;

// Constants
const unsigned long debounceTime = 200; // 200ms debounce

// Game Mode Functions
void startReactionTimeGame();
void handleReactionTimeGame();
void startMultiPodReactionGame();
void handleMultiPodReactionGame();
void handlePodTapped(int podNumber, unsigned long reactionTime);
void endMultiPodGame();
void setIdleMode();
void handleIdleMode();
void generateRandomSequence(int numPods);
void handleHubMultiPodGame();
void handlePodMultiPodGame();
bool checkForTap();

#endif // GAME_MODES_H