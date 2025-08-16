import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, Dimensions, TextInput, ImageSourcePropType } from 'react-native';
import { colors } from '../theme/colors';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { bleManagerService } from '../services/BLEManagerService';
import Header from '../components/Header';
import { useRouter } from 'expo-router';
import { Routes } from '../types/navigation';

const { width } = Dimensions.get('window');

import { GameMode } from '../types/gameMode';

interface WorkoutCard {
  id: string;
  title: string;
  duration: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  image: ImageSourcePropType;
  players?: string;
  gameMode: GameMode;
}

const workouts: WorkoutCard[] = [
  {
    id: '1',
    title: 'Speed & Agility',
    duration: '15 min',
    difficulty: 'Beginner',
    image: require('../assets/sports-background.jpg'),
    gameMode: GameMode.REACTION_TIME
  },
  {
    id: '2',
    title: 'Reaction Time',
    duration: '20 min',
    difficulty: 'Intermediate',
    image: require('../assets/sports-background.jpg'),
    gameMode: GameMode.REACTION_TIME
  },
  {
    id: '3',
    title: 'HIIT Training',
    duration: '30 min',
    difficulty: 'Advanced',
    image: require('../assets/sports-background.jpg'),
    gameMode: GameMode.REACTION_TIME
  },
  {
    id: '4',
    title: 'Cognitive Drill',
    duration: '10 min',
    difficulty: 'Beginner',
    image: require('../assets/sports-background.jpg'),
    players: '1 Player',
    gameMode: GameMode.REACTION_TIME
  },
];

export const WorkoutSelectionScreen: React.FC = () => {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [filteredWorkouts, setFilteredWorkouts] = useState(workouts);
  const [connectedPods, setConnectedPods] = useState(0);

  useEffect(() => {
    const updateConnectedPods = () => {
      const connectedDevices = bleManagerService.getConnectedDevices();
      setConnectedPods(connectedDevices.length);
    };

    updateConnectedPods();
    const interval = setInterval(updateConnectedPods, 1000);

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

  return (
    <View style={styles.container}>
      <Header title="Workouts" connectedPods={connectedPods} />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {workouts
          .filter(workout => 
            workout.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
            workout.difficulty.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (workout.players && workout.players.toLowerCase().includes(searchQuery.toLowerCase()))
          )
          .map((workout) => (
            <TouchableOpacity
              key={workout.id}
              style={styles.card}
              onPress={() => router.push({ 
                  pathname: '/workoutDetails', 
                  params: { workoutId: workout.id }
              })}
            >
              <Image source={workout.image} style={styles.cardImage} />
              <LinearGradient
                colors={['transparent', 'rgba(0,0,0,0.8)']}
                style={styles.cardOverlay}
              >
                <View style={styles.cardContent}>
                  <Text style={styles.cardTitle}>{workout.title}</Text>
                  <View style={styles.cardDetails}>
                    <View style={styles.detailItem}>
                      <Ionicons name="time-outline" size={16} color={colors.text.primary} />
                      <Text style={styles.detailText}>{workout.duration}</Text>
                    </View>
                    <View style={styles.detailItem}>
                      <Ionicons name="trending-up-outline" size={16} color={colors.text.primary} />
                      <Text style={[styles.detailText, { color: getDifficultyColor(workout.difficulty) }]}>
                        {workout.difficulty}
                      </Text>
                    </View>
                    {workout.players && (
                      <View style={styles.detailItem}>
                        <Ionicons name="person-outline" size={16} color={colors.text.primary} />
                        <Text style={styles.detailText}>{workout.players}</Text>
                      </View>
                    )}
                  </View>
                </View>
              </LinearGradient>
            </TouchableOpacity>
          ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.default,
  },
  searchContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.card,
    borderRadius: 8,
    paddingHorizontal: 12,
    marginRight: 12,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: 40,
    color: colors.text.primary,
    fontSize: 16,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background.primary,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  card: {
    width: '100%',
    height: 200,
    backgroundColor: '#1E1E1E',
    borderRadius: 12,
    marginBottom: 16,
    overflow: 'hidden',
  },
  cardImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  cardOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    padding: 16,
  },
  cardContent: {
    width: '100%',
  },
  cardTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 8,
  },
  cardDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  detailText: {
    fontSize: 14,
    color: colors.text.primary,
    marginLeft: 4,
  },
});

export default WorkoutSelectionScreen;