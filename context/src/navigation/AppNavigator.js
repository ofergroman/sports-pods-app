import { createStackNavigator } from '@react-navigation/stack';
import IntroScreen from '../screens/IntroScreen';
import PodConnection from '../screens/PodConnection';
import GameModesScreen from '../screens/GameModesScreen';
import WorkoutSelectionScreen from '../screens/WorkoutSelectionScreen';
import WorkoutDetailsScreen from '../screens/WorkoutDetailsScreen';
import GameStatusScreen from '../screens/GameStatusScreen';
import { Routes } from '../types/navigation';

const Stack = createStackNavigator();

function AppNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen 
          name={Routes.Intro} 
          component={IntroScreen}
        />
        <Stack.Screen 
          name={Routes.PodConnection} 
          component={PodConnection}
        />
        <Stack.Screen 
          name={Routes.GameModes} 
          component={GameModesScreen}
        />
        <Stack.Screen 
          name={Routes.WorkoutSelection} 
          component={WorkoutSelectionScreen}
        />
        <Stack.Screen 
          name="WorkoutDetails" 
          component={WorkoutDetailsScreen}
        />
        <Stack.Screen 
          name="GameStatus" 
          component={GameStatusScreen}
        />
      </Stack.Navigator>
  );
}

export default AppNavigator;