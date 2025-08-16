import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';
import Header from '../components/Header';
import { bleManagerService } from '../services/BLEManagerService';

interface GameModesScreenProps {
  navigateTo: (screenName: string, props?: any) => void;
}

export const GameModesScreen: React.FC<GameModesScreenProps> = ({ navigateTo }) => {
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

  return (
    <View style={styles.container}>
      <Header title="Game Modes" connectedPods={connectedPods} />
      <View style={styles.content}>
        <Text style={styles.title}>Game Modes</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.primary,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 20,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: colors.text.primary,
  },
});

export default GameModesScreen;