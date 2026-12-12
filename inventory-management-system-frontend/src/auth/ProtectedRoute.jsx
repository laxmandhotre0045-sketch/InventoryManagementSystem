import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';

const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, onboarded, can, policy } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // The company requires two-step sign-in (E4) and this account has not set it up yet.
  if (policy?.setupRequired && location.pathname !== '/account/security') {
    return <Navigate to="/account/security" replace />;
  }

  // A new company's owner sets the company up first (F2); other people are never stopped.
  if (!onboarded && can('SETTINGS_MANAGE') && location.pathname !== '/welcome') {
    return <Navigate to="/welcome" replace />;
  }

  return children;
};

export default ProtectedRoute;
