export interface BLEDevice {
  id: string;
  name: string;
  rssi: number;
  serviceUuids: string[];
  localName?: string;
  txPowerLevel?: number;
  serviceData?: string;
  isConnectable?: boolean;
  manufacturerData?: string;
  isPod?: boolean;
  isHub?: boolean;
}

export interface BLECharacteristic {
  uuid: string;
  value: string;
}

export interface ScanOptions {
  allowDuplicates?: boolean;
  timeout?: number;
}

export enum ConnectionStatus {
  DISCONNECTED = 'disconnected',
  CONNECTING = 'connecting',
  CONNECTED = 'connected',
  FAILED = 'failed'
}

export interface PodConnection {
  deviceId: string;
  podNumber: number;
  name: string;
  status: ConnectionStatus;
  lastUpdated: number;
  batteryLevel?: number;
}