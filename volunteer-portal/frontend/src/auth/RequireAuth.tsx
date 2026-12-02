import { useAuth } from "react-oidc-context";
import { Navigate } from "react-router-dom";

function RequireAuth({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = useAuth();

  if (auth.isLoading) {
    return <p>Loading session...</p>;
  }

  if (auth.error) {
    return <Navigate to="/signin" replace />;
  }

  if (!auth.isAuthenticated) {
    return <Navigate to="/signin" replace />;
  }

  return <>{children}</>;
}

export default RequireAuth;