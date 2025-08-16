// pod-service.ts - Adapter between BLE implementations
import { bleManagerService } from './BLEManagerService';
import ReliableBLE, { CommandType } from './reliable-ble';

// A reliable wrapper for starting workouts that handles BLE connection issues
const PodService = {
  // Maps game modes from the existing API to the new format
  mapGameMode(mode: number): number {
    return mode; // For now, assuming modes match - customize if needed
  },

  // Start a workout with reliable approach - uses the new implementation
  // but maintains the same interface to minimize code changes
  async startWorkout(gameMode: number, totalRounds: number = 5): Promise<string> {
    try {
      // Get connected device ID from BLEManagerService
      const connectedDevices = bleManagerService.getConnectedDevices();
      const hubDevice = bleManagerService.getConnectedHubDevice();

      // Get a valid device ID (prefer hub if available)
      let deviceId: string;
      if (hubDevice) {
        deviceId = hubDevice.id;
      } else if (connectedDevices.length > 0) {
        deviceId = connectedDevices[0].id;
      } else {
        throw new Error('No connected pods found');
      }

      console.log(`Starting workout using ReliableBLE: device=${deviceId}, mode=${gameMode}, rounds=${totalRounds}`);
      
      // Use the new reliable implementation to start the workout
      await ReliableBLE.startWorkout(deviceId, this.mapGameMode(gameMode), totalRounds);
      
      return deviceId; // Return device ID for navigation
    } catch (error) {
      console.error('Error in PodService.startWorkout:', error);
      
      // Try fallback to BLEManagerService
      try {
        console.log('Trying fallback to BLEManagerService...');
        const connectedDevices = bleManagerService.getConnectedDevices();
        const deviceId = connectedDevices[0]?.id;
        if (!deviceId) {
          throw new Error('No connected devices found');
        }
        
        await bleManagerService.startWorkout(deviceId, gameMode, totalRounds);
        return deviceId;
      } catch (fallbackError) {
        console.error('Fallback also failed:', fallbackError);
        throw new Error('Failed to start workout after multiple attempts');
      }
    }
  },
  
  // Close connections and clean up resources
  cleanup(): void {
    try {
      ReliableBLE.destroy();
      bleManagerService.cleanup();
    } catch (error) {
      console.error('Error during cleanup:', error);
    }
  }
};

export default PodService;
