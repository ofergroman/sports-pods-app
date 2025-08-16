import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ScrollView,
  Alert,
} from 'react-native';

interface ConfigurationModalProps {
  isVisible: boolean;
  onClose: () => void;
  onApplyConfig: (setting: string, value: number) => void;
}

interface ConfigSetting {
  key: string;
  label: string;
  defaultValue: number;
  unit: string;
  min: number;
  max: number;
  description: string;
}

const configSettings: ConfigSetting[] = [
  {
    key: 'tap_duration',
    label: 'LED Duration',
    defaultValue: 500,
    unit: 'ms',
    min: 100,
    max: 5000,
    description: 'How long LEDs stay on during workout'
  },
  {
    key: 'tap_feedback',
    label: 'Tap Flash Duration',
    defaultValue: 100,
    unit: 'ms',
    min: 50,
    max: 500,
    description: 'Duration of white flash when tapped'
  },
  {
    key: 'knock_threshold',
    label: 'Tap Sensitivity',
    defaultValue: 300,
    unit: 'level',
    min: 100,
    max: 1000,
    description: 'How sensitive tap detection is (lower = more sensitive)'
  },
  {
    key: 'brightness',
    label: 'LED Brightness',
    defaultValue: 50,
    unit: '%',
    min: 10,
    max: 100,
    description: 'Brightness of all LEDs'
  },
  {
    key: 'hub_debounce',
    label: 'Hub Tap Debounce',
    defaultValue: 100,
    unit: 'ms',
    min: 50,
    max: 1000,
    description: 'Prevents multiple hub taps in quick succession'
  },
  {
    key: 'sleep_timeout',
    label: 'Sleep Timeout',
    defaultValue: 300000,
    unit: 'ms',
    min: 60000,
    max: 3600000,
    description: 'Device sleep after inactivity (1 min - 1 hour)'
  },
];

const ConfigurationModal: React.FC<ConfigurationModalProps> = ({
  isVisible,
  onClose,
  onApplyConfig,
}) => {
  const [values, setValues] = useState<{ [key: string]: string }>(() => {
    const initialValues: { [key: string]: string } = {};
    configSettings.forEach(setting => {
      // Convert brightness from 0-255 scale to 0-100 percentage for display
      const displayValue = setting.key === 'brightness' 
        ? Math.round((setting.defaultValue / 255) * 100)
        : setting.defaultValue;
      initialValues[setting.key] = displayValue.toString();
    });
    return initialValues;
  });

  const handleValueChange = (key: string, value: string) => {
    setValues(prev => ({ ...prev, [key]: value }));
  };

  const handleApply = (setting: ConfigSetting) => {
    const value = parseInt(values[setting.key]);
    
    if (isNaN(value) || value < setting.min || value > setting.max) {
      Alert.alert(
        'Invalid Value',
        `${setting.label} must be between ${setting.min} and ${setting.max} ${setting.unit}`
      );
      return;
    }

    // Convert brightness percentage back to 0-255 scale for ESP32
    const espValue = setting.key === 'brightness' 
      ? Math.round((value / 100) * 255)
      : value;

    onApplyConfig(setting.key, espValue);
    
    Alert.alert(
      'Configuration Applied',
      `${setting.label} set to ${value} ${setting.unit}`
    );
  };

  const handleApplyAll = () => {
    let hasErrors = false;
    
    configSettings.forEach(setting => {
      const value = parseInt(values[setting.key]);
      if (isNaN(value) || value < setting.min || value > setting.max) {
        hasErrors = true;
        return;
      }
    });

    if (hasErrors) {
      Alert.alert('Invalid Values', 'Please check all values are within valid ranges');
      return;
    }

    configSettings.forEach(setting => {
      const value = parseInt(values[setting.key]);
      const espValue = setting.key === 'brightness' 
        ? Math.round((value / 100) * 255)
        : value;
      onApplyConfig(setting.key, espValue);
    });

    Alert.alert('All Settings Applied', 'Configuration updated successfully');
  };

  return (
    <Modal visible={isVisible} animationType="slide" presentationStyle="pageSheet">
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>ESP32 Configuration</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <Text style={styles.closeButtonText}>✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.scrollView}>
          {configSettings.map((setting) => (
            <View key={setting.key} style={styles.settingContainer}>
              <View style={styles.settingHeader}>
                <Text style={styles.settingLabel}>{setting.label}</Text>
                <Text style={styles.settingUnit}>({setting.unit})</Text>
              </View>
              
              <Text style={styles.settingDescription}>{setting.description}</Text>
              
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={values[setting.key]}
                  onChangeText={(value) => handleValueChange(setting.key, value)}
                  keyboardType="numeric"
                  placeholder={`${setting.min}-${setting.max}`}
                />
                <TouchableOpacity
                  style={styles.applyButton}
                  onPress={() => handleApply(setting)}
                >
                  <Text style={styles.applyButtonText}>Apply</Text>
                </TouchableOpacity>
              </View>
              
              <Text style={styles.rangeText}>
                Range: {setting.min} - {setting.max} {setting.unit}
              </Text>
            </View>
          ))}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity style={styles.applyAllButton} onPress={handleApplyAll}>
            <Text style={styles.applyAllButtonText}>Apply All Settings</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#e0e0e0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    fontSize: 16,
    color: '#666',
  },
  scrollView: {
    flex: 1,
    padding: 20,
  },
  settingContainer: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 15,
    marginBottom: 15,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  settingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 5,
  },
  settingLabel: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  settingUnit: {
    fontSize: 14,
    color: '#666',
    marginLeft: 5,
  },
  settingDescription: {
    fontSize: 14,
    color: '#666',
    marginBottom: 10,
    lineHeight: 20,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 5,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 10,
    fontSize: 16,
    backgroundColor: '#f9f9f9',
    marginRight: 10,
  },
  applyButton: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 8,
  },
  applyButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  rangeText: {
    fontSize: 12,
    color: '#999',
    fontStyle: 'italic',
  },
  footer: {
    padding: 20,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
  applyAllButton: {
    backgroundColor: '#34C759',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
  },
  applyAllButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});

export default ConfigurationModal;
