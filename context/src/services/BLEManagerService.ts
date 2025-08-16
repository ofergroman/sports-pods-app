// BLEManagerService.ts - A more reliable BLE implementation using react-native-ble-plx
import { Platform } from 'react-native';
import { BleManager, Device, State, Characteristic, Service } from 'react-native-ble-plx';
import { Buffer } from 'buffer';
import { GameMode } from '../types/game';

// Define types for device information
export interface BLEDevice {
  id: string;
  name: string | null;
  rssi: number | null;
  isPod?: boolean;
  isHub?: boolean;
  isConnected?: boolean;
  serviceUuids?: string[];
}

// Class to manage BLE operations
class BLEManagerService {
  private manager: BleManager;
  private connectedDevices: Map<string, BLEDevice> = new Map();
  private isInitialized: boolean = false;
  private isScanning: boolean = false;
  private subscriptions: any[] = [];
  private characteristicUpdateCallback: ((data: any) => void) | null = null;
  private monitorSubscriptions: Map<string, () => void> = new Map(); // Track notification subscriptions
  private connectionInProgress: Set<string> = new Set(); // Track ongoing connections
  
  // UUIDs for BLE communication
  private readonly SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
  private readonly CHARACTERISTIC_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
  private readonly TARGET_DEVICE_REGEX = /^(SportHub01|HubPod\d*|SatPod\d*)/;

  constructor() {
    this.manager = new BleManager();
    this.initialize();
  }
  
  // Initialize BLE Manager
  private async initialize(): Promise<void> {
    if (this.isInitialized) return;
    
    try {
      // Check if Bluetooth is enabled
      const state = await this.manager.state();
      console.log('Current BLE state:', state);
      
      if (state !== State.PoweredOn) {
        console.warn('Bluetooth is not enabled');
      }
      
      // Set up state change subscription
      this.subscriptions.push(
        this.manager.onStateChange((state) => {
          console.log('Bluetooth state updated:', state);
        }, true)
      );
      
      this.isInitialized = true;
      console.log('BLE Manager initialized');
    } catch (error) {
      console.error('Failed to initialize BleManager:', error);
      throw error;
    }
  }
  
  // Clean up all subscriptions
  private cleanupSubscriptions(): void {
    this.subscriptions.forEach(subscription => {
      subscription.remove();
    });
    this.subscriptions = [];
  }
  
  // Start scanning for BLE devices
  async startScanning(onDeviceFound: (device: BLEDevice) => void): Promise<void> {
    if (!this.isInitialized) {
      await this.initialize();
    }
    
    if (this.isScanning) {
      console.log('Already scanning');
      return;
    }
    
    try {
      console.log('Starting to scan for devices');
      this.isScanning = true;
      
      // Clear previously discovered devices
      this.connectedDevices.clear();
      
      // Start scanning
      this.subscriptions.push(
        this.manager.startDeviceScan(
          [this.SERVICE_UUID],
          { allowDuplicates: false },
          (error, device) => {
            if (error) {
              console.error('Scan error:', error);
              this.isScanning = false;
              return;
            }
            
            if (device && this.TARGET_DEVICE_REGEX.test(device.name ?? '')) {
              const bleDevice: BLEDevice = {
                id: device.id,
                name: device.name,
                rssi: device.rssi,
                isPod: device.name?.includes('Pod'),
                isHub: device.name?.includes('Hub'),
                isConnected: false,
                serviceUuids: device.serviceUUIDs || undefined
              };
              
              this.connectedDevices.set(device.id, bleDevice);
              onDeviceFound(bleDevice);
            }
          }
        )
      );
      
      // Auto-stop scanning after 10 seconds
      setTimeout(() => {
        this.stopScanning();
      }, 10000);
      
    } catch (error) {
      console.error('Failed to start scanning:', error);
      this.isScanning = false;
      throw error;
    }
  }
  
  // Stop scanning for BLE devices
  async stopScanning(): Promise<void> {
    if (!this.isScanning) return;
    
    try {
      this.manager.stopDeviceScan();
      this.isScanning = false;
      console.log('Stopped scanning');
    } catch (error) {
      console.error('Failed to stop scanning:', error);
      throw error;
    }
  }
  
