import { Component } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { describeError, recordCrash } from '../services/crashLog';

/**
 * If a screen throws while drawing, show what went wrong with a "Try again" button instead
 * of closing the app. Plain React Native views only, so it works even if the UI kit broke.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    recordCrash(error, 'render');
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <View style={styles.wrap}>
        <Text style={styles.title}>Something went wrong</Text>
        <Text style={styles.text}>Tap Try again. If it keeps happening, send a screenshot of this to the Fitsera team.</Text>
        <ScrollView style={styles.box}>
          <Text style={styles.code} selectable>
            {describeError(error)}
          </Text>
        </ScrollView>
        <TouchableOpacity style={styles.btn} onPress={() => this.setState({ error: null })}>
          <Text style={styles.btnText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#F4F4F1', padding: 24, paddingTop: 80, gap: 14 },
  title: { fontSize: 24, fontWeight: '700', color: '#111' },
  text: { fontSize: 15, color: '#555', lineHeight: 21 },
  box: { maxHeight: 260, backgroundColor: '#fff', borderRadius: 14, padding: 12 },
  code: { fontSize: 12, color: '#333' },
  btn: { height: 52, borderRadius: 26, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
