import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { CompanyPrefsProvider } from './context/CompanyPrefsContext';
import AppRoutes from './routes/AppRoutes';
import { ColorModeProvider } from './theme/ColorModeContext';

const App = () => (
  <ColorModeProvider>
    <BrowserRouter>
      <AuthProvider>
        <CompanyPrefsProvider>
          <AppRoutes />
        </CompanyPrefsProvider>
      </AuthProvider>
    </BrowserRouter>
  </ColorModeProvider>
);

export default App;