  // Connect to a device
  async connectToDevice(deviceId: string): Promise<void> {
    // Prevent multiple simultaneous connection attempts to the same device
    if (this.connectionInProgress.has(deviceId)) {
      console.log('Connection already in progress for device:', deviceId);
      return;
    }

    try {
      this.connectionInProgress.add(deviceId);

      // Check if already connected
      const isConnected = await this.manager.isDeviceConnected(deviceId);
      if (isConnected) {
        console.log('Already connected to device');
        return;
      }
      
      console.log('Connecting to device:', deviceId);
      
      // Clean up any existing notification subscription for this device
      this.cleanupDeviceNotifications(deviceId);
      
      // Connect to the device with a timeout and retry logic
      let connectedDevice;
      let retryCount = 0;
      const maxRetries = 3;
      
      while (retryCount < maxRetries) {
        try {
          connectedDevice = await this.manager.connectToDevice(deviceId, {
            timeout: 15000,
            requestMTU: Platform.OS === 'android' ? 512 : undefined // Only request MTU on Android
          });
          break;
        } catch (error) {
          retryCount++;
          console.warn(`Connection attempt ${retryCount} failed:`, error);
          if (retryCount === maxRetries) throw error;
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      }
      
      if (!connectedDevice) throw new Error('Failed to connect to device');
      
      // Wait for device to be ready before discovering services
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Discover services with retry logic
      console.log('Discovering services...');
      let servicesDiscovered = false;
      retryCount = 0;
      
      while (retryCount < maxRetries && !servicesDiscovered) {
        try {
          await connectedDevice.discoverAllServicesAndCharacteristics();
          servicesDiscovered = true;
        } catch (error) {
          retryCount++;
          console.warn(`Service discovery attempt ${retryCount} failed:`, error);
          if (retryCount === maxRetries) throw error;
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
      
      console.log('Services discovered successfully');
      
      // Enable notifications with improved error handling
      console.log('Setting up notifications...');
      const services = await connectedDevice.services();
      
      const targetService = services.find((s: Service) => s.uuid.toLowerCase() === this.SERVICE_UUID.toLowerCase());
      if (!targetService) {
        throw new Error(`Service ${this.SERVICE_UUID} not found`);
      }
      
      const characteristics = await targetService.characteristics();
      
      const targetChar = characteristics.find(
        (c: Characteristic) => c.uuid.toLowerCase() === this.CHARACTERISTIC_UUID.toLowerCase()
      );
      if (!targetChar) {
        throw new Error(`Characteristic ${this.CHARACTERISTIC_UUID} not found`);
      }

      // Platform specific notification setup
      if (Platform.OS === 'ios') {
        // On iOS, enable notifications before monitoring
        await targetChar.writeDescriptor(
          '00002902-0000-1000-8000-00805f9b34fb', // Client Characteristic Configuration descriptor
          Buffer.from([0x01, 0x00]).toString('base64') // Enable notifications
        );
      }
      
      // Set up notification monitoring with improved retry logic
      let monitorSuccess = false;
      retryCount = 0;
      
      while (!monitorSuccess && retryCount < maxRetries) {
        try {
          console.log(`Setting up notifications (attempt ${retryCount + 1}/${maxRetries})...`);
          
          // Wait before setting up notifications
          await new Promise(resolve => setTimeout(resolve, 1000));
          
          // Set up the monitor subscription
          const subscription = targetChar.monitor((error, characteristic) => {
            if (error) {
              console.warn('Notification warning:', error);
              // Don't throw here, just log the warning
              return;
            }
            if (characteristic && this.characteristicUpdateCallback) {
              this.handleCharacteristicUpdate(characteristic);
            }
          });
          
          // Store the subscription cleanup function
          this.monitorSubscriptions.set(deviceId, () => {
            subscription.remove();
          });
          
          monitorSuccess = true;
          console.log('Notifications setup successfully');
        } catch (error) {
          console.warn(`Notification setup attempt ${retryCount + 1} failed:`, error);
          retryCount++;
          
          if (retryCount < maxRetries) {
            await new Promise(resolve => setTimeout(resolve, 2000));
          }
        }
      }
      
      if (!monitorSuccess) {
        console.warn('Failed to setup notifications after all retries, continuing anyway');
      }
      
      // Update device status
      const bleDevice = this.connectedDevices.get(deviceId);
      if (bleDevice) {
        bleDevice.isConnected = true;
        this.connectedDevices.set(deviceId, bleDevice);
      }
      
      console.log('Device connection and setup complete');
      
    } catch (error) {
      console.error('Failed to connect:', error);
      this.cleanupDeviceNotifications(deviceId);
      try {
        await this.manager.cancelDeviceConnection(deviceId);
      } catch (cleanupError) {
        console.warn('Failed to cleanup connection:', cleanupError);
      }
      throw error;
    } finally {
      this.connectionInProgress.delete(deviceId);
    }
  }
  
  // Clean up notifications for a specific device
  private cleanupDeviceNotifications(deviceId: string): void {
    const cleanup = this.monitorSubscriptions.get(deviceId);
    if (cleanup) {
      cleanup();
      this.monitorSubscriptions.delete(deviceId);
    }
  }
  
  // Disconnect from a device
  async disconnect(deviceId: string): Promise<void> {
    try {
      console.log(`Disconnecting from device: ${deviceId}`);
      
      // Clean up notifications first
      this.cleanupDeviceNotifications(deviceId);
      
      const connectedDevice = await this.manager.devices([deviceId]);
      if (connectedDevice && connectedDevice.length > 0) {
        await connectedDevice[0].cancelConnection();
      }
      
      // Update device status
      const deviceInfo = this.connectedDevices.get(deviceId);
      if (deviceInfo) {
        deviceInfo.isConnected = false;
        this.connectedDevices.set(deviceId, deviceInfo);
      }
      
    } catch (error) {
      console.error('Failed to disconnect:', error);
      throw error;
    }
  }
  
  // Write data to a device
  async writeToDevice(deviceId: string, data: any): Promise<void> {
    try {
      // Ensure we're connected
      const isConnected = await this.manager.isDeviceConnected(deviceId);
      if (!isConnected) {
        console.log('Device not connected, connecting...');
        await this.connectToDevice(deviceId);
      }
      
      const connectedDevices = await this.manager.devices([deviceId]);
      const device = connectedDevices[0];
      if (!device) {
        throw new Error('Device not found');
      }

      const services = await device.services();
      const targetService = services.find((s: Service) => s.uuid === this.SERVICE_UUID);
      if (!targetService) {
        throw new Error('Service not found');
      }

      const characteristics = await targetService.characteristics();
      const targetChar = characteristics.find((c: Characteristic) => c.uuid === this.CHARACTERISTIC_UUID);
      if (!targetChar) {
        throw new Error('Characteristic not found');
      }

      // Convert data to base64
      const dataString = JSON.stringify(data);
      const base64Data = Buffer.from(dataString).toString('base64');

      // Try to write with response first
      try {
        await targetChar.writeWithResponse(base64Data);
      } catch (writeError) {
        console.log('Write with response failed, trying without response');
        await targetChar.writeWithoutResponse(base64Data);
      }
      
    } catch (error) {
      console.error('Failed to write to device:', error);
      throw error;
    }
  }
  
  // Clean up BLE resources
  async cleanup(): Promise<void> {
    try {
      // Stop scanning if active
      if (this.isScanning) {
        await this.stopScanning();
      }
      
      // Clean up all notification subscriptions
      for (const [deviceId] of this.monitorSubscriptions) {
        this.cleanupDeviceNotifications(deviceId);
      }
      
      // Disconnect from all devices
      const connectedDevices = Array.from(this.connectedDevices.values())
        .filter(device => device.isConnected)
        .map(device => this.disconnect(device.id));
      
      await Promise.all(connectedDevices);
      
      // Remove all subscriptions
      this.cleanupSubscriptions();
      
      console.log('BLE resources cleaned up');
    } catch (error) {
      console.error('Error during cleanup:', error);
      throw error;
    }
  }
  
  // Check if a device is connected
  async isDeviceConnected(deviceId: string): Promise<boolean> {
    try {
      return await this.manager.isDeviceConnected(deviceId);
    } catch (error) {
      console.error('Error checking device connection:', error);
      return false;
    }
  }
  
  // Set callback for characteristic updates
  onCharacteristicUpdate(callback: (data: any) => void): void {
    this.characteristicUpdateCallback = callback;
  }
  
  // Handle characteristic update
  private handleCharacteristicUpdate(characteristic: Characteristic): void {
    if (this.characteristicUpdateCallback && characteristic.value) {
      try {
        const value = Buffer.from(characteristic.value, 'base64').toString();
        let parsedData;
        try {
          parsedData = JSON.parse(value);
        } catch {
          // If not JSON, try parsing as number for legacy support
          const numericValue = parseInt(value, 10);
          if (!isNaN(numericValue)) {
            parsedData = {
              type: 'game_status',
              status: 'round_complete',
              reaction_time: numericValue
            };
          } else {
            parsedData = value;
          }
        }
        this.characteristicUpdateCallback(parsedData);
      } catch (error) {
        console.error('Error processing characteristic update:', error);
      }
    }
  }

  // Get all connected devices
  async getConnectedDevices(): Promise<BLEDevice[]> {
    try {
      // Ensure manager is initialized
      if (!this.isInitialized) {
        await this.initialize();
      }

      // Get devices connected to our service
      const devices = await this.manager.connectedDevices([this.SERVICE_UUID]);
      
      // Update our connected devices map
      devices.forEach(device => {
        this.connectedDevices.set(device.id, {
          id: device.id,
          name: device.name,
          rssi: null, // RSSI not available for connected devices
          isPod: device.name?.includes('Pod') ?? false,
          isHub: device.name?.includes('Hub') ?? false,
          isConnected: true,
          serviceUuids: device.serviceUUIDs ?? []
        });
      });

      return Array.from(this.connectedDevices.values());
    } catch (error) {
      console.error('Failed to get connected devices:', error);
      throw error;
    }
  }
}

// Create and export a singleton instance
export const bleManagerService = new BLEManagerService();
export default bleManagerService;
