import { GameMode } from './gameMode';

export enum Routes {
  Intro = 'Intro',
  PodConnection = 'PodConnection',
  GameModes = 'GameModes',
  WorkoutSelection = 'WorkoutSelection',
  WorkoutDetails = 'WorkoutDetails',
  GameStatus = 'GameStatus'
}

interface Workout {
  id: string;
  title: string;
  duration: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  image: any;
  players?: string;
  gameMode: GameMode;
}

export type RootStackParamList = {
  [Routes.Intro]: undefined;
  [Routes.PodConnection]: undefined;
  [Routes.GameModes]: undefined;
  [Routes.WorkoutSelection]: undefined;
  [Routes.WorkoutDetails]: { workout: Workout };
  [Routes.GameStatus]: { deviceId: string };
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}