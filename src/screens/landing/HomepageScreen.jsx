import { Image, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, IconTile, Txt } from '../../components/ui';
import { colors } from '../../theme/opengym';

const FEATURES = [
  { icon: 'home', label: 'Activity' },
  { icon: 'eat', label: 'Food' },
  { icon: 'train', label: 'Workouts' },
  { icon: 'qr', label: 'Check-ins' },
];

export default function HomepageScreen({ navigation }) {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.hero}>
        <Image
          source={require('../../../assets/logo-mark.png')}
          style={styles.logo}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          accessibilityLabel="Fitsera"
        />
        <Txt style={styles.brand}>FITSERA</Txt>
        <Txt style={styles.title} accessibilityRole="header">
          Train smarter.{'\n'}Live stronger.
        </Txt>
        <Txt style={styles.sub}>Connected to your gym.</Txt>
        <View style={styles.features}>
          {FEATURES.map((f) => (
            <View key={f.label} style={styles.feature}>
              <IconTile name={f.icon} size={52} bg={colors.surface} />
              <Txt style={styles.featureLabel}>{f.label}</Txt>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.actions}>
        <Button title="Get started" onPress={() => navigation.navigate('Login')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 6 },
  logo: { width: 66, height: 90, marginBottom: 10 },
  brand: { fontSize: 13, fontWeight: '700', letterSpacing: 3, color: colors.label2 },
  title: { fontSize: 34, fontWeight: '600', letterSpacing: -0.8, textAlign: 'center', lineHeight: 40, marginTop: 6 },
  sub: { fontSize: 15, color: colors.label2, textAlign: 'center', marginTop: 4 },
  features: { flexDirection: 'row', gap: 18, marginTop: 36 },
  feature: { alignItems: 'center', gap: 8 },
  featureLabel: { fontSize: 12, fontWeight: '500', color: colors.label2 },
  actions: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 24 },
});
