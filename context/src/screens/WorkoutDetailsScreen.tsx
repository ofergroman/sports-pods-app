import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, ScrollView, ImageSourcePropType, ActivityIndicator } from 'react-native';
import { colors } from '../theme/colors';
import { GameMode } from '../types/gameMode';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { bleManagerService } from '../services/BLEManagerService';
import Header from '../components/Header';

interface Workout {
    id: string;
    title: string;
    duration: string;
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
    image: ImageSourcePropType;
    players?: string;
    gameMode: GameMode;
}

const getWorkoutById = (id: string): Workout | undefined => {
    const workouts: Workout[] = [
      { id: '1', title: 'Speed & Agility', duration: '15 min', difficulty: 'Beginner', image: require('../assets/sports-background.jpg'), gameMode: GameMode.REACTION_TIME },
      { id: '2', title: 'Reaction Time', duration: '20 min', difficulty: 'Intermediate', image: require('../assets/sports-background.jpg'), gameMode: GameMode.REACTION_TIME },
      { id: '3', title: 'HIIT Training', duration: '30 min', difficulty: 'Advanced', image: require('../assets/sports-background.jpg'), gameMode: GameMode.REACTION_TIME },
      { id: '4', title: 'Cognitive Drill', duration: '10 min', difficulty: 'Beginner', image: require('../assets/sports-background.jpg'), players: '1 Player', gameMode: GameMode.REACTION_TIME },
    ];
    return workouts.find(w => w.id === id);
};

