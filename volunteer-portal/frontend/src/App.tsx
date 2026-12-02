import { Routes, Route, Navigate } from "react-router-dom";

import SignInPage from './pages/SignInPage';
import AuthCallbackPage from './pages/AuthCallbackPage';
import HomePage from './pages/HomePage';
import RequireAuth from './auth/RequireAuth';

function App() {
  return (
    <Routes>
      <Route path="/signin" element={<SignInPage />} />

      <Route
        path="/callback"
        element={<AuthCallbackPage />}
      />

      <Route
        path="/"
        element={
          <RequireAuth>
            <HomePage />
          </RequireAuth>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;