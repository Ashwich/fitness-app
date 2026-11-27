import FirebaseAuthButtons from '../../components/auth/FirebaseAuthButtons';

export default function LoginScreen({ navigation }) {
  return <FirebaseAuthButtons onExit={navigation.canGoBack() ? () => navigation.goBack() : undefined} />;
}
