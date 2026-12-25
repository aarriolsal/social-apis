import type { SessionState } from '../lib/session'
import { ResetPasswordPage } from '../pages/ResetPassword'
import { SignInPage } from '../pages/SignIn'

// What's shown instead of the app without a session (or to an administrator who must set up
// their second factor), and the reset links. The app itself isn't even loaded.
export const SignInApp = ({ session }: { session: SessionState }) => (
  <main className="auth-page">{window.location.pathname === '/reset' ? <ResetPasswordPage /> : <SignInPage session={session} />}</main>
)
