import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { CompanyPrefsProvider } from './context/CompanyPrefsContext';
import AppRoutes from './routes/AppRoutes';
import IdleGuard from './components/common/IdleGuard';
import { ColorModeProvider } from './theme/ColorModeContext';

const App = () => (
  <ColorModeProvider>
    <BrowserRouter>
      <AuthProvider>
        <CompanyPrefsProvider>
          <AppRoutes />
          <IdleGuard />
        </CompanyPrefsProvider>
      </AuthProvider>
    </BrowserRouter>
  </ColorModeProvider>
);

export default App;
