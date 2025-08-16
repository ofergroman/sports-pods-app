import React, { useEffect, useState } from 'react';
import { View, Text, Image, TouchableOpacity, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BLEDevice } from '../services/BLEManagerService';
import { bleManagerService } from '../services/BLEManagerService';
import { colors } from '../theme/colors';
import { styles } from '../theme/styles';
import Header from '../components/Header';

interface PodConnectionProps {
  navigateTo: (screenName: string, props?: any) => void;
}

export const PodConnection: React.FC<PodConnectionProps> = ({ navigateTo }) => {
  console.log("PodConnection: Component Mounting...");

  const [detectedPods, setDetectedPods] = useState<BLEDevice[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connectedPods, setConnectedPods] = useState(0);
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionAttempted, setConnectionAttempted] = useState(false);

  useEffect(() => {
    console.log("PodConnection: useEffect running...");
    const timerId = setTimeout(() => {
      console.log("PodConnection: useEffect timeout - initializing BLE");
      initializeBLE();
    }, 500);

    return () => {
      console.log("PodConnection: useEffect cleanup running...");
      clearTimeout(timerId);
      console.log("PodConnection: Cleanup - Stopping Scan...");
      bleManagerService.stopScanning().catch(error => {
        console.error('Error stopping scan during cleanup:', error);
      });
    };
  }, []);

  const initializeBLE = async () => {
    console.log("PodConnection: initializeBLE() starting...");
    try {
      await bleManagerService.initialize();
      console.log("PodConnection: BLE initialized, starting scan...");
      await startScanning();
    } catch (error) {
      setError('Failed to initialize BLE. Please ensure Bluetooth is enabled.');
      console.error('Initialization error:', error);
    }
  };

  const startScanning = async () => {
    console.log("PodConnection: startScanning() starting...");
    try {
      setIsScanning(true);
      setError(null);
      
      await bleManagerService.startScanning((device) => {
        setDetectedPods((prev) => {
          if (prev.some((pod) => pod.id === device.id)) {
            return prev;
          }
          return [...prev, device];
        });
      });
    } catch (error) {
      setError('Failed to scan for pods. Please ensure Bluetooth is enabled.');
      console.error('Scanning error:', error);
      setIsScanning(false);
    }
  };

  const connectPods = async () => {
    try {
      setError(null);
      setIsConnecting(true);
      setConnectionAttempted(true);

      console.log(`UI: Attempting to connect to ${detectedPods.length} detected pods`);
      
      if (isScanning) {
        console.log('UI: Stopping scanning before connection attempts');
        setIsScanning(false);
        await bleManagerService.stopScanning();
      }
      
      if (detectedPods.length > 0) {
        // Find the hub pod if available
        const hubPods = detectedPods.filter(pod => pod.isHub);
        const satellitePods = detectedPods.filter(pod => pod.isPod);
        
        // Connect to hub first if available, then connect to satellites
        const podsToConnect = [...hubPods, ...satellitePods];
        
        // Only try to connect to the first 6 pods max (1 hub + 5 satellites is typical setup)
        const podLimit = Math.min(podsToConnect.length, 6);
        
        for (let i = 0; i < podLimit; i++) {
          const pod = podsToConnect[i];
          try {
            console.log(`UI: Connecting to pod ${i+1}/${podLimit}: ${pod.name} (${pod.id})`);
            await bleManagerService.connectToDevice(pod.id);
            console.log(`UI: Successfully connected to pod ${pod.name} (${pod.id})`);
          } catch (err) {
            console.error(`UI: Failed to connect to device ${pod.id}:`, err);
            if (err && typeof err === 'object' && 'message' in err) {
              console.error(`UI: Detailed error for ${pod.id}:`, err.message);
            }
          }
        }
      } else {
        setError('No pods detected. Please ensure pods are powered on and in range.');
      }

      // After attempting connections, check if any were successful
      const connectedDevices = bleManagerService.getConnectedDevices();
      setConnectedPods(connectedDevices.length);
      console.log(`UI: Updated connected pods count: ${connectedDevices.length}`);
      
      // Only navigate if at least one pod connected successfully
      if (connectedDevices.length > 0) {
        await new Promise(resolve => setTimeout(resolve, 200)); 
        navigateTo('/workoutSelection'); 
      } else {
        setError('Failed to connect to any pods. Please check pods and try again.');
      }
    } catch (error) {
      setError('Failed to connect to pods. Please try again.');
      console.error('Connection error:', error);
      const connectedDevices = bleManagerService.getConnectedDevices();
      setConnectedPods(connectedDevices.length);
      if (error && typeof error === 'object' && 'message' in error) {
        console.error('Detailed connection error:', error.message);
      }
    } finally {
      setIsConnecting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Header title="Connect Pod" connectedPods={connectedPods} />
      <Text style={styles.title}>
        <Text style={styles.titleHighlight}>Fitness,</Text> Just the Way You Like It.
      </Text>
      
      <View style={styles.podImageContainer}>
        <Image
          source={require('../assets/pod-image.png')}
          style={styles.podImage}
          resizeMode="contain"
        />
        <View style={styles.glowEffect} />
      </View>

      <View style={styles.card}>
        <View style={styles.statusContainer}>
          <View style={styles.statusIndicator} />
          <Text style={styles.podsCount}>
            {connectionAttempted 
                ? `${connectedPods} Pods Connected` 
                : `${detectedPods.length} Pods Detected`}
          </Text>
          {(isScanning || isConnecting) && <ActivityIndicator color={colors.button.primary} style={styles.spinner} />}
        </View>

        {error && <Text style={styles.errorText}>{error}</Text>}

        <Text style={styles.subtitle}>
          Make sure all your Pods are nearby and charged
        </Text>

        <LinearGradient
          colors={[colors.button.gradient.start, colors.button.gradient.end]}
          style={styles.gradientButton}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
        >
          <TouchableOpacity 
            style={styles.connectButton}
            onPress={connectPods}
            disabled={detectedPods.length === 0 || isConnecting}
          >
            <Text style={styles.buttonText}>Connect my Pods</Text>
          </TouchableOpacity>
        </LinearGradient>
      </View>

      <TouchableOpacity 
        style={styles.skipButton}
        onPress={() => navigateTo('/workoutSelection')}
      >
        <Text style={styles.skipText}>I'll connect later</Text>
      </TouchableOpacity>
    </View>
  );
}

export default PodConnection;