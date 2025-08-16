import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';

interface PodIndicatorProps {
  connectedPods: number;
  onPress?: () => void;
}

export const PodIndicator: React.FC<PodIndicatorProps> = ({ connectedPods, onPress }) => {
  return (
    <TouchableOpacity style={styles.podIndicator} onPress={onPress}>
      <Ionicons name="bluetooth" size={20} color={colors.button.primary} />
      <Text style={styles.podCount}>{connectedPods}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  podIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.card,
    borderRadius: 8,
    padding: 8,
  },
  podCount: {
    color: colors.text.primary,
    marginLeft: 4,
    fontSize: 14,
    fontWeight: '600',
  },
});

export default PodIndicator;