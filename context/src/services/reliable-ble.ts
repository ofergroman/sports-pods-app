// reliable-ble.ts - A robust BLE implementation with command queuing and simplified commands
import { BleManager, Device, State } from 'react-native-ble-plx';
import { Buffer } from 'buffer';
import { Platform } from 'react-native';

// Command queue for reliable BLE operations
class CommandQueue {
  private queue: Array<() => Promise<any>> = [];
  private isProcessing = false;

  add<T>(command: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const wrappedCommand = async () => {
        try {
          const result = await command();
          resolve(result);
          return result;
        } catch (error) {
          console.error('Command failed:', error);
          reject(error);
          throw error;
        } finally {
          // Process next command after a delay regardless of success/failure
          setTimeout(() => {
            this.isProcessing = false;
            this.processNext();
          }, 300);
        }
      };

      this.queue.push(wrappedCommand);
      console.log(`Command added. Queue length: ${this.queue.length}`);
      this.processNext();
    });
  }

  private async processNext(): Promise<void> {
    if (this.isProcessing || this.queue.length === 0) return;

    this.isProcessing = true;
    const command = this.queue.shift()!;
    
    try {
      await command();
    } catch (error) {
      // Error is already logged and handled in the wrapped command
    }
  }

  clear(): void {
    this.queue = [];
    this.isProcessing = false;
    console.log('Command queue cleared');
  }
}

// Simplified command format to avoid JSON parsing issues on Arduino
export enum CommandType {
  START_GAME = 1,
  STOP_GAME = 2,
  SET_MODE = 3,
  SET_ROUNDS = 4,
}

const BleManagerInstance = new BleManager();
const commandQueue = new CommandQueue();

// Main ReliableBLE service
const ReliableBLE = {
  manager: BleManagerInstance,
  deviceMap: new Map<string, Device>(),
  SERVICE_UUID: '4fafc201-1fb5-459e-8fcc-c5c9c331914b',
  CHARACTERISTIC_UUID: 'beb5483e-36e1-4688-b7f5-ea07361b26a8',
  isConnecting: false,
  lastConnectAttempt: 0,
  
  // Helper to encode commands in a simpler format that's easier for Arduino to parse
  encodeCommand(command: CommandType, param1: number = 0, param2: number = 0): string {
    // Simple command format: 3 bytes only - command, param1, param2
    const data = new Uint8Array([command, param1, param2]);
    return Buffer.from(data).toString('base64');
  },
  
  // Connect to a device with robust retry logic
  connectToDevice(deviceId: string): Promise<Device> {
    // Prevent rapid connection attempts
    const now = Date.now();
    if (this.isConnecting && now - this.lastConnectAttempt < 5000) {
      return Promise.reject(new Error('Connection already in progress'));
    }
    
    this.isConnecting = true;
    this.lastConnectAttempt = now;
    
    return commandQueue.add(async () => {
      try {
        console.log(`Connecting to device: ${deviceId}`);
        
        // First check if device is already connected
        const existingDevice = this.deviceMap.get(deviceId);
        if (existingDevice) {
          try {
            // Check if connection is still valid
            await existingDevice.isConnected();
            console.log('Device already connected');
            this.isConnecting = false;
            return existingDevice;
          } catch (e) {
            // Connection invalid, continue with reconnect
            console.log('Existing connection invalid, reconnecting...');
          }
        }
        
        // Connect with extended timeout and MTU
        const device = await this.manager.connectToDevice(deviceId, {
          requestMTU: 512,
          // Don't set timeout to give more time for iOS
        });
        console.log('Connected, discovering services...');
        
        // Discover services
        await device.discoverAllServicesAndCharacteristics();
        console.log('Services and characteristics discovered');
        
        // Store in our map
        this.deviceMap.set(deviceId, device);
        this.isConnecting = false;
        
        return device;
      } catch (error) {
        this.isConnecting = false;
        console.error('Connection failed:', error);
        throw error;
      }
    });
  },
  
  // Send a command to a device with simplified format
  sendCommand(deviceId: string, command: CommandType, param1: number = 0, param2: number = 0): Promise<void> {
    return commandQueue.add(async () => {
      try {
        // Ensure device is connected
        let device = this.deviceMap.get(deviceId);
        if (!device) {
          console.log('Device not in map, attempting to connect...');
          device = await this.connectToDevice(deviceId);
        }
        
        // Try a more reliable method for sending commands on iOS
        if (Platform.OS === 'ios') {
          // Use without response for better iOS reliability
          console.log(`Sending command: ${command}, ${param1}, ${param2}`);
          await device.writeCharacteristicWithoutResponseForService(
            this.SERVICE_UUID,
            this.CHARACTERISTIC_UUID,
            this.encodeCommand(command, param1, param2)
          );
        } else {
          // Android can use with response
          await device.writeCharacteristicWithResponseForService(
            this.SERVICE_UUID,
            this.CHARACTERISTIC_UUID,
            this.encodeCommand(command, param1, param2)
          );
        }
        
        console.log('Command sent successfully');
      } catch (error) {
        console.error('Error sending command:', error);
        
        // Try to recover the connection
        try {
          this.deviceMap.delete(deviceId);
          await this.connectToDevice(deviceId);
        } catch (reconnectError) {
          console.error('Reconnection failed:', reconnectError);
        }
        
        throw error;
      }
    });
  },
  
  // Start a workout with simplified commands
  startWorkout(deviceId: string, mode: number, rounds: number): Promise<void> {
    return commandQueue.add(async () => {
      try {
        console.log(`Starting workout: mode=${mode}, rounds=${rounds}`);
        
        // Connect first (this is queued)
        await this.connectToDevice(deviceId);
        
        // Send mode command (this is queued)
        await this.sendCommand(deviceId, CommandType.SET_MODE, mode);
        
        // Send rounds command (this is queued)
        await this.sendCommand(deviceId, CommandType.SET_ROUNDS, rounds);
        
        // Start the game (this is queued)
        await this.sendCommand(deviceId, CommandType.START_GAME);
        
        console.log('Workout started successfully');
      } catch (error) {
        console.error('Failed to start workout:', error);
        throw error;
      }
    });
  },
  
  // Disconnect and cleanup
  disconnect(deviceId?: string): Promise<void> {
    return commandQueue.add(async () => {
      try {
        if (deviceId) {
          // Disconnect specific device
          const device = this.deviceMap.get(deviceId);
          if (device) {
            await device.cancelConnection();
            this.deviceMap.delete(deviceId);
          }
        } else {
          // Disconnect all devices
          for (const [id, device] of this.deviceMap.entries()) {
            try {
              await device.cancelConnection();
            } catch (e) {
              console.warn(`Error disconnecting device ${id}:`, e);
            }
          }
          this.deviceMap.clear();
        }
      } catch (error) {
        console.error('Error during disconnect:', error);
        throw error;
      }
    });
  },
  
  // Clean up resources
  destroy(): void {
    commandQueue.clear();
    this.disconnect().catch(e => console.error('Error during final disconnect:', e));
    this.manager.destroy();
  }
};

export default ReliableBLE;
