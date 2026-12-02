import { useAuth } from "react-oidc-context";
import { Navigate } from "react-router-dom";

function AuthCallbackPage() {
  const auth = useAuth();

  if (auth.isLoading) {
    return <p>Completing sign-in...</p>;
  }

  if (auth.error) {
    return (
      <main>
        <h2>Sign-in failed</h2>
        <p>{auth.error.message}</p>
        <a href="/signin">Return to sign in</a>
      </main>
    );
  }

  if (auth.isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <Navigate to="/signin" replace />;
}

export default AuthCallbackPage;