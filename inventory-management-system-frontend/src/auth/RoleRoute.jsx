import { Navigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { P } from './permissions';

/**
 * Permission route guard. `perm` is one permission or a list (any of them grants access);
 * without it the route needs Settings access, matching the old admin-only behaviour.
 *
 * `redirectTo` is where someone without access lands instead.
 */
const RoleRoute = ({ children, perm = P.SETTINGS_MANAGE, redirectTo = '/dashboard' }) => {
  const { can } = useAuth();

  if (!can(perm)) {
    return <Navigate to={redirectTo} replace />;
  }

  return children;
};

export default RoleRoute;
