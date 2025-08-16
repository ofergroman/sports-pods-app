import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, SafeAreaView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '../theme/colors';
import { bleManagerService } from '../services/BLEManagerService';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, Routes } from '../types/navigation';
import Header from '../components/Header';

interface RoundResult {
  roundNumber: number;
  reactionTime: number | null;
  status: 'waiting' | 'success' | 'missed' | 'early';
}

interface GameStatusScreenProps {
  route: {
    params: {
      deviceId: string;
    };
  };
}

type GameStatusScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, Routes.GameStatus>;

type GameStatus = 'waiting' | 'active' | 'complete';

export function GameStatusScreen({ route }: GameStatusScreenProps): JSX.Element {
  const navigation = useNavigation<GameStatusScreenNavigationProp>();
  const [currentRound, setCurrentRound] = useState(1);
  const [gameStatus, setGameStatus] = useState<GameStatus>('waiting');
  const [timer, setTimer] = useState(0);
  const [roundResults, setRoundResults] = useState<RoundResult[]>([]);
  const [averageReactionTime, setAverageReactionTime] = useState(0);
  const [bestTime, setBestTime] = useState(0);
  const [connectedPods, setConnectedPods] = useState(0);
  const [totalRounds, setTotalRounds] = useState(5);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const currentRoundRef = useRef(1);

  useEffect(() => {
    currentRoundRef.current = currentRound;
  }, [currentRound]);

  useEffect(() => {
    const updateConnectedPods = () => {
      const connectedDevices = bleManagerService.getConnectedDevices();
      setConnectedPods(connectedDevices.length);
    };

    updateConnectedPods();
    const interval = setInterval(updateConnectedPods, 1000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const deviceId = route.params.deviceId;
    let mounted = true;

    const startGame = async () => {
      try {
        console.log('Starting game with device:', deviceId);
        setCurrentRound(1);
        currentRoundRef.current = 1;
        resetTimer();
        setRoundResults([]);
        setBestTime(0);
        setAverageReactionTime(0);
        setGameStatus('waiting');
        await bleManagerService.startWorkout(deviceId, 1, totalRounds);
        console.log('Game started successfully - waiting for stimulus');
      } catch (error) {
        console.error('Error starting game:', error);
        setGameStatus('waiting');
      }
    };

    startGame();

    const handleGameStatusUpdate = (data: any) => {
      if (!mounted) return;

      console.log('Received game status update:', data);
      if (data.type === 'game_status') {
        switch (data.status) {
          case 'stimulus_presented':
            resetTimer();
            setGameStatus('active');
            startTimer();
            console.log('Stimulus presented - timer started');
            break;

          case 'round_complete':
          case 'missed_tap':
          case 'early_tap':
            stopTimer();
            updateRoundResults(data);

            if (currentRoundRef.current >= totalRounds) {
              setGameStatus('complete');
            } else {
              setGameStatus('waiting');
              setCurrentRound(prev => prev + 1);
              setTimeout(() => {
                if (mounted && currentRoundRef.current < totalRounds) {
                  startNewRound(deviceId);
                }
              }, 1000);
            }
            break;

          case 'preparing_round':
            resetTimer();
            setCurrentRound(data.round || currentRoundRef.current);
            setGameStatus('waiting');
            console.log('Preparing round - timer reset');
            break;

          case 'game_started':
            setGameStatus('waiting');
            console.log('Game started - waiting for stimulus');
            break;

          case 'game_ended':
            stopTimer();
            setGameStatus('complete');
            break;

          default:
            console.warn('Unknown game status:', data.status);
        }
      }
    };

    bleManagerService.onCharacteristicUpdate((data) => {
      if (data.type === 'game_status') {
        handleGameStatusUpdate(data);
      }
    });

    return () => {
      mounted = false;
      stopTimer();
    };
  }, [route.params.deviceId]);

  const startTimer = () => {
    resetTimer();
    timerIntervalRef.current = setInterval(() => {
      setTimer(prevTimer => {
        const newTimer = prevTimer + 10;
        if (newTimer >= 3000) {
          stopTimer();
          const deviceId = route.params.deviceId;
          bleManagerService.startWorkout(deviceId, 0, 0);
          updateRoundResults({ type: 'game_status', status: 'missed_tap' });

          if (currentRoundRef.current >= totalRounds) {
            setGameStatus('complete');
          } else {
            setGameStatus('waiting');
            setCurrentRound(prev => prev + 1);
            setTimeout(() => {
              if (currentRoundRef.current < totalRounds) {
                startNewRound(deviceId);
              }
            }, 1000);
          }
          return 3000;
        }
        return newTimer;
      });
    }, 10);
  };

  const stopTimer = () => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  };

  const resetTimer = () => {
    stopTimer();
    setTimer(0);
  };

  const updateRoundResults = (data: any) => {
    const newResult: RoundResult = {
      roundNumber: currentRoundRef.current,
      reactionTime: data.reaction_time || null,
      status: data.status === 'early_tap' ? 'early' :
        data.status === 'missed_tap' ? 'missed' :
          data.reaction_time ? 'success' : 'waiting'
    };
    setRoundResults(prevResults => {
      console.log('UI updated at:', Date.now());
      const updatedResults = [...prevResults, newResult];
      console.log('Updated roundResults:', updatedResults);
      if (data.reaction_time && data.status === 'round_complete') {
        calculateStatistics(updatedResults);
      }
      return updatedResults;
    });
  };

  const calculateStatistics = (results: RoundResult[]) => {
    const validResults = results.filter(result => result.reactionTime !== null);
    const total = validResults.reduce((acc, result) => acc + (result.reactionTime || 0), 0);
    const average = total / validResults.length;
    setAverageReactionTime(Math.round(average));
    const best = Math.min(...validResults.map(result => result.reactionTime || Infinity));
    setBestTime(best);
  };

  const handleStart = async () => {
    try {
      const deviceId = route.params.deviceId;
      console.log('Starting game with device:', deviceId);

      setCurrentRound(1);
      currentRoundRef.current = 1;
      resetTimer();
      setRoundResults([]);
      setBestTime(0);
      setAverageReactionTime(0);

      setGameStatus('waiting');
      await bleManagerService.startWorkout(deviceId, 1, totalRounds);
      console.log('Game started successfully');
    } catch (error) {
      console.error('Error starting game:', error);
      setGameStatus('waiting');
    }
  };

  const handleRetry = async () => {
    const deviceId = route.params.deviceId;
    try {
      console.log('Retrying game with device:', deviceId);

      setCurrentRound(1);
      currentRoundRef.current = 1;
      setGameStatus('waiting');
      resetTimer();
      setRoundResults([]);
      setBestTime(0);
      setAverageReactionTime(0);

      await bleManagerService.startWorkout(deviceId, 1, totalRounds);
      console.log('Game restarted successfully');
    } catch (error) {
      console.error('Error retrying game:', error);
      setGameStatus('waiting');
    }
  };

  const startNewRound = async (deviceId: string) => {
    try {
      console.log('Starting new round for device:', deviceId);
      await bleManagerService.startWorkout(deviceId, 1, totalRounds);
    } catch (error) {
      console.error('Error starting new round:', error);
      setGameStatus('waiting');
    }
  };

  const formatTime = (time: number): string => {
    const milliseconds = time % 1000;
    const seconds = Math.floor(time / 1000);
    return `${seconds}.${milliseconds.toString().padStart(3, '0')}`;
  };

  const [isDeviceConnected, setIsDeviceConnected] = useState(true);

  useEffect(() => {
    const deviceId = route.params.deviceId;

    const checkDeviceConnection = async () => {
      const isConnected = await bleManagerService.isDeviceConnected(deviceId);
      setIsDeviceConnected(isConnected);
    };

    const connectionInterval = setInterval(checkDeviceConnection, 1000);

    return () => {
      clearInterval(connectionInterval);
    };
  }, [route.params.deviceId]);

  const handleBackPress = async () => {
    try {
      const deviceId = route.params.deviceId;
      await bleManagerService.startWorkout(deviceId, 0, 0);
      navigation.goBack();
    } catch (error) {
      console.error('Error handling back press:', error);
      navigation.goBack();
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <Header title="Game Status" connectedPods={connectedPods} />
      {gameStatus === 'waiting' && currentRound === 1 && (
        <View style={styles.settingsContainer}>
          <Text style={styles.settingsTitle}>Game Settings</Text>
          <View style={styles.settingsRow}>
            <Text style={styles.settingsLabel}>Number of Rounds:</Text>
            <View style={styles.roundsControl}>
              <TouchableOpacity
                style={styles.roundButton}
                onPress={() => setTotalRounds(prev => Math.max(1, prev - 1))}
              >
                <Text style={styles.roundButtonText}>-</Text>
              </TouchableOpacity>
              <Text style={styles.roundsValue}>{totalRounds}</Text>
              <TouchableOpacity
                style={styles.roundButton}
                onPress={() => setTotalRounds(prev => Math.min(10, prev + 1))}
              >
                <Text style={styles.roundButtonText}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
      <View style={styles.content}>
        <Text style={styles.title}>Reaction Time Test</Text>
        <Text style={styles.subtitle}>
          {gameStatus === 'waiting' && `Round ${currentRound} of 5`}
          {gameStatus === 'active' && `Round ${currentRound} of 5`}
          {gameStatus === 'complete' && 'Test Complete!'}
        </Text>
      </View>

      <View style={styles.timerContainer}>
        <View style={[styles.timerCircle, gameStatus === 'active' ? styles.timerActive : null]}>
          <Text style={styles.timerText}>
            {gameStatus === 'active' ? formatTime(timer) :
              gameStatus === 'complete' ? 'Done!' : 'Wait (No Tapping)'}
          </Text>
        </View>
      </View>

      <View style={styles.statsContainer}>
        <View style={styles.statItem}>
          <Text style={styles.statLabel}>Average</Text>
          <Text style={styles.statValue}>{averageReactionTime > 0 ? `${averageReactionTime}ms` : '-'}</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statLabel}>Best</Text>
          <Text style={styles.statValue}>{bestTime > 0 ? `${bestTime}ms` : '-'}</Text>
        </View>
      </View>

      <ScrollView style={styles.resultsContainer}>
        <Text style={styles.resultsTitle}>Results</Text>
        {roundResults.length === 0 ? (
          <Text style={styles.noResultsText}>No results yet</Text>
        ) : (
          roundResults.map((result, index) => (
            <View key={`${result.roundNumber}-${index}`} style={styles.resultItem}>
              <Text style={styles.resultRound}>Round {result.roundNumber}</Text>
              <Text style={styles.resultTime}>
                {result.status === 'early' ? 'Early Tap' :
                  result.status === 'missed' ? 'Missed' :
                    result.reactionTime !== null ? `${result.reactionTime}ms` : 'Waiting'}
              </Text>
            </View>
          ))
        )}
      </ScrollView>

      <View style={styles.buttonContainer}>
        {gameStatus === 'complete' && (
          <LinearGradient
            colors={[colors.button.gradient.start, colors.button.gradient.end]}
            style={styles.gradientButton}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
          >
            <TouchableOpacity style={styles.button} onPress={handleRetry}>
              <Text style={styles.buttonText}>Try Again</Text>
            </TouchableOpacity>
          </LinearGradient>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.primary,
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 30,
  },
  backButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: colors.background.card,
  },
  statusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.card,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  connectionIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  statusText: {
    color: colors.text.primary,
    fontSize: 14,
  },
  content: {
    alignItems: 'center',
    marginBottom: 30,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: colors.text.primary,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 18,
    color: colors.text.secondary,
  },
  startButton: {
    backgroundColor: colors.button.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 30,
    marginTop: 10,
  },
  startButtonText: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  timerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 30,
  },
  timerCircle: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: colors.background.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 8,
    borderColor: colors.border.default,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  timerActive: {
    borderColor: colors.button.primary,
    shadowColor: colors.button.primary,
    shadowOpacity: 0.5,
  },
  timerText: {
    fontSize: 36,
    fontWeight: 'bold',
    color: colors.text.primary,
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 30,
    backgroundColor: colors.background.card,
    padding: 20,
    borderRadius: 12,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  statItem: {
    alignItems: 'center',
    flex: 1,
  },
  statLabel: {
    fontSize: 16,
    color: colors.text.secondary,
    marginBottom: 8,
  },
  statValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text.primary,
  },
  resultsContainer: {
    flex: 1,
    backgroundColor: colors.background.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  resultsTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.text.primary,
    marginBottom: 16,
  },
  resultItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.default,
  },
  resultRound: {
    fontSize: 16,
    color: colors.text.primary,
  },
  resultTime: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text.primary,
  },
  noResultsText: {
    fontSize: 16,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  buttonContainer: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  gradientButton: {
    borderRadius: 30,
    width: '100%',
    maxWidth: 300,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  button: {
    paddingVertical: 16,
    paddingHorizontal: 32,
    alignItems: 'center',
  },
  buttonText: {
    color: colors.text.primary,
    fontSize: 18,
    fontWeight: 'bold',
  },
  settingsContainer: {
    marginBottom: 20,
  },
  settingsTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text.primary,
    marginBottom: 10,
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  settingsLabel: {
    fontSize: 16,
    color: colors.text.secondary,
    marginRight: 10,
  },
  roundsControl: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  roundButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: colors.background.card,
  },
  roundButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text.primary,
  },
  roundsValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text.primary,
    marginHorizontal: 10,
  },
});

export default GameStatusScreen;