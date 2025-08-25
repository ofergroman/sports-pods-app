import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Alert,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import { BleManager, Device, Characteristic } from 'react-native-ble-plx';

// BLE Service UUIDs - these match the ESP32 devices
const SERVICE_UUID = "12345678-1234-5678-9abc-123456789abc";
const COMMAND_CHAR_UUID = "87654321-4321-8765-cba9-876543210abc";
const STATUS_CHAR_UUID = "11111111-2222-3333-4444-555555555555";

// Game types
type GameMode = 'reactive' | 'memory' | 'competitive' | 'cascade' | 'colorMatch';
type AppScreen = 'connection' | 'gameSelection' | 'debug' | 'gameplay';

interface GameSettings {
  mode: GameMode;
  rounds: number;
  players: number;
  difficulty: 'easy' | 'medium' | 'hard';
}

interface MemoryGame {
  sequence: number[];
  playerSequence: number[];
  currentStep: number;
  showingSequence: boolean;
}

interface CompetitiveGame {
  player1Score: number;
  player2Score: number;
  currentPlayer: 1 | 2;
  player1Color: string;
  player2Color: string;
}

interface SportsPod {
  id: number;
  name: string;
  device: Device;
  connected: boolean;
  batteryLevel?: number;
  workoutState?: number;
  workoutTime?: number;
  calories?: number;
  commandCharacteristic?: Characteristic;
  statusCharacteristic?: Characteristic;
}

interface WorkoutSession {
  isActive: boolean;
  startTime?: number;
  duration: number;
  type: string;
  phase: 'warmup' | 'active' | 'rest' | 'cooldown' | 'complete';
  totalCalories: number;
}

interface ReactiveTraining {
  isActive: boolean;
  round: number; // Current round number (1-indexed, 1 = first round, 2 = second round, etc.)
  totalRounds: number;
  currentTargetId?: number;
  successCount: number;
  missedCount: number;
  averageReactionTime: number;
  lastReactionTime?: number;
  totalReactionTime: number;
  startTime?: number;
  // Pre-generated deterministic activation order of pod IDs to avoid repeats/"skips"
  sequence?: number[];
}

