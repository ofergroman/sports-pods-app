import { PodConnection } from './ble';

export enum GameMode {
  IDLE = 0,
  REACTION_TIME = 1,
  MULTI_POD_REACTION = 2
}

export enum GameStatus {
  IDLE = 'idle',
  STARTING = 'starting',
  RUNNING = 'running',
  ROUND_COMPLETE = 'round_complete',
  EARLY_TAP = 'early_tap',
  MISSED_TAP = 'missed_tap',
  COMPLETE = 'game_ended'
}

export interface GameData {
  mode: GameMode;
  status: GameStatus;
  roundsTotal: number;
  roundsCurrent: number;
  reactionTime?: number;
  earlyTaps?: number;
  activePod?: number;
  connectedPods: PodConnection[];
}

export interface RoundResult {
  round: number;
  reactionTime?: number;
  pod?: number;
  status: 'hit' | 'miss' | 'early';
}

export interface GameResult {
  mode: GameMode;
  roundsTotal: number;
  roundsCompleted: number;
  results: RoundResult[];
  averageReactionTime?: number;
  earlyTaps: number;
  missedTaps: number;
} 