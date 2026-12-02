import { useState } from "react";
import { useAuth } from "react-oidc-context";
import { logout } from "../auth/logout";

function HomePage() {
  const auth = useAuth();
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const email = auth.user?.profile.email ?? "Volunteer";
  const displayName = email.includes("@") ? email.split("@")[0] : email;

  const handleSignOut = async () => {
    setSignOutError(null);
    setIsSigningOut(true);

    try {
      await logout(auth);
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : "Unable to sign out.");
      setIsSigningOut(false);
    }
  };

  return (
    <div className="dashboard home-dashboard">
      <header className="app-header">
        <a className="wordmark" href="/" aria-label="AWS User Group Mississauga Volunteer Portal">
          <span className="wordmark-mark" aria-hidden="true">V</span>
          <span>
            <b>Volunteer Portal</b>
            <small>AWS USER GROUP MISSISSAUGA</small>
          </span>
        </a>

        <div className="account">
          <span className="avatar" aria-hidden="true">{email.charAt(0).toUpperCase()}</span>
          <span className="account-details">
            <b>{email}</b>
            <small>Volunteer account</small>
          </span>
          <button
            className="button button-quiet"
            type="button"
            onClick={() => void handleSignOut()}
            disabled={isSigningOut}
          >
            {isSigningOut ? "Signing out…" : "Sign out"}
            <span aria-hidden="true">↗</span>
          </button>
        </div>
      </header>

      <main className="dashboard-main home-main">
        <section className="page-heading">
          <div>
            <p className="eyebrow">VOLUNTEER PORTAL / OVERVIEW</p>
            <h1>Welcome, <span>{displayName}</span></h1>
            <p className="page-description">
              Your time and energy help bring this community together.
            </p>
          </div>
          <div className="heading-mark" aria-hidden="true">V<span>.</span></div>
        </section>

        {signOutError && (
          <p className="alert alert-error" role="alert">Sign out failed: {signOutError}</p>
        )}

        <section className="home-grid" aria-label="Volunteer portal overview">
          <article className="home-card home-feature">
            <div className="home-feature-top">
              <span className="home-status"><span aria-hidden="true" /> READY TO GET INVOLVED</span>
              <span className="home-index">01 / YOUR IMPACT</span>
            </div>
            <div className="home-feature-copy">
              <h2>Make your time count.</h2>
              <p>
                Your assigned tasks and event responsibilities will show up here as organizers add them.
              </p>
            </div>
            <div className="home-feature-footer">
              <span>PORTAL STATUS</span>
              <strong><span aria-hidden="true" /> Active</strong>
            </div>
          </article>

          <article className="home-card home-profile">
            <p className="eyebrow">YOUR ACCOUNT</p>
            <h2>Volunteer profile</h2>
            <p className="home-profile-copy">
              You’re signed in and ready to stay connected with your volunteer community.
            </p>
            <dl className="home-facts">
              <div>
                <dt>EMAIL</dt>
                <dd>{email}</dd>
              </div>
              <div>
                <dt>ACCOUNT</dt>
                <dd><span className="home-active-badge">Active</span></dd>
              </div>
            </dl>
          </article>
        </section>

        <section className="home-session" aria-labelledby="session-title">
          <div className="home-session-heading">
            <div>
              <p className="eyebrow">ADVANCED / SESSION</p>
              <h2 id="session-title">Authentication details</h2>
            </div>
            <p>Token values are sensitive. Keep them private.</p>
          </div>
          <details className="home-token-details">
            <summary>Show session tokens</summary>
            <div className="home-token-grid">
              <div className="home-token">
                <span>ID token</span>
                <code>{auth.user?.id_token ?? "Unavailable"}</code>
              </div>
              <div className="home-token">
                <span>Access token</span>
                <code>{auth.user?.access_token ?? "Unavailable"}</code>
              </div>
              <div className="home-token">
                <span>Refresh token</span>
                <code>{auth.user?.refresh_token ?? "Unavailable"}</code>
              </div>
            </div>
          </details>
        </section>
      </main>

      <footer className="app-footer">
        <span>AWS USER GROUP MISSISSAUGA</span>
        <span>VOLUNTEER PORTAL · COMMUNITY IN ACTION</span>
      </footer>
    </div>
  );
}

export default HomePage;