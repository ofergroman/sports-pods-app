import React from 'react';
import { View, Text, StyleSheet, ImageBackground, TouchableOpacity, Dimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { colors } from '../theme/colors';
import { bleManagerService } from '../services/BLEManagerService';

const { width, height } = Dimensions.get('window');

export const IntroScreen: React.FC = () => {
  const router = useRouter();

  const handleGetStarted = async () => {
    try {
      const connectedDevices = bleManagerService.getConnectedDevices();
      if (connectedDevices.length > 0) {
        console.log("IntroScreen: Already connected, navigating to /gameModes");
        router.push('/gameModes');
      } else {
        console.log("IntroScreen: Not connected, navigating to /podConnection");
        router.push('/podConnection');
      }
    } catch (error) {
      console.error('Connection check error:', error);
      router.push('/podConnection');
    }
  };

  return (
    <ImageBackground
      source={require('../assets/sports-background.jpg')}
      style={styles.container}
    >
      <View style={styles.overlay}>
        <View style={styles.contentContainer}>
          <Text style={styles.title}>
            UNLEASH YOUR
            <Text style={styles.highlight}> POTENTIAL</Text>
          </Text>
          <Text style={styles.subtitle}>
            Train smarter, faster, stronger
          </Text>

          <LinearGradient
            colors={[colors.button.gradient.start, colors.button.gradient.end]}
            style={styles.gradientButton}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
          >
            <TouchableOpacity 
              style={styles.button}
              onPress={handleGetStarted}
            >
              <Text style={styles.buttonText}>Get Started</Text>
              <Text style={styles.arrows}>→→→</Text>
            </TouchableOpacity>
          </LinearGradient>
        </View>
      </View>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: width,
    height: height,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentContainer: {
    width: '100%',
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  title: {
    fontSize: 42,
    fontWeight: 'bold',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 16,
  },
  highlight: {
    color: colors.button.primary,
  },
  subtitle: {
    fontSize: 24,
    color: colors.text.secondary,
    textAlign: 'center',
    marginBottom: 48,
  },
  gradientButton: {
    borderRadius: 30,
    width: '100%',
    maxWidth: 300,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    paddingHorizontal: 32,
  },
  buttonText: {
    color: colors.text.primary,
    fontSize: 20,
    fontWeight: '700',
    marginRight: 12,
  },
  arrows: {
    color: colors.text.primary,
    fontSize: 20,
    fontWeight: '700',
  },
});

export default IntroScreen;