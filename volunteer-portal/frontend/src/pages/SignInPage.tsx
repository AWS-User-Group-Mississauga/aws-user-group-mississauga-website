import { useAuth } from "react-oidc-context";
import { Navigate } from "react-router-dom";

function SignInPage() {
  const auth = useAuth();

  if (auth.isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return (
    <main className="signin-screen">
      <div className="signin-glow" aria-hidden="true" />
      <section className="signin-wrap" aria-label="Volunteer portal sign in">
        <a className="wordmark" href="/" aria-label="AWS User Group Mississauga Volunteer Portal">
          <span className="wordmark-mark" aria-hidden="true">V</span>
          <span>
            <b>Volunteer Portal</b>
            <small>AWS USER GROUP MISSISSAUGA</small>
          </span>
        </a>

        <div className="signin-content">
          <p className="eyebrow">VOLUNTEER ACCESS / 01</p>
          <h1>Welcome <span>back.</span></h1>
          <p className="signin-lede">
            Sign in to see your tasks, events, and the difference you’re making in the community.
          </p>
          {auth.error && <p className="form-error" role="alert">{auth.error.message}</p>}
          <button
            className="button button-primary signin-submit"
            type="button"
            onClick={() => void auth.signinRedirect()}
            disabled={auth.isLoading}
          >
            {auth.isLoading ? 'Connecting…' : 'Continue to sign in'}
            {!auth.isLoading && <span aria-hidden="true">→</span>}
          </button>
          <p className="signin-foot">
            Access is provided by an organizer. Contact your organizer if you need an account.
          </p>
        </div>
      </section>

      <aside className="signin-art" aria-label="Volunteer community">
        <div className="art-note note-top">
          <span>COMMUNITY / MISSISSAUGA</span>
          <span className="note-dot" aria-hidden="true" />
          <span>EST. 2015</span>
        </div>
        <div className="art-orbit orbit-one" aria-hidden="true" />
        <div className="art-orbit orbit-two" aria-hidden="true" />
        <div className="art-copy">
          <span className="art-index">01 — SHOW UP</span>
          <p>Make room<br />for <em>good</em><br />things.</p>
          <span className="art-rule" />
        </div>
        <div className="art-note note-bottom">
          <span>BUILDING COMMUNITY, TOGETHER</span>
          <span>43°35&apos;N&nbsp; 79°38&apos;W</span>
        </div>
      </aside>
    </main>
  );
}

export default SignInPage;