export default function App() {
  // Configuration constants - now controllable from the app
  const [roundDelayMs, setRoundDelayMs] = useState(100); // Delay between rounds
  const [tapTimeoutMs, setTapTimeoutMs] = useState(500);  // How long pod stays lit
  
  // Game mode state
  const [gameSettings, setGameSettings] = useState<GameSettings>({
    mode: 'reactive',
    rounds: 10,
    players: 1,
    difficulty: 'medium'
  });
  const [memoryGame, setMemoryGame] = useState<MemoryGame>({
    sequence: [],
    playerSequence: [],
    currentStep: 0,
    showingSequence: false
  });
  const [competitiveGame, setCompetitiveGame] = useState<CompetitiveGame>({
    player1Score: 0,
    player2Score: 0,
    currentPlayer: 1,
    player1Color: '#FF0000', // Red
    player2Color: '#0000FF'  // Blue
  });
  
  const [bleManager] = useState(new BleManager());
  const [isScanning, setIsScanning] = useState(false);
  const [pods, setPods] = useState<SportsPod[]>([]);
  const [connectedCount, setConnectedCount] = useState(0);
  const [workoutSession, setWorkoutSession] = useState<WorkoutSession>({
    isActive: false,
    duration: 0,
    type: 'Basic Workout',
    phase: 'warmup',
    totalCalories: 0,
  });

  const [reactiveTraining, setReactiveTraining] = useState<ReactiveTraining>({
    isActive: false,
    round: 0, // 0 = not started, 1 = first round, 2 = second round, etc.
    totalRounds: 10,
    successCount: 0,
    missedCount: 0,
    averageReactionTime: 0,
    totalReactionTime: 0,
    sequence: [],
  });

  const [currentTimeout, setCurrentTimeout] = useState<NodeJS.Timeout | null>(null);
  const [debugMode, setDebugMode] = useState(false);
  const [currentScreen, setCurrentScreen] = useState<AppScreen>('connection');
  const processingResultRef = useRef(false);

  useEffect(() => {
    const requestPermissions = async () => {
      const state = await bleManager.state();
      console.log('BLE state:', state);
      
      if (state === 'PoweredOn') {
        console.log('BLE is ready');
      }
    };
    
    requestPermissions();

    return () => {
      bleManager.destroy();
    };
  }, []);

  // Workout timer effect
  useEffect(() => {
    let interval: NodeJS.Timeout;
    
    if (workoutSession.isActive && workoutSession.startTime) {
      interval = setInterval(() => {
        const elapsed = Math.floor((Date.now() - workoutSession.startTime!) / 1000);
        setWorkoutSession(prev => ({ ...prev, duration: elapsed }));
      }, 1000);
    }
    
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [workoutSession.isActive, workoutSession.startTime]);

    // Reactive training trigger effect
  useEffect(() => {
    if (reactiveTraining.isActive && reactiveTraining.round < reactiveTraining.totalRounds) {
      console.log('Reactive training is active, round:', reactiveTraining.round);
      
      // Start first round only when round is 0 and we're not already processing
      if (reactiveTraining.round === 0 && !processingResultRef.current) {
        console.log('Starting first round...');
        activateRandomPod();
      }
    }
  }, [reactiveTraining.isActive, reactiveTraining.round]);

    const startScan = () => {
    if (isScanning) return;
    
    setIsScanning(true);
    console.log('Starting BLE scan for Sports Pods...');
    
    const foundDevices = new Set<string>(); // Track found devices to avoid duplicates
    
    bleManager.startDeviceScan(null, null, (error, device) => {
      if (error) {
        console.error('Scan error:', error);
        setIsScanning(false);
        return;
      }
      
      if (device && device.name && device.name.includes('WorkoutDevice_')) {
        // Check if we already found this device
        if (!foundDevices.has(device.id)) {
          console.log('Found Sports Pod:', device.name);
          foundDevices.add(device.id);
          
          // Connect to this device but keep scanning for more
          connectToPod(device);
        }
      }
    });
    
    // Stop scanning after 10 seconds
    setTimeout(() => {
      if (isScanning) {
        bleManager.stopDeviceScan();
        setIsScanning(false);
        console.log(`Scan completed - found ${foundDevices.size} pod(s)`);
      }
    }, 10000);
  };

  const connectToPod = async (device: Device) => {
    try {
      console.log(`Connecting to Sports Pod: ${device.name}`);
      
      const connectedDevice = await device.connect();
      console.log(`Connected to ${device.name}`);
      
      const services = await connectedDevice.discoverAllServicesAndCharacteristics();
      const characteristics = await services.characteristicsForService(SERVICE_UUID);
      
      const commandChar = characteristics.find(c => c.uuid === COMMAND_CHAR_UUID);
      const statusChar = characteristics.find(c => c.uuid === STATUS_CHAR_UUID);
      
      if (commandChar && statusChar) {
        // Monitor status updates
        statusChar.monitor((error, characteristic) => {
          if (error) {
            console.error('Monitor error:', error);
            return;
          }
          
          if (characteristic?.value) {
            try {
              const data = JSON.parse(atob(characteristic.value));
              console.log('Received status:', data);
              if (data.type === 'tap_result') {
                console.log('🎯 TAP RESULT RECEIVED:', data);
              }
              updatePodStatus(device.id, data);
            } catch (e) {
              console.error('Parse error:', e);
            }
          }
        });
        
        // Extract device ID from name
        const deviceIdMatch = device.name?.match(/WorkoutDevice_(\d+)/);
        const deviceId = deviceIdMatch ? parseInt(deviceIdMatch[1]) : Math.floor(Math.random() * 1000) + 100; // Use random ID if can't parse
        
        console.log(`Extracted device ID: ${deviceId} from name: ${device.name}`);
        
        const sportsPod: SportsPod = {
          id: deviceId,
          name: device.name || `Sports Pod ${deviceId}`,
          device,
          connected: true,
          commandCharacteristic: commandChar,
          statusCharacteristic: statusChar,
          workoutState: 0, // IDLE
        };
        
        setPods(prev => {
          console.log(`Adding/updating pod ${deviceId}. Current pods:`, prev.map(p => ({id: p.id, name: p.name})));
          const existing = prev.find(d => d.device.id === device.id);
          if (existing) {
            console.log(`Updating existing pod with device.id ${device.id}`);
            return prev.map(d => d.device.id === device.id ? sportsPod : d);
          } else {
            console.log(`Adding new pod ${deviceId}`);
            return [...prev, sportsPod];
          }
        });        setConnectedCount(prev => prev + 1);
        
        // Request device status
        await sendCommand(commandChar, { type: 'get_workout_status' });
        
        console.log(`Sports Pod ${device.name} ready`);
        
      } else {
        console.error('Required characteristics not found');
        await connectedDevice.cancelConnection();
      }
      
    } catch (error) {
      console.error(`Connection error to ${device.name}:`, error);
      Alert.alert('Connection Error', `Failed to connect to ${device.name}: ${error}`);
    }
    
    // Don't set isScanning to false here - let the timeout handle it
    // This allows scanning to continue for more devices
  };

  const updatePodStatus = (deviceId: string, status: any) => {
    // Handle tap results for reactive training
    if (status.type === 'tap_result') {
      console.log('🚀 CALLING handleTapResult with:', status);
      handleTapResult(status);
      return;
    }

    setPods(prev => prev.map(pod => {
      if (pod.device.id === deviceId) {
        return {
          ...pod,
          batteryLevel: status.battery || pod.batteryLevel,
          workoutState: status.state !== undefined ? status.state : pod.workoutState,
          workoutTime: status.workout_time || pod.workoutTime,
          calories: status.calories || pod.calories,
          connected: status.connected !== undefined ? status.connected : pod.connected
        };
      }
      return pod;
    }));
    
    // Update total calories in workout session
    if (status.calories) {
      setWorkoutSession(prev => ({
        ...prev,
        totalCalories: pods.reduce((sum, pod) => sum + (pod.calories || 0), 0)
      }));
    }
  };

  const handleTapResult = (result: any) => {
    console.log('=== handleTapResult called ===');
    console.log('result:', result);
    console.log('result.success:', result.success);
    console.log('result.source:', result.source || 'ESP32'); // Track source of result
    console.log('reactiveTraining.isActive:', reactiveTraining.isActive);
    console.log('Current reactive training state:', reactiveTraining);
    console.log('processingResultRef.current:', processingResultRef.current);
    console.log('Expected device ID:', reactiveTraining.currentTargetId, 'Result device ID:', result.device_id);
    
    // Only check if we've completed all rounds - ESP32 only sends tap results during workouts
    if (reactiveTraining.round > reactiveTraining.totalRounds) {
      console.log('❌ WORKOUT COMPLETE - ignoring tap result');
      return;
    }

    // Only process results from the currently targeted pod (if we have a target set)
    if (reactiveTraining.currentTargetId && result.device_id !== reactiveTraining.currentTargetId) {
      console.log('❌ RESULT FROM WRONG DEVICE - ignoring tap result from device', result.device_id);
      return;
    }

    // Prevent duplicate processing for the same round
    if (processingResultRef.current) {
      console.log('❌ ALREADY PROCESSING A RESULT - ignoring duplicate');
      return;
    }

    processingResultRef.current = true;

    // Clear the safety fallback timeout since we got a real result from ESP32
    if (currentTimeout) {
      clearTimeout(currentTimeout);
      setCurrentTimeout(null);
      console.log('🔄 Cleared safety fallback timeout - ESP32 result received');
    } else {
      console.log('🔄 No timeout to clear (timeout was null)');
    }

    setReactiveTraining(prev => {
      console.log('📊 UPDATING REACTIVE TRAINING STATE');
      console.log('Previous state:', prev);
      console.log('Previous successCount:', prev.successCount);
      console.log('Previous missedCount:', prev.missedCount);
      console.log('Total processed so far:', prev.successCount + prev.missedCount);
      
      const newSuccessCount = result.success === true ? prev.successCount + 1 : prev.successCount;
      const newMissedCount = result.success === true ? prev.missedCount : prev.missedCount + 1;
      const newTotalReactionTime = result.success ? prev.totalReactionTime + result.reaction_time : prev.totalReactionTime;
      const newAverageReactionTime = newSuccessCount > 0 ? newTotalReactionTime / newSuccessCount : 0;

      console.log('New successCount:', newSuccessCount);
      console.log('New missedCount:', newMissedCount);
      console.log(`✅ Round ${prev.round} completed. Success: ${result.success}, New totals: ${newSuccessCount}/${prev.totalRounds}`);

      // Check if workout is complete
      console.log(`Checking completion: prev.round=${prev.round}, prev.totalRounds=${prev.totalRounds}, condition=${prev.round >= prev.totalRounds}`);
      console.log(`Also checking by count: ${newSuccessCount + newMissedCount} >= ${prev.totalRounds} = ${newSuccessCount + newMissedCount >= prev.totalRounds}`);
      
      if (newSuccessCount + newMissedCount >= prev.totalRounds) {
        console.log('Workout complete!');
        
        // Clear any pending timeouts immediately
        if (currentTimeout) {
          clearTimeout(currentTimeout);
          setCurrentTimeout(null);
          console.log('Cleared pending timeout on workout completion');
        }
        
        // End workout session immediately to prevent further processing
        setTimeout(() => {
          setWorkoutSession(prevSession => ({ ...prevSession, isActive: false }));
          setReactiveTraining(prevReactive => ({ ...prevReactive, isActive: false }));
        }, 100); // Very short delay to ensure state update happens
        
        // Show completion alert only once using a flag
        if (!processingResultRef.current) {
          processingResultRef.current = true; // Use this as a "completion shown" flag
          Alert.alert(
            'Workout Complete!', 
            `Great job! ${newSuccessCount}/${prev.totalRounds} hits with ${Math.round(newAverageReactionTime)}ms average reaction time.`
          );
        }
        
        // Return final state for completed workout
        return {
          ...prev,
          successCount: newSuccessCount,
          missedCount: newMissedCount,
          totalReactionTime: newTotalReactionTime,
          averageReactionTime: Math.round(newAverageReactionTime),
          lastReactionTime: result.success ? result.reaction_time : undefined,
          currentTargetId: undefined,
        };
      } else {
        // Continue to next round
        console.log(`Scheduling next round in ${roundDelayMs}ms...`);
        const nextTimeout = setTimeout(() => {
          console.log('Timeout triggered, calling activateRandomPod...');
          activateRandomPod();
        }, roundDelayMs); // Configurable delay between rounds
        setCurrentTimeout(nextTimeout);
        
        // Reset processing flag immediately after queuing state update
        processingResultRef.current = false;
        
        // Return continuing state
        return {
          ...prev,
          successCount: newSuccessCount,
          missedCount: newMissedCount,
          totalReactionTime: newTotalReactionTime,
          averageReactionTime: Math.round(newAverageReactionTime),
          lastReactionTime: result.success ? result.reaction_time : undefined,
          currentTargetId: undefined, // Clear the current target
        };
      }
    });

    console.log(`Tap result: ${result.success ? 'SUCCESS' : 'MISSED'} - ${result.reaction_time}ms`);
  };

  const connectToDevice = async (device: Device) => {
    try {
      console.log(`Connecting to ${device.name}...`);
      
      const connectedDevice = await device.connect();
      console.log(`Connected to ${device.name}`);
      
      await connectedDevice.discoverAllServicesAndCharacteristics();
      
      const services = await connectedDevice.services();
      console.log(`Found ${services.length} services on ${device.name}`);
      
      let commandChar: Characteristic | undefined;
      let statusChar: Characteristic | undefined;
      
      for (const service of services) {
        if (service.uuid.toLowerCase() === SERVICE_UUID.toLowerCase()) {
          const characteristics = await service.characteristics();
          console.log(`Found ${characteristics.length} characteristics in service`);
          
          for (const char of characteristics) {
            console.log(`Characteristic: ${char.uuid}`);
            if (char.uuid.toLowerCase() === COMMAND_CHAR_UUID.toLowerCase()) {
              commandChar = char;
              console.log('Found command characteristic');
            } else if (char.uuid.toLowerCase() === STATUS_CHAR_UUID.toLowerCase()) {
              statusChar = char;
              console.log('Found status characteristic');
              
              // Subscribe to status notifications
              await char.monitor((error, characteristic) => {
                if (error) {
                  console.error('Monitor error:', error);
                  return;
                }
                if (characteristic?.value) {
                  const data = atob(characteristic.value);
                  console.log(`Status from ${device.name}:`, data);
                  try {
                    const status = JSON.parse(data);
                    updatePodStatus(device.id, status);
                  } catch (e) {
                    console.log('Non-JSON status:', data);
                  }
                }
              });
            }
          }
          break;
        }
      }
      
      if (commandChar && statusChar) {
        // Set up status monitoring
        statusChar.monitor((error, characteristic) => {
          if (error) {
            console.error('Monitoring error:', error);
            return;
          }
          if (characteristic?.value) {
            const data = atob(characteristic.value);
            console.log(`Status from ${device.name}:`, data);
            try {
              const status = JSON.parse(data);
              updatePodStatus(device.id, status);
            } catch (e) {
              console.error('Parse error:', e);
            }
          }
        });
        
        // Extract device ID from name
        const deviceIdMatch = device.name?.match(/WorkoutDevice_(\d+)/);
        const deviceId = deviceIdMatch ? parseInt(deviceIdMatch[1]) : pods.length + 1;
        
        const sportsPod: SportsPod = {
          id: deviceId,
          name: device.name || `Sports Pod ${deviceId}`,
          device,
          connected: true,
          commandCharacteristic: commandChar,
          statusCharacteristic: statusChar,
          workoutState: 0, // IDLE
        };
        
        setPods(prev => {
          const existing = prev.find(d => d.device.id === device.id);
          if (existing) {
            return prev.map(d => d.device.id === device.id ? sportsPod : d);
          } else {
            return [...prev, sportsPod];
          }
        });
        
        setConnectedCount(prev => prev + 1);
        
        // Request device status
        await sendCommand(commandChar, { type: 'get_workout_status' });
        
        console.log(`Sports Pod ${device.name} ready`);
        
      } else {
        console.error('Required characteristics not found');
        await connectedDevice.cancelConnection();
      }
      
    } catch (error) {
      console.error(`Connection error to ${device.name}:`, error);
      Alert.alert('Connection Error', `Failed to connect to ${device.name}: ${error}`);
    }
    
    // Don't set isScanning to false here - let the timeout handle it
    // This allows scanning to continue for more devices
  };

  const sendCommand = async (characteristic: Characteristic, command: any) => {
    try {
      const commandString = JSON.stringify(command);
      const base64Command = btoa(commandString);
      await characteristic.writeWithResponse(base64Command);
      console.log('Command sent:', commandString);
    } catch (error) {
      console.error('Send command error:', error);
    }
  };

  // Sports App Workout Functions
  const startWorkout = async (workoutType: string = 'Reactive Training') => {
    const connectedPods = pods.filter(p => p.connected);
    if (connectedPods.length === 0) {
      Alert.alert('No Connected Pods', 'Please connect some pods before starting a workout.');
      return;
    }

    // Check pod requirements for specific game modes
    if (gameSettings.mode === 'memory' || gameSettings.mode === 'cascade') {
      if (connectedPods.length < 3) {
        Alert.alert('Not Enough Pods', `${gameSettings.mode} mode requires at least 3 connected pods.`);
        return;
      }
    } else if (gameSettings.mode === 'competitive' || gameSettings.mode === 'colorMatch') {
      if (connectedPods.length < 2) {
        Alert.alert('Not Enough Pods', `${gameSettings.mode} mode requires at least 2 connected pods.`);
        return;
      }
    }

    // Clear any existing timeouts
    if (currentTimeout) {
      clearTimeout(currentTimeout);
      setCurrentTimeout(null);
    }

    // Reset processing flag
    processingResultRef.current = false;

    // Start workout with selected game mode
    const gameTypeMap = {
      reactive: 'Reactive Training',
      memory: 'Memory Game',
      competitive: 'Competitive Mode',
      cascade: 'Cascade Challenge',
      colorMatch: 'Color Match'
    };

    setWorkoutSession({
      isActive: true,
      startTime: Date.now(),
      duration: 0,
      type: gameTypeMap[gameSettings.mode] || workoutType,
      phase: 'active',
      totalCalories: 0,
    });

    // Reset all reactive training stats when starting new workout
    // Build deterministic activation sequence so each pod is used before repeats
    const podIds = connectedPods.map(p=>p.id);
    const totalRounds = gameSettings.rounds;
    const sequence: number[] = [];
    while (sequence.length < totalRounds && podIds.length > 0) {
      // Shuffle a copy of podIds for the next cycle
      const shuffled = [...podIds].sort(()=>Math.random()-0.5);
      for (const id of shuffled) {
        if (sequence.length < totalRounds) sequence.push(id);
      }
    }
    console.log('Generated activation sequence:', sequence);

    setReactiveTraining({
      isActive: true,
      round: 0, // Will become 1 when first round starts
      totalRounds: totalRounds,
      currentTargetId: undefined,
      successCount: 0,
      missedCount: 0,
      averageReactionTime: 0,
      lastReactionTime: undefined,
      totalReactionTime: 0,
      startTime: Date.now(),
      sequence,
    });

    // Start reactive training on all pods
    console.log(`Starting reactive training on ${pods.length} pods`);
    for (const pod of pods) {
      if (pod.connected && pod.commandCharacteristic) {
        console.log(`Sending start_reactive to pod ${pod.id} (${pod.name})`);
        await sendCommand(pod.commandCharacteristic, {
          type: 'workout_command',
          action: 'start_reactive'
        });
      } else {
        console.log(`Pod ${pod.id} not ready - connected: ${pod.connected}, hasCharacteristic: ${!!pod.commandCharacteristic}`);
      }
    }

    console.log('Workout started, reactive training state set');
    
    // Auto-navigate to gameplay screen when workout starts
    setCurrentScreen('gameplay');
    
    // Initialize specific game mode
    switch (gameSettings.mode) {
      case 'memory':
        await startMemoryGame();
        break;
      case 'competitive':
        await startCompetitiveGame();
        break;
      case 'cascade':
        await startCascadeGame();
        break;
      default:
        // For reactive and colorMatch, use normal activation
        break;
    }
  };

  const stopWorkout = async () => {
    // Clear any active timeouts
    if (currentTimeout) {
      clearTimeout(currentTimeout);
      setCurrentTimeout(null);
    }

    // Reset processing flag
    processingResultRef.current = false;

    // Stop workout but keep reactive training stats visible
    setWorkoutSession(prev => ({ ...prev, isActive: false }));
    setReactiveTraining(prev => ({ ...prev, isActive: false, currentTargetId: undefined }));

    // Send stop reactive training to all pods
    for (const pod of pods) {
      if (pod.connected && pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, {
          type: 'workout_command',
          action: 'stop_reactive'
        });
      }
    }
  };

  const enableDebugMode = async () => {
    setDebugMode(true);
    console.log('Debug mode enabled - piezo sensors will light up LEDs');
    
    // Send debug mode command to all pods
    for (const pod of pods) {
      if (pod.connected && pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, {
          type: 'workout_command',
          action: 'enable_debug'
        });
      }
    }
  };

  const disableDebugMode = async () => {
    setDebugMode(false);
    console.log('Debug mode disabled');
    
    // Send stop debug mode command to all pods
    for (const pod of pods) {
      if (pod.connected && pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, {
          type: 'workout_command',
          action: 'disable_debug'
        });
      }
    }
  };

  const setWorkoutPhase = async (phase: 'warmup' | 'active' | 'rest' | 'cooldown' | 'complete') => {
    setWorkoutSession(prev => ({ ...prev, phase }));

    const stateMap = {
      'warmup': 1,
      'active': 2,
      'rest': 3,
      'cooldown': 4,
      'complete': 5
    };

    // Send phase change to all pods
    for (const pod of pods) {
      if (pod.connected && pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, {
          type: 'workout_command',
          action: 'set_state',
          state: stateMap[phase]
        });
      }
    }
  };

  const sendSyncPattern = async () => {
    const timestamp = Date.now();
    for (const pod of pods) {
      if (pod.connected && pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, {
          type: 'workout_command',
          action: 'sync_pattern',
          device_count: pods.length,
          timestamp: timestamp
        });
      }
    }
  };

  const disconnectPod = async (podId: number) => {
    const pod = pods.find(p => p.id === podId);
    if (pod) {
      try {
        await pod.device.cancelConnection();
        setPods(prev => prev.filter(p => p.id !== podId));
        setConnectedCount(prev => prev - 1);
        console.log(`Disconnected from ${pod.name}`);
      } catch (error) {
        console.error('Disconnect error:', error);
      }
    }
  };

  const disconnectAll = async () => {
    for (const pod of pods) {
      await pod.device.cancelConnection();
    }
    setPods([]);
    setConnectedCount(0);
  };

  const refreshPods = async () => {
    // Send status request to all connected pods
    for (const pod of pods) {
      if (pod.connected && pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, { type: 'get_workout_status' });
      }
    }
  };

  // Debug functions
  const clearAllTimeouts = () => {
    console.log('=== clearAllTimeouts called ===');
    if (currentTimeout) {
      clearTimeout(currentTimeout);
      setCurrentTimeout(null);
      console.log('✅ Cleared active timeout');
    } else {
      console.log('ℹ️ No active timeout to clear');
    }
    
    // Also ensure reactive training is properly stopped
    setReactiveTraining(prev => ({
      ...prev,
      isActive: false,
      round: 0,
      currentTargetId: undefined,
    }));
    
    setWorkoutSession(prev => ({
      ...prev,
      isActive: false,
    }));
    
    console.log('✅ Reset workout and reactive training states');
  };

  const debugPodsState = () => {
    console.log('=== debugPodsState called ===');
    console.log('Total pods in state:', pods.length);
    console.log('Pods details:');
    pods.forEach((pod, index) => {
      console.log(`  ${index}: pod.id=${pod.id}, device.id=${pod.device.id}, name=${pod.name}, connected=${pod.connected}`);
    });
    
    // Check for duplicates
    const podIds = pods.map(p => p.id);
    const deviceIds = pods.map(p => p.device.id);
    const duplicatePodIds = podIds.filter((id, index) => podIds.indexOf(id) !== index);
    const duplicateDeviceIds = deviceIds.filter((id, index) => deviceIds.indexOf(id) !== index);
    
    if (duplicatePodIds.length > 0) {
      console.warn('🚨 Duplicate pod.id values found:', duplicatePodIds);
    }
    if (duplicateDeviceIds.length > 0) {
      console.warn('🚨 Duplicate device.id values found:', duplicateDeviceIds);
    }
    
    if (duplicatePodIds.length === 0 && duplicateDeviceIds.length === 0) {
      console.log('✅ No duplicate IDs found');
    }
  };

  const clearDuplicatePods = () => {
    console.log('=== clearDuplicatePods called ===');
    setPods(prev => {
      // Remove duplicates based on device.id (keep the most recent)
      const uniquePods = prev.filter((pod, index, self) => 
        index === self.findIndex(p => p.device.id === pod.device.id)
      );
      
      console.log(`Removed ${prev.length - uniquePods.length} duplicate pods`);
      console.log('Remaining pods:', uniquePods.map(p => ({id: p.id, deviceId: p.device.id, name: p.name})));
      
      return uniquePods;
    });
    
    setConnectedCount(pods.filter(p => p.connected).length);
  };

  const requestDeviceInfo = async () => {
    console.log('=== requestDeviceInfo called ===');
    const connectedPods = pods.filter(pod => pod.connected);
    console.log(`Requesting device info from ${connectedPods.length} connected pods`);
    
    for (const pod of connectedPods) {
      if (pod.commandCharacteristic) {
        try {
          console.log(`Requesting device info from pod ${pod.id} (${pod.name})`);
          await sendCommand(pod.commandCharacteristic, { 
            type: 'get_device_info'
          });
        } catch (error) {
          console.error(`Failed to request info from pod ${pod.id}:`, error);
        }
      }
    }
  };

  const testLEDHardware = async (podId: number) => {
    console.log(`=== testLEDHardware called for pod ${podId} ===`);
    const pod = pods.find(p => p.id === podId && p.connected);
    
    if (!pod?.commandCharacteristic) {
      Alert.alert('Error', `Pod ${podId} not found or not connected`);
      return;
    }

    try {
      // Send a direct LED command to test hardware
      await sendCommand(pod.commandCharacteristic, {
        type: 'led_command',
        pattern: 'solid',
        color: 0x00FF00, // Green
        duration: 2000
      });
      
      Alert.alert('LED Test', `Sent green LED command to Pod ${podId}. Check if LEDs light up.`);
    } catch (error) {
      console.error(`Failed to test LED on pod ${podId}:`, error);
      Alert.alert('Error', `Failed to test LED on pod ${podId}: ${error}`);
    }
  };

  const lightUpAllPods = async () => {
    console.log('=== lightUpAllPods called ===');
    const connectedPods = pods.filter(pod => pod.connected && pod.commandCharacteristic);
    console.log(`Lighting up ${connectedPods.length} connected pods`);
    
    for (const pod of connectedPods) {
      if (!pod.commandCharacteristic) continue;
      
      try {
        console.log(`Lighting up pod ${pod.id} (${pod.name})`);
        await sendCommand(pod.commandCharacteristic, { 
          type: 'workout_command', 
          action: 'activate_for_tap',
          timeout: 5000  // 5 seconds for debug testing
        });
        console.log(`✅ Pod ${pod.id} lit up successfully`);
      } catch (error) {
        console.error(`❌ Failed to light up pod ${pod.id}:`, error);
      }
    }
    console.log('=== lightUpAllPods completed ===');
  };

  const turnOffAllPods = async () => {
    console.log('=== turnOffAllPods called ===');
    const connectedPods = pods.filter(pod => pod.connected && pod.commandCharacteristic);
    console.log(`Turning off ${connectedPods.length} connected pods`);
    
    for (const pod of connectedPods) {
      if (!pod.commandCharacteristic) continue;
      
      try {
        console.log(`Turning off pod ${pod.id} (${pod.name})`);
        await sendCommand(pod.commandCharacteristic, { 
          type: 'workout_command', 
          action: 'deactivate_for_tap' 
        });
        console.log(`✅ Pod ${pod.id} turned off successfully`);
      } catch (error) {
        console.error(`❌ Failed to turn off pod ${pod.id}:`, error);
      }
    }
    console.log('=== turnOffAllPods completed ===');
  };

  const testIndividualPod = async (podId: number) => {
    console.log(`=== testIndividualPod called for pod ${podId} ===`);
    const pod = pods.find(p => p.id === podId && p.connected);
    
    if (!pod) {
      console.log(`Pod ${podId} not found or not connected`);
      Alert.alert('Error', `Pod ${podId} not found or not connected`);
      return;
    }

    if (!pod.commandCharacteristic) {
      console.log(`Pod ${podId} has no command characteristic`);
      Alert.alert('Error', `Pod ${podId} has no command characteristic`);
      return;
    }

    try {
      console.log(`Testing pod ${pod.id} (${pod.name})`);
      // Light up for 2 seconds, then turn off
      await sendCommand(pod.commandCharacteristic, { 
        type: 'workout_command', 
        action: 'activate_for_tap',
        timeout: 2000  // 2 seconds for individual test
      });
      
      setTimeout(async () => {
        await sendCommand(pod.commandCharacteristic!, { 
          type: 'workout_command', 
          action: 'deactivate_for_tap' 
        });
      }, 2000);
      
      Alert.alert('Test', `Pod ${pod.id} should light up for 2 seconds`);
    } catch (error) {
      console.error(`Failed to test pod ${podId}:`, error);
      Alert.alert('Error', `Failed to test pod ${podId}: ${error}`);
    }
  };

  // ============ GAME MODE FUNCTIONS ============
  
  const startMemoryGame = async () => {
    if (pods.filter(p => p.connected).length < 3) {
      Alert.alert('Error', 'Need at least 3 connected pods for memory game');
      return;
    }
    
    const initialSequence = [pods[Math.floor(Math.random() * Math.min(3, pods.length))].id];
    setMemoryGame({
      sequence: initialSequence,
      playerSequence: [],
      currentStep: 0,
      showingSequence: true
    });
    
    setGameSettings(prev => ({...prev, mode: 'memory'}));
    setReactiveTraining(prev => ({
      ...prev,
      isActive: true,
      round: 1,
      totalRounds: gameSettings.rounds
    }));
    
    await showMemorySequence(initialSequence);
  };
  
  const showMemorySequence = async (sequence: number[]) => {
    console.log('Showing memory sequence:', sequence);
    
    for (let i = 0; i < sequence.length; i++) {
      const podId = sequence[i];
      const pod = pods.find(p => p.id === podId && p.connected);
      
      if (pod?.commandCharacteristic) {
        // Light up pod with green color for memory sequence
        await sendCommand(pod.commandCharacteristic, {
          type: 'workout_command',
          action: 'activate_for_tap',
          timeout: 1000,
          color: '#00FF00' // Green for sequence display
        });
        
        // Wait for pod to turn off before next one
        await new Promise(resolve => setTimeout(resolve, 1200));
      }
    }
    
    // Now wait for player input
    setMemoryGame(prev => ({...prev, showingSequence: false}));
    Alert.alert('Memory Game', 'Now repeat the sequence by tapping the pods!');
  };
  
  const startCompetitiveGame = async () => {
    if (pods.filter(p => p.connected).length < 2) {
      Alert.alert('Error', 'Need at least 2 connected pods for competitive mode');
      return;
    }
    
    setCompetitiveGame({
      player1Score: 0,
      player2Score: 0,
      currentPlayer: 1,
      player1Color: '#FF0000', // Red
      player2Color: '#0000FF'  // Blue
    });
    
    setGameSettings(prev => ({...prev, mode: 'competitive', players: 2}));
    setReactiveTraining(prev => ({
      ...prev,
      isActive: true,
      round: 1,
      totalRounds: gameSettings.rounds
    }));
    
    Alert.alert('Competitive Mode', 'Player 1 = Red, Player 2 = Blue\nFirst to tap wins the point!');
    activateCompetitivePod();
  };
  
  const activateCompetitivePod = async () => {
    const connectedPods = pods.filter(p => p.connected);
    if (connectedPods.length === 0) return;
    
    const randomPod = connectedPods[Math.floor(Math.random() * connectedPods.length)];
    
    if (randomPod.commandCharacteristic) {
      // Light up with white color for competitive mode
      await sendCommand(randomPod.commandCharacteristic, {
        type: 'workout_command',
        action: 'activate_for_tap',
        timeout: tapTimeoutMs,
        color: '#FFFFFF' // White for competitive
      });
    }
  };
  
  const startCascadeGame = async () => {
    if (pods.filter(p => p.connected).length < 3) {
      Alert.alert('Error', 'Need at least 3 connected pods for cascade mode');
      return;
    }
    
    setGameSettings(prev => ({...prev, mode: 'cascade'}));
    setReactiveTraining(prev => ({
      ...prev,
      isActive: true,
      round: 1,
      totalRounds: gameSettings.rounds
    }));
    
    Alert.alert('Cascade Mode', 'Chase the lights! Hit them in sequence!');
    activateCascade();
  };
  
  const activateCascade = async () => {
    const connectedPods = pods.filter(p => p.connected);
    if (connectedPods.length < 3) return;
    
    // Activate 3 pods in sequence with short delays
    for (let i = 0; i < 3; i++) {
      const pod = connectedPods[i];
      if (pod.commandCharacteristic) {
        setTimeout(async () => {
          await sendCommand(pod.commandCharacteristic!, {
            type: 'workout_command',
            action: 'activate_for_tap',
            timeout: tapTimeoutMs + 200, // Slightly longer for cascade
            color: '#FF8000' // Orange for cascade
          });
        }, i * 300); // 300ms delay between each pod
      }
    }
  };

  const activateRandomPod = async () => {
    console.log('=== activateRandomPod called ===');
    
    // Check if we're already processing a result
    if (processingResultRef.current) {
      console.log('Skipping activation - already processing a result');
      return;
    }
    
    // Get current reactive training state at the time of execution
    const currentReactiveTraining = reactiveTraining;
    console.log('reactiveTraining.isActive:', currentReactiveTraining.isActive);
    console.log('reactiveTraining.round:', currentReactiveTraining.round);
    console.log('reactiveTraining.totalRounds:', currentReactiveTraining.totalRounds);
    console.log('Current game mode:', gameSettings.mode);
    
    // Dispatch to appropriate game mode
    switch (gameSettings.mode) {
      case 'memory':
        if (memoryGame.showingSequence) return; // Don't interrupt sequence display
        return activateMemoryMode();
      case 'competitive':
        return activateCompetitivePod();
      case 'cascade':
        return activateCascade();
      case 'colorMatch':
        return activateColorMatch();
      default:
        return activateReactiveMode();
    }
  };
  
  const activateMemoryMode = async () => {
    // Memory game logic is handled separately through showMemorySequence
    console.log('Memory mode - waiting for player input');
  };
  
  const activateColorMatch = async () => {
    const connectedPods = pods.filter(p => p.connected);
    if (connectedPods.length === 0) return;
    
    const colors = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00']; // Red, Green, Blue, Yellow
    const targetColor = colors[Math.floor(Math.random() * colors.length)];
    
    // Light up 2-3 pods with different colors, only one correct
    const podsToLight = connectedPods.slice(0, Math.min(3, connectedPods.length));
    
    for (let i = 0; i < podsToLight.length; i++) {
      const pod = podsToLight[i];
      const color = i === 0 ? targetColor : colors[(colors.indexOf(targetColor) + i) % colors.length];
      
      if (pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, {
          type: 'workout_command',
          action: 'activate_for_tap',
          timeout: tapTimeoutMs,
          color: color
        });
      }
    }
    
    Alert.alert('Color Match', `Only hit the ${getColorName(targetColor)} pod!`);
  };
  
  const getColorName = (hex: string): string => {
    const colorMap: {[key: string]: string} = {
      '#FF0000': 'red',
      '#00FF00': 'green',
      '#0000FF': 'blue',
      '#FFFF00': 'yellow'
    };
    return colorMap[hex] || 'unknown';
  };
  
  const activateReactiveMode = async () => {
    // Original reactive training logic
    const currentReactiveTraining = reactiveTraining;
    console.log('Checking condition: round > totalRounds =', reactiveTraining.round > reactiveTraining.totalRounds);
    
    if (!currentReactiveTraining.isActive || currentReactiveTraining.round > currentReactiveTraining.totalRounds) {
      console.log('Exiting early - inactive or rounds complete');
      console.log('isActive:', currentReactiveTraining.isActive);
      console.log('round > totalRounds:', currentReactiveTraining.round > currentReactiveTraining.totalRounds);
      return;
    }

    const connectedPods = pods.filter(pod => pod.connected);
    console.log('Connected pods count:', connectedPods.length);
    if (connectedPods.length === 0) {
      console.log('No connected pods found');
      return;
    }

    // Determine target via pre-generated sequence to prevent duplicate immediate picks
    let targetPod: SportsPod | undefined;
    const roundIndex = reactiveTraining.round - 1; // Convert 1-based round to 0-based index
    if (reactiveTraining.sequence && reactiveTraining.sequence.length > 0 && roundIndex >= 0) {
      const targetId = reactiveTraining.sequence[roundIndex];
      console.log(`Round ${reactiveTraining.round}: Using sequence[${roundIndex}] = pod ${targetId}`);
      targetPod = connectedPods.find(p=>p.id === targetId);
      // Fallback if pod not found (disconnected) -> pick first connected
      if (!targetPod) {
        console.warn('Planned target pod missing (disconnected). Falling back to first connected.');
        targetPod = connectedPods[0];
      }
    } else {
      // Legacy random fallback
      console.log('Using random fallback for pod selection');
      const randomIndex = Math.floor(Math.random() * connectedPods.length);
      targetPod = connectedPods[randomIndex];
    }
    if (!targetPod) {
      console.log('No target pod resolved. Aborting activation.');
      return;
    }

    console.log(`Starting Round ${reactiveTraining.round}: Activating pod ${targetPod.id} (${targetPod.name})`);

    // Update state to show which pod is the target and increment round to current active round
    setReactiveTraining(prev => ({
      ...prev,
      currentTargetId: targetPod.id,
      round: prev.round + 1, // Increment to current round number (1-based)
    }));

    // Set up a safety fallback timeout in case ESP32 doesn't respond
    // This should be slightly longer than the actual tap timeout
    const fallbackTimeout = setTimeout(() => {
      console.log('Safety fallback timeout - ESP32 may not have responded');
      if (!processingResultRef.current) {
        console.log('No result received from ESP32 - checking if workout still active');
        // Only continue if workout is still active
        if (reactiveTraining.isActive && reactiveTraining.round < reactiveTraining.totalRounds) {
          console.log('Scheduling next round from fallback...');
          const nextTimeout = setTimeout(() => {
            activateRandomPod();
          }, roundDelayMs); // Configurable delay between rounds
          setCurrentTimeout(nextTimeout);
        } else {
          console.log('Workout no longer active, not scheduling next round');
        }
      } else {
        console.log('ESP32 result already processed, just ensuring next round continues');
      }
    }, tapTimeoutMs + 200); // Tap timeout + 200ms buffer

    setCurrentTimeout(fallbackTimeout);

    // Activate the target pod (this will light it up for exactly 1 second)
    if (targetPod.commandCharacteristic) {
      try {
        await sendCommand(targetPod.commandCharacteristic, { 
          type: 'workout_command', 
          action: 'activate_for_tap',
          timeout: tapTimeoutMs  // Send configurable timeout
        });
        console.log(`Sent activate_for_tap command to pod ${targetPod.id} with ${tapTimeoutMs}ms timeout`);
      } catch (error) {
        console.error(`Failed to activate pod ${targetPod.id}:`, error);
        // If sending command fails, clear timeout and try next round after delay
        clearTimeout(fallbackTimeout);
        setCurrentTimeout(null);
        const retryTimeout = setTimeout(() => activateRandomPod(), roundDelayMs); // Configurable delay between rounds
        setCurrentTimeout(retryTimeout);
      }
    } else {
      console.error(`No command characteristic for pod ${targetPod.id}`);
      // If no characteristic, clear timeout and try next round after delay
      clearTimeout(fallbackTimeout);
      setCurrentTimeout(null);
      const retryTimeout = setTimeout(() => activateRandomPod(), roundDelayMs); // Configurable delay between rounds
      setCurrentTimeout(retryTimeout);
    }
  };

  const finishReactiveTraining = async () => {
    await stopWorkout();
    
    const accuracy = reactiveTraining.successCount + reactiveTraining.missedCount > 0 
      ? (reactiveTraining.successCount / (reactiveTraining.successCount + reactiveTraining.missedCount)) * 100 
      : 0;

    Alert.alert(
      'Training Complete!',
      `Accuracy: ${accuracy.toFixed(1)}%\n` +
      `Success: ${reactiveTraining.successCount}\n` +
      `Missed: ${reactiveTraining.missedCount}\n` +
      `Average Reaction: ${reactiveTraining.averageReactionTime}ms`,
      [{ text: 'Great!', style: 'default' }]
    );
  };

  // Update workout timer
  useEffect(() => {
    if (workoutSession.isActive && workoutSession.startTime) {
      const interval = setInterval(() => {
        setWorkoutSession(prev => ({
          ...prev,
          duration: Math.floor((Date.now() - (prev.startTime || 0)) / 1000)
        }));
      }, 1000);

      return () => clearInterval(interval);
    }
  }, [workoutSession.isActive, workoutSession.startTime]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getBatteryIcon = (level?: number) => {
    if (!level) return '🔋';
    if (level > 60) return '🔋';
    if (level > 30) return '🔋';
    if (level > 10) return '🪫';
    return '🪫';
  };

  const getWorkoutStateText = (state?: number) => {
    const states = ['Idle', 'Warm-up', 'Active', 'Rest', 'Cool-down', 'Complete'];
    return states[state || 0];
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#1a1a2e" />
      
      {/* Header with Navigation */}
      <View style={styles.header}>
        <Text style={styles.title}>Sports Pods</Text>
        <Text style={styles.subtitle}>
          {connectedCount} pod{connectedCount !== 1 ? 's' : ''} connected
        </Text>
        
        {/* Navigation Tabs */}
        <View style={styles.navigationTabs}>
          <TouchableOpacity
            style={[styles.navTab, currentScreen === 'connection' && styles.navTabActive]}
            onPress={() => setCurrentScreen('connection')}
          >
            <Text style={[styles.navTabText, currentScreen === 'connection' && styles.navTabTextActive]}>
              🔗 Pods
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[styles.navTab, currentScreen === 'gameSelection' && styles.navTabActive]}
            onPress={() => setCurrentScreen('gameSelection')}
          >
            <Text style={[styles.navTabText, currentScreen === 'gameSelection' && styles.navTabTextActive]}>
              🎮 Games
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[styles.navTab, currentScreen === 'debug' && styles.navTabActive]}
            onPress={() => setCurrentScreen('debug')}
          >
            <Text style={[styles.navTabText, currentScreen === 'debug' && styles.navTabTextActive]}>
              🔧 Debug
            </Text>
          </TouchableOpacity>
          
          {workoutSession.isActive && (
            <TouchableOpacity
              style={[styles.navTab, currentScreen === 'gameplay' && styles.navTabActive]}
              onPress={() => setCurrentScreen('gameplay')}
            >
              <Text style={[styles.navTabText, currentScreen === 'gameplay' && styles.navTabTextActive]}>
                🎯 Live
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Screen Content */}
      {currentScreen === 'connection' && (
        <ScrollView style={styles.mainContent} showsVerticalScrollIndicator={false}>
          <View style={styles.screenContainer}>
            <Text style={styles.screenTitle}>🔗 Pod Connection</Text>
            <Text style={styles.screenDescription}>Find and connect to your Sports Pods</Text>
            
            {/* Connection Status */}
            <View style={styles.statusSection}>
              <Text style={styles.statusTitle}>📊 Connection Status</Text>
              <Text style={styles.statusText}>
                Connected Pods: {pods.filter(p => p.connected).length} / {pods.length}
              </Text>
              {pods.length === 0 && (
                <Text style={styles.statusWarning}>
                  ⚠️ No pods found. Tap "Find Pods" to scan for devices.
                </Text>
              )}
              {pods.length > 0 && pods.filter(p => p.connected).length === 0 && (
                <Text style={styles.statusWarning}>
                  ⚠️ No pods connected. Check if devices are powered on.
                </Text>
              )}
              {pods.filter(p => p.connected).length > 0 && (
                <Text style={styles.statusSuccess}>
                  ✅ {pods.filter(p => p.connected).length} pod(s) connected and ready!
                </Text>
              )}
            </View>

            {/* Sports Pods Grid */}
            <Text style={styles.sectionTitle}>Your Sports Pods</Text>
            
            {pods.length === 0 ? (
              <View style={styles.noPods}>
                <Text style={styles.noPodsIcon}>🏃‍♂️</Text>
                <Text style={styles.noPodsText}>No sports pods connected</Text>
                <Text style={styles.noPodsSubtext}>Tap "Find Pods" to discover nearby devices</Text>
              </View>
            ) : (
              <View style={styles.podsGrid}>
                {pods.map((pod) => (
                  <View key={`pod-${pod.id}-${pod.device.id}`} style={styles.podCard}>
                    <View style={styles.podHeader}>
                      <Text style={styles.podName}>{pod.name}</Text>
                      <View style={styles.podStatus}>
                        <View style={[styles.statusDot, { 
                          backgroundColor: pod.connected ? '#4CAF50' : '#F44336' 
                        }]} />
                      </View>
                    </View>
                    
                    <View style={styles.podStats}>
                      <Text style={styles.podStat}>
                        {getBatteryIcon(pod.batteryLevel)} {pod.batteryLevel || '--'}%
                      </Text>
                      <Text style={styles.podStat}>
                        {getWorkoutStateText(pod.workoutState)}
                      </Text>
                      {pod.calories && (
                        <Text style={styles.podStat}>
                          🔥 {pod.calories} cal
                        </Text>
                      )}
                    </View>

                    <TouchableOpacity
                      style={styles.disconnectButton}
                      onPress={() => disconnectPod(pod.id)}
                    >
                      <Text style={styles.disconnectButtonText}>Disconnect</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            {/* Quick Actions */}
            {pods.length > 0 && (
              <View style={styles.quickActions}>
                <Text style={styles.sectionTitle}>Quick Actions</Text>
                <View style={styles.actionButtons}>
                  <TouchableOpacity
                    style={[styles.actionButton, styles.refreshButton]}
                    onPress={refreshPods}
                  >
                    <Text style={styles.actionButtonText}>🔄 Refresh</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionButton, styles.disconnectAllButton]}
                    onPress={disconnectAll}
                  >
                    <Text style={styles.actionButtonText}>❌ Disconnect All</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Connection Actions */}
            <View style={styles.connectionActions}>
              <TouchableOpacity
                style={[styles.button, styles.primaryButton, isScanning && styles.buttonDisabled]}
                onPress={startScan}
                disabled={isScanning}
              >
                <Text style={styles.buttonText}>
                  {isScanning ? 'Scanning...' : '📡 Find Pods'}
                </Text>
              </TouchableOpacity>
              
              {pods.filter(p => p.connected).length > 0 && (
                <TouchableOpacity
                  style={[styles.button, styles.successButton]}
                  onPress={() => setCurrentScreen('gameSelection')}
                >
                  <Text style={styles.buttonText}>
                    ➡️ Choose Game Mode ({pods.filter(p => p.connected).length} pods ready)
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </ScrollView>
      )}

      {currentScreen === 'gameSelection' && (
        <ScrollView style={styles.mainContent} showsVerticalScrollIndicator={false}>
          <View style={styles.screenContainer}>
            <Text style={styles.screenTitle}>🎮 Game Modes</Text>
            <Text style={styles.screenDescription}>Choose your training mode</Text>

            {/* Workout Session Status */}
            {(workoutSession.isActive || reactiveTraining.round > 0) && (
              <View style={[styles.workoutBanner, !workoutSession.isActive && styles.completedWorkoutBanner]}>
                <Text style={styles.workoutType}>
                  {workoutSession.isActive ? workoutSession.type : 'Last Workout Results'}
                </Text>
                {workoutSession.isActive && (
                  <Text style={styles.workoutTime}>{formatTime(workoutSession.duration)}</Text>
                )}
                <Text style={styles.workoutPhase}>
                  Round: {reactiveTraining.round}/{reactiveTraining.totalRounds}
                </Text>
                <Text style={styles.workoutCalories}>🎯 {reactiveTraining.successCount} hits, {reactiveTraining.missedCount} missed</Text>
                {reactiveTraining.averageReactionTime > 0 && (
                  <Text style={styles.workoutCalories}>⚡ Avg: {reactiveTraining.averageReactionTime}ms</Text>
                )}
              </View>
            )}

            {/* Game Mode Selection */}
            {!workoutSession.isActive && (
              <View style={styles.gameModeSection}>
                <View style={styles.gameModeGrid}>
                  <TouchableOpacity
                    style={[styles.gameModeButton, gameSettings.mode === 'reactive' && styles.gameModeActive]}
                    onPress={() => setGameSettings(prev => ({...prev, mode: 'reactive'}))}
                  >
                    <Text style={styles.gameModeIcon}>⚡</Text>
                    <Text style={styles.gameModeText}>Reactive</Text>
                  </TouchableOpacity>
                  
                  <TouchableOpacity
                    style={[
                      styles.gameModeButton, 
                      gameSettings.mode === 'memory' && styles.gameModeActive,
                      pods.filter(p => p.connected).length < 3 && styles.gameModeDisabled
                    ]}
                    onPress={() => setGameSettings(prev => ({...prev, mode: 'memory'}))}
                    disabled={pods.filter(p => p.connected).length < 3}
                  >
                    <Text style={styles.gameModeIcon}>🧠</Text>
                    <Text style={styles.gameModeText}>Memory</Text>
                    {pods.filter(p => p.connected).length < 3 && (
                      <Text style={styles.gameModeRequirement}>Needs 3+ pods</Text>
                    )}
                  </TouchableOpacity>
                  
                  <TouchableOpacity
                    style={[
                      styles.gameModeButton, 
                      gameSettings.mode === 'competitive' && styles.gameModeActive,
                      pods.filter(p => p.connected).length < 2 && styles.gameModeDisabled
                    ]}
                    onPress={() => setGameSettings(prev => ({...prev, mode: 'competitive'}))}
                    disabled={pods.filter(p => p.connected).length < 2}
                  >
                    <Text style={styles.gameModeIcon}>🏆</Text>
                    <Text style={styles.gameModeText}>2-Player</Text>
                    {pods.filter(p => p.connected).length < 2 && (
                      <Text style={styles.gameModeRequirement}>Needs 2+ pods</Text>
                    )}
                  </TouchableOpacity>
                  
                  <TouchableOpacity
                    style={[
                      styles.gameModeButton, 
                      gameSettings.mode === 'cascade' && styles.gameModeActive,
                      pods.filter(p => p.connected).length < 3 && styles.gameModeDisabled
                    ]}
                    onPress={() => setGameSettings(prev => ({...prev, mode: 'cascade'}))}
                    disabled={pods.filter(p => p.connected).length < 3}
                  >
                    <Text style={styles.gameModeIcon}>🌊</Text>
                    <Text style={styles.gameModeText}>Cascade</Text>
                    {pods.filter(p => p.connected).length < 3 && (
                      <Text style={styles.gameModeRequirement}>Needs 3+ pods</Text>
                    )}
                  </TouchableOpacity>
                  
                  <TouchableOpacity
                    style={[
                      styles.gameModeButton, 
                      gameSettings.mode === 'colorMatch' && styles.gameModeActive,
                      pods.filter(p => p.connected).length < 2 && styles.gameModeDisabled
                    ]}
                    onPress={() => setGameSettings(prev => ({...prev, mode: 'colorMatch'}))}
                    disabled={pods.filter(p => p.connected).length < 2}
                  >
                    <Text style={styles.gameModeIcon}>🎨</Text>
                    <Text style={styles.gameModeText}>Colors</Text>
                    {pods.filter(p => p.connected).length < 2 && (
                      <Text style={styles.gameModeRequirement}>Needs 2+ pods</Text>
                    )}
                  </TouchableOpacity>
                </View>
                
                <Text style={styles.gameModeDescription}>
                  {gameSettings.mode === 'reactive' && 'Hit the pod as fast as possible!'}
                  {gameSettings.mode === 'memory' && 'Remember and repeat the sequence'}
                  {gameSettings.mode === 'competitive' && 'Red vs Blue - first to tap wins!'}
                  {gameSettings.mode === 'cascade' && 'Chase the lights in sequence'}
                  {gameSettings.mode === 'colorMatch' && 'Only hit the correct color!'}
                </Text>
              </View>
            )}

            {/* Game Actions */}
            <View style={styles.gameActions}>
              {!workoutSession.isActive ? (
                <TouchableOpacity
                  style={[styles.button, styles.startButton, pods.filter(p => p.connected).length === 0 && styles.buttonDisabled]}
                  onPress={() => startWorkout()}
                  disabled={pods.filter(p => p.connected).length === 0}
                >
                  <Text style={styles.buttonText}>
                    {pods.filter(p => p.connected).length === 0 ? 'Connect Pods First' : '🚀 Start Workout'}
                  </Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.button, styles.stopButton]}
                  onPress={stopWorkout}
                >
                  <Text style={styles.buttonText}>⏹️ Stop Workout</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </ScrollView>
      )}

      {currentScreen === 'debug' && (
        <ScrollView style={styles.mainContent} showsVerticalScrollIndicator={false}>
          <View style={styles.screenContainer}>
            <Text style={styles.screenTitle}>🔧 Debug & Testing</Text>
            <Text style={styles.screenDescription}>Test individual pods and debug connectivity</Text>

            {/* Debug Mode Status */}
            {debugMode && (
              <View style={styles.debugBanner}>
                <Text style={styles.debugText}>🔧 DEBUG MODE: Tap any piezo sensor to test</Text>
              </View>
            )}

            {/* Debug Controls */}
            <View style={styles.debugSection}>
              <Text style={styles.sectionTitle}>🔧 Debug Controls</Text>
              <View style={styles.debugControls}>
                {!debugMode ? (
                  <TouchableOpacity
                    style={[styles.debugControlButton, styles.lightUpButton, pods.length === 0 && styles.buttonDisabled]}
                    onPress={enableDebugMode}
                    disabled={pods.length === 0}
                  >
                    <Text style={styles.debugControlText}>🔧 Enable Debug Mode</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[styles.debugControlButton, styles.turnOffButton]}
                    onPress={disableDebugMode}
                  >
                    <Text style={styles.debugControlText}>🔧 Disable Debug Mode</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* LED Testing */}
            <View style={styles.debugSection}>
              <Text style={styles.sectionTitle}>💡 LED Testing</Text>
              <View style={styles.debugControls}>
                <TouchableOpacity
                  style={[styles.debugControlButton, styles.lightUpButton, pods.length === 0 && styles.buttonDisabled]}
                  onPress={lightUpAllPods}
                  disabled={pods.length === 0}
                >
                  <Text style={styles.debugControlText}>💡 Light All LEDs</Text>
                </TouchableOpacity>
                
                <TouchableOpacity
                  style={[styles.debugControlButton, styles.turnOffButton, pods.length === 0 && styles.buttonDisabled]}
                  onPress={turnOffAllPods}
                  disabled={pods.length === 0}
                >
                  <Text style={styles.debugControlText}>🌑 Turn Off All LEDs</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Individual Pod Testing */}
            {pods.length > 0 && (
              <View style={styles.debugSection}>
                <Text style={styles.sectionTitle}>🎯 Individual Pod Tests</Text>
                <View style={styles.individualTests}>
                  <View style={styles.individualTestButtons}>
                    {pods.map((pod) => (
                      <TouchableOpacity
                        key={`test-${pod.id}`}
                        style={[
                          styles.individualTestButton,
                          !pod.connected && styles.buttonDisabled
                        ]}
                        onPress={() => testIndividualPod(pod.id)}
                        disabled={!pod.connected}
                      >
                        <Text style={styles.individualTestText}>Pod {pod.id}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {currentScreen === 'gameplay' && (
        <ScrollView style={styles.mainContent} showsVerticalScrollIndicator={false}>
          <View style={styles.screenContainer}>
            <Text style={styles.screenTitle}>🎮 {gameSettings.mode.charAt(0).toUpperCase() + gameSettings.mode.slice(1)} Mode</Text>
            <Text style={styles.screenDescription}>Game in progress</Text>

            {/* Workout Session Status */}
            {(workoutSession.isActive || reactiveTraining.round > 0) && (
              <View style={[styles.workoutBanner, !workoutSession.isActive && styles.completedWorkoutBanner]}>
                <Text style={styles.workoutType}>
                  {workoutSession.isActive ? workoutSession.type : 'Workout Complete!'}
                </Text>
                {workoutSession.isActive && (
                  <Text style={styles.workoutTime}>{formatTime(workoutSession.duration)}</Text>
                )}
                <Text style={styles.workoutPhase}>
                  Round: {reactiveTraining.round}/{reactiveTraining.totalRounds}
                </Text>
                <Text style={styles.workoutCalories}>🎯 {reactiveTraining.successCount} hits, {reactiveTraining.missedCount} missed</Text>
                {reactiveTraining.averageReactionTime > 0 && (
                  <Text style={styles.workoutCalories}>⚡ Avg: {reactiveTraining.averageReactionTime}ms</Text>
                )}
              </View>
            )}

            {/* Live Stats */}
            <View style={styles.reactiveSection}>
              <Text style={styles.sectionTitle}>📊 Live Stats</Text>
              
              <View style={styles.reactiveStats}>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{reactiveTraining.round}</Text>
                  <Text style={styles.statLabel}>Round</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{reactiveTraining.successCount}</Text>
                  <Text style={styles.statLabel}>Success</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{reactiveTraining.missedCount}</Text>
                  <Text style={styles.statLabel}>Missed</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{reactiveTraining.averageReactionTime}</Text>
                  <Text style={styles.statLabel}>Avg (ms)</Text>
                </View>
              </View>
              
              {reactiveTraining.lastReactionTime && (
                <Text style={styles.lastReaction}>
                  Last Reaction: {reactiveTraining.lastReactionTime}ms
                </Text>
              )}
              
              <Text style={styles.reactiveDescription}>
                {gameSettings.mode === 'reactive' && 'Hit the flashing pod as fast as you can!'}
                {gameSettings.mode === 'memory' && 'Remember the sequence and repeat it!'}
                {gameSettings.mode === 'competitive' && 'First player to tap wins the point!'}
                {gameSettings.mode === 'cascade' && 'Follow the cascade of lights!'}
                {gameSettings.mode === 'colorMatch' && 'Only hit the correct color!'}
              </Text>
            </View>

            {/* Game Controls */}
            <View style={styles.gameActions}>
              {workoutSession.isActive ? (
                <TouchableOpacity
                  style={[styles.button, styles.stopButton]}
                  onPress={() => {
                    stopWorkout();
                    setCurrentScreen('gameSelection');
                  }}
                >
                  <Text style={styles.buttonText}>⏹️ Stop Workout</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.button, styles.successButton]}
                  onPress={() => setCurrentScreen('gameSelection')}
                >
                  <Text style={styles.buttonText}>🔄 Back to Game Selection</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </ScrollView>
      )}

      {/* Quick Debug Panel - Only show when not on debug screen */}
      {pods.length > 0 && currentScreen !== 'debug' && (
        <View style={styles.debugPanel}>
          <TouchableOpacity
            style={[styles.debugPanelButton, styles.lightUpButton]}
            onPress={lightUpAllPods}
          >
            <Text style={styles.debugPanelText}>💡 Light LEDs</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[styles.debugPanelButton, styles.turnOffButton]}
            onPress={turnOffAllPods}
          >
            <Text style={styles.debugPanelText}>🌑 Turn Off LEDs</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
        </Text>
      </View>

      {/* Main Scrollable Content */}
      <ScrollView style={styles.mainContent} showsVerticalScrollIndicator={false}>

      {/* Workout Session Status */}
      {(workoutSession.isActive || reactiveTraining.round > 0) && (
        <View style={[styles.workoutBanner, !workoutSession.isActive && styles.completedWorkoutBanner]}>
          <Text style={styles.workoutType}>
            {workoutSession.isActive ? workoutSession.type : 'Last Workout Results'}
          </Text>
          {workoutSession.isActive && (
            <Text style={styles.workoutTime}>{formatTime(workoutSession.duration)}</Text>
          )}
          {(() => {
            const displayedRound = workoutSession.isActive && reactiveTraining.round <= reactiveTraining.totalRounds
              ? reactiveTraining.round
              : reactiveTraining.totalRounds;
            return (
              <Text style={styles.workoutPhase}>
                {workoutSession.isActive
                  ? `Round: ${displayedRound}/${reactiveTraining.totalRounds}`
                  : `Completed: ${reactiveTraining.totalRounds}/${reactiveTraining.totalRounds}`}
              </Text>
            );
          })()}
          <Text style={styles.workoutCalories}>🎯 {reactiveTraining.successCount} hits, {reactiveTraining.missedCount} missed</Text>
          {reactiveTraining.averageReactionTime > 0 && (
            <Text style={styles.workoutCalories}>⚡ Avg: {reactiveTraining.averageReactionTime}ms</Text>
          )}
        </View>
      )}

      {/* Debug Mode Status */}
      {debugMode && (
        <View style={styles.debugBanner}>
          <Text style={styles.debugText}>🔧 DEBUG MODE: Tap any piezo sensor to test</Text>
        </View>
      )}

      {/* Game Mode Selection */}
      {!workoutSession.isActive && (
        <View style={styles.gameModeSection}>
          <Text style={styles.sectionTitle}>🎮 Game Modes</Text>
          <View style={styles.gameModeGrid}>
            <TouchableOpacity
              style={[styles.gameModeButton, gameSettings.mode === 'reactive' && styles.gameModeActive]}
              onPress={() => setGameSettings(prev => ({...prev, mode: 'reactive'}))}
            >
              <Text style={styles.gameModeIcon}>⚡</Text>
              <Text style={styles.gameModeText}>Reactive</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[
                styles.gameModeButton, 
                gameSettings.mode === 'memory' && styles.gameModeActive,
                pods.filter(p => p.connected).length < 3 && styles.gameModeDisabled
              ]}
              onPress={() => setGameSettings(prev => ({...prev, mode: 'memory'}))}
              disabled={pods.filter(p => p.connected).length < 3}
            >
              <Text style={styles.gameModeIcon}>🧠</Text>
              <Text style={styles.gameModeText}>Memory</Text>
              {pods.filter(p => p.connected).length < 3 && (
                <Text style={styles.gameModeRequirement}>Needs 3+ pods</Text>
              )}
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[
                styles.gameModeButton, 
                gameSettings.mode === 'competitive' && styles.gameModeActive,
                pods.filter(p => p.connected).length < 2 && styles.gameModeDisabled
              ]}
              onPress={() => setGameSettings(prev => ({...prev, mode: 'competitive'}))}
              disabled={pods.filter(p => p.connected).length < 2}
            >
              <Text style={styles.gameModeIcon}>🏆</Text>
              <Text style={styles.gameModeText}>2-Player</Text>
              {pods.filter(p => p.connected).length < 2 && (
                <Text style={styles.gameModeRequirement}>Needs 2+ pods</Text>
              )}
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[
                styles.gameModeButton, 
                gameSettings.mode === 'cascade' && styles.gameModeActive,
                pods.filter(p => p.connected).length < 3 && styles.gameModeDisabled
              ]}
              onPress={() => setGameSettings(prev => ({...prev, mode: 'cascade'}))}
              disabled={pods.filter(p => p.connected).length < 3}
            >
              <Text style={styles.gameModeIcon}>🌊</Text>
              <Text style={styles.gameModeText}>Cascade</Text>
              {pods.filter(p => p.connected).length < 3 && (
                <Text style={styles.gameModeRequirement}>Needs 3+ pods</Text>
              )}
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[
                styles.gameModeButton, 
                gameSettings.mode === 'colorMatch' && styles.gameModeActive,
                pods.filter(p => p.connected).length < 2 && styles.gameModeDisabled
              ]}
              onPress={() => setGameSettings(prev => ({...prev, mode: 'colorMatch'}))}
              disabled={pods.filter(p => p.connected).length < 2}
            >
              <Text style={styles.gameModeIcon}>🎨</Text>
              <Text style={styles.gameModeText}>Colors</Text>
              {pods.filter(p => p.connected).length < 2 && (
                <Text style={styles.gameModeRequirement}>Needs 2+ pods</Text>
              )}
            </TouchableOpacity>
          </View>
          
          <Text style={styles.gameModeDescription}>
            {gameSettings.mode === 'reactive' && 'Hit the pod as fast as possible!'}
            {gameSettings.mode === 'memory' && 'Remember and repeat the sequence'}
            {gameSettings.mode === 'competitive' && 'Red vs Blue - first to tap wins!'}
            {gameSettings.mode === 'cascade' && 'Chase the lights in sequence'}
            {gameSettings.mode === 'colorMatch' && 'Only hit the correct color!'}
          </Text>
          
          {/* Game Requirements Status */}
          <View style={styles.statusSection}>
            <Text style={styles.statusTitle}>📊 Status</Text>
            <Text style={styles.statusText}>
              Connected Pods: {pods.filter(p => p.connected).length} / {pods.length}
            </Text>
            {pods.length === 0 && (
              <Text style={styles.statusWarning}>
                ⚠️ No pods found. Tap "Find Pods" to scan for devices.
              </Text>
            )}
            {pods.length > 0 && pods.filter(p => p.connected).length === 0 && (
              <Text style={styles.statusWarning}>
                ⚠️ No pods connected. Check if devices are powered on.
              </Text>
            )}
            {pods.filter(p => p.connected).length > 0 && (
              <Text style={styles.statusSuccess}>
                ✅ Ready to start {gameSettings.mode} mode!
              </Text>
            )}
          </View>
        </View>
      )}
      </ScrollView>

        {/* Sports Pods Grid */}
        <ScrollView style={styles.podsList}>
          <Text style={styles.sectionTitle}>Your Sports Pods</Text>
          
          {pods.length === 0 ? (
            <View style={styles.noPods}>
              <Text style={styles.noPodsIcon}>🏃‍♂️</Text>
              <Text style={styles.noPodsText}>No sports pods connected</Text>
              <Text style={styles.noPodsSubtext}>Tap "Find Pods" to discover nearby devices</Text>
            </View>
          ) : (
            <View style={styles.podsGrid}>
              {pods.map((pod) => (
                <View key={`pod-${pod.id}-${pod.device.id}`} style={styles.podCard}>
                  <View style={styles.podHeader}>
                    <Text style={styles.podName}>{pod.name}</Text>
                    <View style={styles.podStatus}>
                      <View style={[styles.statusDot, { 
                        backgroundColor: pod.connected ? '#4CAF50' : '#F44336' 
                      }]} />
                    </View>
                  </View>
                  
                  <View style={styles.podStats}>
                    <Text style={styles.podStat}>
                      {getBatteryIcon(pod.batteryLevel)} {pod.batteryLevel || '--'}%
                    </Text>
                    <Text style={styles.podStat}>
                      {getWorkoutStateText(pod.workoutState)}
                    </Text>
                    {pod.calories && (
                      <Text style={styles.podStat}>
                        🔥 {pod.calories} cal
                      </Text>
                    )}
                  </View>

                  <TouchableOpacity
                    style={styles.disconnectButton}
                    onPress={() => disconnectPod(pod.id)}
                  >
                    <Text style={styles.disconnectButtonText}>Disconnect</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          {/* Quick Actions */}
          {pods.length > 0 && (
            <View style={styles.quickActions}>
              <Text style={styles.sectionTitle}>Quick Actions</Text>
              <View style={styles.actionButtons}>
                <TouchableOpacity
                  style={[styles.actionButton, styles.refreshButton]}
                  onPress={refreshPods}
                >
                  <Text style={styles.actionButtonText}>� Refresh</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionButton, styles.disconnectAllButton]}
                  onPress={disconnectAll}
                >
                  <Text style={styles.actionButtonText}>❌ Disconnect All</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Workout Stats - Move inside scrollview when active */}
          {workoutSession.isActive && (
            <View style={styles.reactiveSection}>
              <Text style={styles.sectionTitle}>🎯 Workout Stats</Text>
              
              <View style={styles.reactiveStats}>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{
                    workoutSession.isActive && reactiveTraining.round <= reactiveTraining.totalRounds
                      ? reactiveTraining.round
                      : reactiveTraining.totalRounds
                  }</Text>
                  <Text style={styles.statLabel}>Round</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{reactiveTraining.successCount}</Text>
                  <Text style={styles.statLabel}>Success</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{reactiveTraining.missedCount}</Text>
                  <Text style={styles.statLabel}>Missed</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{reactiveTraining.averageReactionTime}</Text>
                  <Text style={styles.statLabel}>Avg (ms)</Text>
                </View>
              </View>
              
              {reactiveTraining.lastReactionTime && (
                <Text style={styles.lastReaction}>
                  Last: {reactiveTraining.lastReactionTime}ms
                </Text>
              )}
              
              <Text style={styles.reactiveDescription}>
                Tap the flashing pod as fast as you can!
              </Text>
            </View>
          )}
        </ScrollView>

      {/* Control Panel - Fixed at bottom */}
      <View style={styles.controlPanel}>
        <TouchableOpacity
          style={[styles.button, isScanning && styles.buttonDisabled]}
          onPress={startScan}
          disabled={isScanning}
        >
          <Text style={styles.buttonText}>
            {isScanning ? 'Scanning...' : '📡 Find Pods'}
          </Text>
        </TouchableOpacity>

        {!workoutSession.isActive ? (
          <TouchableOpacity
            style={[styles.button, styles.startButton, pods.filter(p => p.connected).length === 0 && styles.buttonDisabled]}
            onPress={() => startWorkout()}
            disabled={pods.filter(p => p.connected).length === 0}
          >
            <Text style={styles.buttonText}>
              {pods.filter(p => p.connected).length === 0 ? 'Connect Pods First' : '🚀 Start Workout'}
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.button, styles.stopButton]}
            onPress={stopWorkout}
          >
            <Text style={styles.buttonText}>⏹️ Stop Workout</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.button, styles.syncButton]}
          onPress={activateRandomPod}
          disabled={pods.length === 0 || !reactiveTraining.isActive}
        >
          <Text style={styles.buttonText}>🎯 Test Pod</Text>
        </TouchableOpacity>

        {!debugMode ? (
          <TouchableOpacity
            style={[styles.button, styles.debugButton, pods.length === 0 && styles.buttonDisabled]}
            onPress={enableDebugMode}
            disabled={pods.length === 0}
          >
            <Text style={styles.buttonText}>🔧 Debug Piezo</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.button, styles.stopButton]}
            onPress={disableDebugMode}
          >
            <Text style={styles.buttonText}>🔧 Stop Debug</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Simplified Debug Panel - Fixed at bottom */}
      {pods.length > 0 && (
        <View style={styles.debugPanel}>
          <TouchableOpacity
            style={[styles.debugPanelButton, styles.lightUpButton]}
            onPress={lightUpAllPods}
          >
            <Text style={styles.debugPanelText}>💡 Light LEDs</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[styles.debugPanelButton, styles.turnOffButton]}
            onPress={turnOffAllPods}
          >
            <Text style={styles.debugPanelText}>🌑 Turn Off LEDs</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f0f1a',
  },
  mainContent: {
    flex: 1,
  },
  header: {
    backgroundColor: '#1a1a2e',
    paddingTop: 60,
    paddingBottom: 20,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#e94560',
    marginBottom: 5,
  },
  subtitle: {
    fontSize: 16,
    color: '#a8a8a8',
    opacity: 0.9,
  },
  
  // Workout Session Banner
  workoutBanner: {
    backgroundColor: '#e94560',
    padding: 20,
    alignItems: 'center',
  },
  completedWorkoutBanner: {
    backgroundColor: '#4CAF50', // Green for completed workouts
  },
  debugBanner: {
    backgroundColor: '#9C27B0',
    padding: 15,
    alignItems: 'center',
  },
  debugText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: 'white',
  },
  workoutType: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'white',
  },
  workoutTime: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'white',
    marginVertical: 5,
  },
  workoutPhase: {
    fontSize: 14,
    color: 'white',
    opacity: 0.9,
  },
  workoutCalories: {
    fontSize: 16,
    color: 'white',
    marginTop: 5,
  },

  // Control Panel
  controlPanel: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    padding: 15,
    backgroundColor: '#16213e',
    borderTopWidth: 1,
    borderTopColor: '#e94560',
    minHeight: 80,
  },
  button: {
    backgroundColor: '#0f3460',
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderRadius: 10,
    flex: 1,
    marginHorizontal: 5,
  },
  buttonDisabled: {
    backgroundColor: '#333',
    opacity: 0.5,
  },
  startButton: {
    backgroundColor: '#4CAF50',
  },
  stopButton: {
    backgroundColor: '#F44336',
  },
  syncButton: {
    backgroundColor: '#FF9800',
  },
  debugButton: {
    backgroundColor: '#9C27B0',
  },
  buttonText: {
    color: 'white',
    textAlign: 'center',
    fontWeight: 'bold',
    fontSize: 12,
  },

  // Phase Controls
  phaseControls: {
    backgroundColor: '#16213e',
    padding: 20,
  },
  phaseTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: 15,
    textAlign: 'center',
  },
  phaseButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  phaseButton: {
    backgroundColor: '#0f3460',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    flex: 1,
    marginHorizontal: 2,
  },
  activePhase: {
    backgroundColor: '#e94560',
  },
  phaseButtonText: {
    color: 'white',
    textAlign: 'center',
    fontWeight: 'bold',
    fontSize: 10,
  },

  // Pods List
  podsList: {
    flexGrow: 1,
    maxHeight: 400, // Limit the height so it doesn't take all space
    backgroundColor: '#0f0f1a',
    padding: 20,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 15,
    color: 'white',
  },

  // No Pods State
  noPods: {
    alignItems: 'center',
    marginTop: 50,
  },
  noPodsIcon: {
    fontSize: 60,
    marginBottom: 20,
  },
  noPodsText: {
    fontSize: 18,
    color: 'white',
    fontWeight: 'bold',
    marginBottom: 10,
  },
  noPodsSubtext: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
  },

  // Pods Grid
  podsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  podCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 15,
    padding: 15,
    marginBottom: 15,
    width: '48%',
    borderWidth: 1,
    borderColor: '#16213e',
  },
  podHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  podName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: 'white',
    flex: 1,
  },
  podStatus: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  podStats: {
    marginBottom: 15,
  },
  podStat: {
    fontSize: 12,
    color: '#16213e',
    marginBottom: 3,
  },

  // Disconnect Button
  disconnectButton: {
    backgroundColor: '#F44336',
    paddingVertical: 8,
    borderRadius: 6,
  },
  disconnectButtonText: {
    color: 'white',
    textAlign: 'center',
    fontWeight: 'bold',
    fontSize: 10,
  },

  // Quick Actions
  quickActions: {
    marginTop: 20,
    backgroundColor: '#1a1a2e',
    borderRadius: 15,
    padding: 20,
  },
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  actionButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    marginHorizontal: 5,
  },
  actionButtonText: {
    color: 'white',
    textAlign: 'center',
    fontWeight: 'bold',
    fontSize: 12,
  },
  refreshButton: {
    backgroundColor: '#FF9800',
  },
  disconnectAllButton: {
    backgroundColor: '#F44336',
  },
  
  // Reactive Training Styles
  reactiveSection: {
    backgroundColor: '#1a1a2e',
    margin: 10,
    borderRadius: 12,
    padding: 20,
  },
  reactiveSetup: {
    alignItems: 'center',
  },
  reactiveButton: {
    backgroundColor: '#e94560',
    marginBottom: 10,
  },
  reactiveDescription: {
    color: '#a8a8a8',
    textAlign: 'center',
    fontSize: 14,
    opacity: 0.8,
  },
  reactiveActive: {
    alignItems: 'center',
  },
  reactiveStats: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    marginBottom: 15,
  },
  statBox: {
    alignItems: 'center',
    backgroundColor: '#16213e',
    padding: 10,
    borderRadius: 8,
    minWidth: 60,
  },
  statNumber: {
    color: '#e94560',
    fontSize: 18,
    fontWeight: 'bold',
  },
  statLabel: {
    color: '#ffffff',
    fontSize: 12,
    marginTop: 2,
  },
  lastReaction: {
    color: '#00ff88',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 15,
  },
  // Debug section styles
  debugSection: {
    backgroundColor: '#1a1a2e',
    margin: 10,
    borderRadius: 12,
    padding: 15,
    borderWidth: 1,
    borderColor: '#333',
  },
  sectionSubtitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 10,
    textAlign: 'center',
  },
  debugControls: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 15,
  },
  debugControlButton: {
    flex: 1,
    margin: 5,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  lightUpButton: {
    backgroundColor: '#4CAF50',
  },
  turnOffButton: {
    backgroundColor: '#F44336',
  },
  debugControlText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  individualTests: {
    marginTop: 10,
  },
  individualTestButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  individualTestButton: {
    backgroundColor: '#3b82f6',
    paddingVertical: 8,
    paddingHorizontal: 12,
    margin: 4,
    borderRadius: 6,
    minWidth: 70,
    alignItems: 'center',
  },
  individualTestText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  
  // Debug Panel Styles (Fixed at bottom)
  debugPanel: {
    flexDirection: 'row',
    backgroundColor: '#1a1a2e',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#333',
  },
  debugPanelButton: {
    flex: 1,
    paddingVertical: 12,
    marginHorizontal: 5,
    borderRadius: 8,
    alignItems: 'center',
  },
  debugPanelText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  
  // Game Mode Selection
  gameModeSection: {
    margin: 20,
    padding: 20,
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
  },
  gameModeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginVertical: 15,
  },
  gameModeButton: {
    width: '48%',
    aspectRatio: 1,
    backgroundColor: '#16213e',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  gameModeActive: {
    backgroundColor: '#e94560',
    borderColor: '#ffffff',
  },
  gameModeDisabled: {
    backgroundColor: '#333333',
    opacity: 0.6,
  },
  gameModeIcon: {
    fontSize: 30,
    marginBottom: 8,
  },
  gameModeText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  gameModeRequirement: {
    color: '#ff6b6b',
    fontSize: 10,
    textAlign: 'center',
    marginTop: 2,
  },
  gameModeDescription: {
    color: '#a8a8a8',
    fontSize: 14,
    textAlign: 'center',
    fontStyle: 'italic',
    marginTop: 10,
  },
  statusSection: {
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    padding: 15,
    marginTop: 15,
    borderWidth: 1,
    borderColor: '#e9ecef',
  },
  statusTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 8,
  },
  statusText: {
    fontSize: 14,
    color: '#a8a8a8',
    marginBottom: 5,
  },
  statusWarning: {
    fontSize: 14,
    color: '#e74c3c',
    fontWeight: '500',
  },
  statusSuccess: {
    fontSize: 14,
    color: '#27ae60',
    fontWeight: '500',
  },

  // Screen Navigation Styles
  navigationTabs: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 15,
    paddingHorizontal: 10,
  },
  navTab: {
    backgroundColor: 'transparent',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    minWidth: 60,
    alignItems: 'center',
  },
  navTabActive: {
    backgroundColor: '#e94560',
  },
  navTabText: {
    color: '#a8a8a8',
    fontSize: 12,
    fontWeight: 'bold',
  },
  navTabTextActive: {
    color: 'white',
  },

  // Screen Container Styles
  screenContainer: {
    padding: 20,
  },
  screenTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#e94560',
    marginBottom: 5,
    textAlign: 'center',
  },
  screenDescription: {
    fontSize: 16,
    color: '#a8a8a8',
    textAlign: 'center',
    marginBottom: 20,
  },

  // Button Styles
  primaryButton: {
    backgroundColor: '#e94560',
  },
  successButton: {
    backgroundColor: '#4CAF50',
  },

  // Action Container Styles
  connectionActions: {
    marginTop: 20,
    gap: 15,
  },
  gameActions: {
    marginTop: 20,
    gap: 15,
  },
});
