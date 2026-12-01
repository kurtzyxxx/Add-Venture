import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface DemonstrationBannerProps {
  message: string;
  onSkip?: () => void;
  allowSkip?: boolean; // When false, Skip button is hidden during 1st remediation cycle (FR-AP-04)
  kicker?: string;
}

export const DemonstrationBanner: React.FC<DemonstrationBannerProps> = ({
  message,
  onSkip,
  allowSkip = true,
  kicker = 'GUIDED PRACTICE',
}) => {
  return (
    <>
      <View style={styles.bannerContainer}>
        <View style={styles.leftRow}>
          <Text style={styles.mascot}>🦉</Text>
          <View style={styles.textContainer}>
            <Text style={styles.kicker}>🎓 {kicker}</Text>
            <Text style={styles.messageText} numberOfLines={2}>
              {message}
            </Text>
          </View>
        </View>
      </View>

      {onSkip && allowSkip ? (
        <TouchableOpacity style={styles.floatingSkipBtn} onPress={onSkip} activeOpacity={0.85}>
          <Text style={styles.skipBtnText}>Skip ⏩</Text>
        </TouchableOpacity>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  bannerContainer: {
    backgroundColor: '#FFE082',
    borderBottomWidth: 4,
    borderBottomColor: '#FF8F00',
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 9998,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 8,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  mascot: {
    fontSize: 34,
  },
  textContainer: {
    flex: 1,
  },
  kicker: {
    fontSize: 15,
    fontWeight: '900',
    color: '#D84315',
    letterSpacing: 1.1,
    marginBottom: 2,
  },
  messageText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#3E2723',
  },
  floatingSkipBtn: {
    position: 'absolute',
    bottom: 24,
    right: 16,
    zIndex: 9999,
    elevation: 12,
    backgroundColor: '#FF6F00',
    borderWidth: 2.5,
    borderColor: '#FFF',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
  },
  skipBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '900',
  },
});