export const WorkoutDetailsScreen: React.FC = () => {
  const router = useRouter();
  const params = useLocalSearchParams<{ workoutId?: string }>();
  const { workoutId } = params;

  const [workout, setWorkout] = useState<Workout | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [connectedPods, setConnectedPods] = useState(0);
  const [totalRounds, setTotalRounds] = useState(5);

  useEffect(() => {
    if (workoutId) {
      const fetchedWorkout = getWorkoutById(workoutId);
      if (fetchedWorkout) {
        setWorkout(fetchedWorkout);
      } else {
        setError('Workout not found');
      }
    } else {
      setError('Workout ID not provided');
    }
    setIsLoading(false);
  }, [workoutId]);

  useEffect(() => {
    const updatePodCount = async () => {
      const connectedDevices = bleManagerService.getConnectedDevices();
      setConnectedPods(connectedDevices.length);
    };
    
    // Initial pod count check
    updatePodCount();
    
    // Set up interval to check periodically
    const interval = setInterval(updatePodCount, 1000);
    return () => clearInterval(interval);
  }, []);

  const getDifficultyColor = (difficulty: string) => {
    switch (difficulty) {
      case 'Beginner':
        return '#4CAF50';
      case 'Intermediate':
        return '#FFA000';
      case 'Advanced':
        return '#F44336';
      default:
        return colors.text.primary;
    }
  };

  if (isLoading) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color={colors.button.primary} />
      </View>
    );
  }

  if (error || !workout) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <Header title="Error" showBack connectedPods={0} />
        <Text style={styles.errorText}>{error || 'Workout data could not be loaded.'}</Text>
        <TouchableOpacity onPress={() => router.back()} style={styles.button}>
           <Text style={styles.buttonText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Header title={workout.title} showBack connectedPods={connectedPods} />
      <ScrollView style={styles.scrollView}>
        <Image source={workout.image} style={styles.workoutImage} />
        
        <View style={styles.content}>
          <Text style={styles.title}>{workout.title}</Text>
          
          <View style={styles.detailsContainer}>
            <View style={styles.detailItem}>
              <Ionicons name="time-outline" size={24} color={colors.text.primary} />
              <Text style={styles.detailText}>{workout.duration}</Text>
            </View>
            
            <View style={styles.detailItem}>
              <Ionicons name="trending-up-outline" size={24} color={colors.text.primary} />
              <Text style={[styles.detailText, { color: getDifficultyColor(workout.difficulty) }]}>
                {workout.difficulty}
              </Text>
            </View>

            {workout.players && (
              <View style={styles.detailItem}>
                <Ionicons name="person-outline" size={24} color={colors.text.primary} />
                <Text style={styles.detailText}>{workout.players}</Text>
              </View>
            )}
          </View>

          <View style={styles.descriptionContainer}>
            <Text style={styles.sectionTitle}>Description</Text>
            <Text style={styles.description}>
              This {workout.title.toLowerCase()} workout is designed to help you improve your fitness level
              and achieve your training goals. The session includes various exercises targeting specific
              aspects of your performance.
            </Text>
          </View>

          <View style={styles.settingsContainer}>
            <Text style={styles.sectionTitle}>Settings</Text>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Number of Rounds</Text>
              <View style={styles.roundsControl}>
                <TouchableOpacity 
                  style={styles.roundButton} 
                  onPress={() => setTotalRounds(prev => Math.max(1, prev - 1))}
                >
                  <Ionicons name="remove" size={24} color={colors.text.primary} />
                </TouchableOpacity>
                <Text style={styles.roundsText}>{totalRounds}</Text>
                <TouchableOpacity 
                  style={styles.roundButton}
                  onPress={() => setTotalRounds(prev => Math.min(20, prev + 1))}
                >
                  <Ionicons name="add" size={24} color={colors.text.primary} />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>

      <View style={styles.buttonContainer}>
        <TouchableOpacity 
          style={[styles.button, styles.secondaryButton]}
          onPress={() => router.back()}
        >
          <Text style={[styles.buttonText, styles.secondaryButtonText]}>Back</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.button, styles.primaryButton]}
          onPress={async () => {
            try {
              // First check if we have connected devices
              const connectedDevices = bleManagerService.getConnectedDevices();
              if (connectedDevices.length === 0) {
                console.error('Cannot start game: No device connected');
                alert('No pods connected. Please connect to pods first.');
                return;
              }
              
              // Get the hub device if available, otherwise use the first connected device
              const hubDevice = bleManagerService.getConnectedHubDevice() || connectedDevices[0];
              const deviceId = hubDevice.id;
              
              setIsLoading(true); // Show loading state while starting game
              
              try {
                await bleManagerService.startWorkout(deviceId, workout.gameMode, totalRounds);
                router.push('/game');
              } catch (error) {
                console.error('Failed to start workout:', error);
                alert('Failed to start workout. Please try again.');
              }
            } catch (error) {
              console.error('Error starting game:', error);
              alert('Error starting game. Please check pod connection and try again.');
            } finally {
              setIsLoading(false);
            }
          }}
        >
          <Text style={styles.buttonText}>Start Workout</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.primary,
  },
  scrollView: {
    flex: 1,
  },
  workoutImage: {
    width: '100%',
    height: 250,
    resizeMode: 'cover',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: colors.text.primary,
    marginBottom: 20,
  },
  detailsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 30,
    backgroundColor: colors.background.card,
    padding: 20,
    borderRadius: 12,
  },
  detailItem: {
    alignItems: 'center',
  },
  detailText: {
    color: colors.text.primary,
    fontSize: 16,
    marginTop: 8,
    fontWeight: '600',
  },
  descriptionContainer: {
    backgroundColor: colors.background.card,
    padding: 20,
    borderRadius: 12,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text.primary,
    marginBottom: 12,
  },
  description: {
    fontSize: 16,
    color: colors.text.secondary,
    lineHeight: 24,
  },
  settingsContainer: {
    backgroundColor: colors.background.card,
    padding: 20,
    borderRadius: 12,
    marginTop: 16,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  settingLabel: {
    fontSize: 16,
    color: colors.text.primary,
    flex: 1,
  },
  roundsControl: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.primary,
    borderRadius: 8,
    padding: 4,
  },
  roundButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 20,
    backgroundColor: colors.background.card,
  },
  roundsText: {
    fontSize: 18,
    color: colors.text.primary,
    fontWeight: '600',
    marginHorizontal: 16,
    minWidth: 30,
    textAlign: 'center',
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 12,
    paddingHorizontal: 20,
    backgroundColor: colors.background.primary,
    borderTopWidth: 1,
    borderTopColor: colors.border.default,
  },
  button: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 5,
    minWidth: 100,
  },
  primaryButton: {
    backgroundColor: colors.button.primary,
  },
  secondaryButton: {
    backgroundColor: colors.background.secondary,
  },
  buttonText: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButtonText: {
    color: colors.text.primary,
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    color: colors.text.secondary,
    fontSize: 18,
    textAlign: 'center',
    marginBottom: 20,
  },
});

export default WorkoutDetailsScreen;