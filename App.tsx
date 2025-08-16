import React, { useState, useEffect } from 'react';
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
  round: number;
  totalRounds: number;
  currentTargetId?: number;
  successCount: number;
  missedCount: number;
  averageReactionTime: number;
  lastReactionTime?: number;
  totalReactionTime: number;
  startTime?: number;
}

export default function App() {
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
    round: 0,
    totalRounds: 10,
    successCount: 0,
    missedCount: 0,
    averageReactionTime: 0,
    totalReactionTime: 0,
  });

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
              updatePodStatus(device.id, data);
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
    if (!reactiveTraining.isActive) return;

    setReactiveTraining(prev => {
      const newSuccessCount = result.success ? prev.successCount + 1 : prev.successCount;
      const newMissedCount = result.success ? prev.missedCount : prev.missedCount + 1;
      const newTotalReactionTime = result.success ? prev.totalReactionTime + result.reaction_time : prev.totalReactionTime;
      const newAverageReactionTime = newSuccessCount > 0 ? newTotalReactionTime / newSuccessCount : 0;

      return {
        ...prev,
        successCount: newSuccessCount,
        missedCount: newMissedCount,
        totalReactionTime: newTotalReactionTime,
        averageReactionTime: Math.round(newAverageReactionTime),
        lastReactionTime: result.success ? result.reaction_time : undefined,
      };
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
  const startWorkout = async (workoutType: string = 'Basic Workout') => {
    if (pods.length === 0) {
      Alert.alert('No Sports Pods', 'Please connect some pods before starting a workout.');
      return;
    }

    setWorkoutSession({
      isActive: true,
      startTime: Date.now(),
      duration: 0,
      type: workoutType,
      phase: 'warmup',
      totalCalories: 0,
    });

    // Send start command to all pods
    for (const pod of pods) {
      if (pod.connected && pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, {
          type: 'workout_command',
          action: 'start'
        });
      }
    }

    // Start warmup phase
    setTimeout(() => {
      setWorkoutPhase('active');
    }, 30000); // 30 second warmup
  };

  const stopWorkout = async () => {
    setWorkoutSession(prev => ({ ...prev, isActive: false }));

    // Send stop command to all pods
    for (const pod of pods) {
      if (pod.connected && pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, {
          type: 'workout_command',
          action: 'stop'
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

  // Reactive Training Functions
  const startReactiveTraining = async (rounds: number = 10) => {
    if (pods.length === 0) {
      Alert.alert('No Pods', 'Connect to at least one sports pod to start reactive training');
      return;
    }

    // Start reactive training mode on all pods
    for (const pod of pods) {
      if (pod.connected && pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, { 
          type: 'workout_command', 
          action: 'start_reactive' 
        });
      }
    }

    setReactiveTraining({
      isActive: true,
      round: 0,
      totalRounds: rounds,
      successCount: 0,
      missedCount: 0,
      averageReactionTime: 0,
      totalReactionTime: 0,
      startTime: Date.now(),
    });

    // Start the first round
    setTimeout(() => activateRandomPod(), 2000); // 2 second delay before first activation
  };

  const stopReactiveTraining = async () => {
    // Stop reactive training on all pods
    for (const pod of pods) {
      if (pod.connected && pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, { 
          type: 'workout_command', 
          action: 'stop_reactive' 
        });
      }
    }

    setReactiveTraining(prev => ({ ...prev, isActive: false }));
  };

  const activateRandomPod = async () => {
    if (!reactiveTraining.isActive || reactiveTraining.round >= reactiveTraining.totalRounds) {
      return;
    }

    const connectedPods = pods.filter(pod => pod.connected);
    if (connectedPods.length === 0) return;

    // Deactivate all pods first
    for (const pod of connectedPods) {
      if (pod.commandCharacteristic) {
        await sendCommand(pod.commandCharacteristic, { 
          type: 'workout_command', 
          action: 'deactivate_for_tap' 
        });
      }
    }

    // Select random pod
    const randomIndex = Math.floor(Math.random() * connectedPods.length);
    const targetPod = connectedPods[randomIndex];

    // Activate the target pod
    if (targetPod.commandCharacteristic) {
      await sendCommand(targetPod.commandCharacteristic, { 
        type: 'workout_command', 
        action: 'activate_for_tap' 
      });
    }

    // Update state
    setReactiveTraining(prev => ({
      ...prev,
      round: prev.round + 1,
      currentTargetId: targetPod.id,
    }));

    // Set timeout for next round (3 seconds for tap + 1 second delay)
    setTimeout(() => {
      if (reactiveTraining.isActive && reactiveTraining.round < reactiveTraining.totalRounds) {
        activateRandomPod();
      } else if (reactiveTraining.round >= reactiveTraining.totalRounds) {
        finishReactiveTraining();
      }
    }, 4000);
  };

  const finishReactiveTraining = async () => {
    await stopReactiveTraining();
    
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
      
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Sports Pods</Text>
        <Text style={styles.subtitle}>
          {connectedCount} pod{connectedCount !== 1 ? 's' : ''} connected
        </Text>
      </View>

      {/* Workout Session Status */}
      {workoutSession.isActive && (
        <View style={styles.workoutBanner}>
          <Text style={styles.workoutType}>{workoutSession.type}</Text>
          <Text style={styles.workoutTime}>{formatTime(workoutSession.duration)}</Text>
          <Text style={styles.workoutPhase}>Phase: {workoutSession.phase}</Text>
          <Text style={styles.workoutCalories}>🔥 {workoutSession.totalCalories} calories</Text>
        </View>
      )}

      {/* Control Panel */}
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
            style={[styles.button, styles.startButton, pods.length === 0 && styles.buttonDisabled]}
            onPress={() => startWorkout()}
            disabled={pods.length === 0}
          >
            <Text style={styles.buttonText}>🚀 Start Workout</Text>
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
          onPress={sendSyncPattern}
          disabled={pods.length === 0}
        >
          <Text style={styles.buttonText}>✨ Sync</Text>
        </TouchableOpacity>
      </View>

      {/* Reactive Training Controls */}
      <View style={styles.reactiveSection}>
        <Text style={styles.sectionTitle}>⚡ Reactive Training</Text>
        
        {!reactiveTraining.isActive ? (
          <View style={styles.reactiveSetup}>
            <TouchableOpacity
              style={[styles.button, styles.reactiveButton, pods.length === 0 && styles.buttonDisabled]}
              onPress={() => startReactiveTraining(10)}
              disabled={pods.length === 0 || workoutSession.isActive}
            >
              <Text style={styles.buttonText}>🎯 Start Reactive Training</Text>
            </TouchableOpacity>
            <Text style={styles.reactiveDescription}>
              Tap the flashing pod as fast as you can!
            </Text>
          </View>
        ) : (
          <View style={styles.reactiveActive}>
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
                Last: {reactiveTraining.lastReactionTime}ms
              </Text>
            )}
            
            <TouchableOpacity
              style={[styles.button, styles.stopButton]}
              onPress={stopReactiveTraining}
            >
              <Text style={styles.buttonText}>⏹️ Stop Training</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Workout Phase Controls */}
      {workoutSession.isActive && (
        <View style={styles.phaseControls}>
          <Text style={styles.phaseTitle}>Workout Phases</Text>
          <View style={styles.phaseButtons}>
            <TouchableOpacity
              style={[styles.phaseButton, workoutSession.phase === 'warmup' && styles.activePhase]}
              onPress={() => setWorkoutPhase('warmup')}
            >
              <Text style={styles.phaseButtonText}>🔥 Warm-up</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.phaseButton, workoutSession.phase === 'active' && styles.activePhase]}
              onPress={() => setWorkoutPhase('active')}
            >
              <Text style={styles.phaseButtonText}>💪 Active</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.phaseButton, workoutSession.phase === 'rest' && styles.activePhase]}
              onPress={() => setWorkoutPhase('rest')}
            >
              <Text style={styles.phaseButtonText}>😌 Rest</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.phaseButton, workoutSession.phase === 'cooldown' && styles.activePhase]}
              onPress={() => setWorkoutPhase('cooldown')}
            >
              <Text style={styles.phaseButtonText}>🧘 Cool-down</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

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
              <View key={pod.device.id} style={styles.podCard}>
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
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f0f1a',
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
    color: '#16213e',
    opacity: 0.9,
  },
  
  // Workout Session Banner
  workoutBanner: {
    backgroundColor: '#e94560',
    padding: 20,
    alignItems: 'center',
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
    padding: 20,
    backgroundColor: '#16213e',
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
    flex: 1,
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
    color: '#16213e',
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
});
