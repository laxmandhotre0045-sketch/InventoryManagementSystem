import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';

const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, onboarded, can } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // A new company's owner sets the company up first (F2); other people are never stopped.
  if (!onboarded && can('SETTINGS_MANAGE') && location.pathname !== '/welcome') {
    return <Navigate to="/welcome" replace />;
  }

  return children;
};

export default ProtectedRoute;
