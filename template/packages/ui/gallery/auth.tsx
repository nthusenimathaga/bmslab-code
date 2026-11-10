import { useState, type ReactNode } from 'react'
import { AuthLayout, ForgotPasswordForm, SignInForm, SignUpForm, VerifyOtpForm } from '../src'
import './auth.css'

const brand = 'Your Business'
// The gallery has no other pages, so every link leads back to this one.
const here = '#auth'
const nothing = () => {}

/** One labelled example in the board's frame. */
function Specimen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="gau-spec">
      <p className="g-label">{label}</p>
      <div className="gau-frame">{children}</div>
    </div>
  )
}

/** The Auth pages board, specimen for specimen. Each layout is held in a frame instead of filling the window. */
export function AuthDemo() {
  const [sentTo, setSentTo] = useState<string>()

  return (
    <div className="gau-page">
      <Specimen label='<AuthLayout variant="split"> · <SignInForm>'>
        <AuthLayout
          variant="split"
          brand={brand}
          privacyHref={here}
          termsHref={here}
          side={<span className="gau-side-note">brand image · set per app</span>}
        >
          <SignInForm
            description="Sign in to manage your bookings."
            onPhoneSubmit={nothing}
            onEmailSubmit={nothing}
            forgotHref={here}
            signUpHref={here}
            providers={['google']}
            onProvider={nothing}
          />
        </AuthLayout>
      </Specimen>

      <div className="gau-grid">
        <Specimen label='<SignUpForm> · <AuthLayout variant="centered">'>
          <AuthLayout variant="centered" brand={brand}>
            <SignUpForm brand={brand} privacyHref={here} termsHref={here} onSubmit={nothing} />
          </AuthLayout>
        </Specimen>

        <Specimen label="<VerifyOtpForm>">
          <AuthLayout variant="centered" brand={brand}>
            {/* The page would put the cursor in the first box; here that would pull the gallery down to it. */}
            <VerifyOtpForm
              destination="+27821234567"
              resendIn={42}
              autoFocus={false}
              onSubmit={nothing}
              onResend={nothing}
              onWhatsApp={nothing}
            />
          </AuthLayout>
        </Specimen>

        <Specimen label="<ForgotPasswordForm> · request and sent">
          <AuthLayout variant="centered" brand={brand}>
            <ForgotPasswordForm
              defaultEmail="thandi.m@mail.co.za"
              sent={sentTo !== undefined}
              sentTo={sentTo}
              expiresIn="30 minutes"
              onSubmit={setSentTo}
              onDifferentEmail={() => setSentTo(undefined)}
              signInHref={here}
            />
          </AuthLayout>
        </Specimen>
      </div>
    </div>
  )
}
