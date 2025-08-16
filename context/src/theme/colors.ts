export const colors = {
  white: '#FFFFFF',
  green: '#4CAF50',
  background: {
    primary: '#1A1A1A',
    card: 'rgba(255, 255, 255, 0.08)',
    secondary: '#242424'
  },
  text: {
    primary: '#FFFFFF',
    secondary: 'rgba(255, 255, 255, 0.7)',
  },
  button: {
    primary: '#FF8A3D',
    secondary: '#2A2A2A',
    gradient: {
      start: '#FF8A3D',
      end: '#FF6B3D',
    },
  },
  pod: {
    glow: '#FF8A3D',
    inactive: 'rgba(255, 138, 61, 0.3)'
  },
  border: {
    default: 'rgba(255, 255, 255, 0.1)',
    active: '#FF8A3D'
  },
  status: {
    success: '#4CAF50',
    error: '#F44336',
    warning: '#FFC107'
  },
  game: {
    active: '#FF8A3D',
    waiting: 'rgba(255, 255, 255, 0.7)',
    complete: '#4CAF50'
  },
  timer: {
    active: '#FF8A3D',
    inactive: 'rgba(255, 255, 255, 0.2)',
    border: {
      default: 'rgba(255, 255, 255, 0.1)',
      active: '#FF8A3D'
    }
  },
  shadow: 'rgba(0, 0, 0, 0.3)'
} as const;

export type Colors = typeof colors;