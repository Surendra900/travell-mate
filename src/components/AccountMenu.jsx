import { UserRound, LogIn, UserPlus } from 'lucide-react'
import {
  ClerkProvider,
  SignedIn,
  SignedOut,
  SignInButton,
  SignUpButton,
  UserButton,
  ClerkLoaded,
  ClerkLoading
} from '@clerk/clerk-react'

const clerkPublishableKey = String(
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ||
  'pk_test_d2VsY29tZS1za3lsYXJrLTE0LmNsZXJrLmFjY291bnRzLmRldiQ'
).trim()

export const stitchClerkAppearance = {
  variables: {
    colorPrimary: '#00652C',
    colorText: '#181D17',
    colorTextSecondary: '#3F493F',
    colorBackground: '#FFFFFF',
    colorInputBackground: '#F0F5EC',
    colorInputText: '#181D17',
    borderRadius: '10px',
    fontFamily: '"Instrument Sans", system-ui, sans-serif'
  },
  elements: {
    card: 'border border-[#CBD5C9] shadow-md rounded-lg',
    formButtonPrimary: 'bg-[#00652C] hover:bg-[#15803D] text-white font-semibold rounded-md min-h-[44px]',
    formFieldInput: 'bg-[#F0F5EC] border-[#CBD5C9] rounded-md text-[#181D17]',
    footerActionLink: 'text-[#00652C] hover:text-[#15803D] font-semibold'
  }
}

export default function AccountMenu({ authEnabled = false, onOpenProfile, mobile = false }) {
  if (authEnabled) {
    return (
      <ClerkProvider publishableKey={clerkPublishableKey} appearance={stitchClerkAppearance}>
        <AccountMenuInner onOpenProfile={onOpenProfile} mobile={mobile} />
      </ClerkProvider>
    )
  }
  return <AccountMenuFallback onOpenProfile={onOpenProfile} mobile={mobile} />
}

function AccountMenuInner({ onOpenProfile, mobile = false }) {
  if (true) {
    if (mobile) {
      return (
        <div className="flex flex-col gap-2 w-full">
          <ClerkLoading>
            <div className="grid grid-cols-2 gap-2 w-full">
              <button
                type="button"
                className="w-full min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface text-label-md font-semibold"
                aria-label="Sign in"
              >
                <LogIn size={14} className="text-light-primary" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                className="w-full min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface text-label-md font-semibold"
                aria-label="Sign up"
              >
                <UserPlus size={14} className="text-light-on-surface-variant" />
                <span>Sign Up</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenProfile}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-low text-light-on-surface text-label-md font-medium hover:border-light-primary"
            >
              <UserRound size={14} className="text-light-primary" />
              <span>Local Profile</span>
            </button>
          </ClerkLoading>
          <ClerkLoaded>
            <SignedIn>
              <div className="flex flex-col gap-2 w-full">
                <div className="flex items-center gap-2.5 p-2.5 bg-light-surface-container-low rounded-md border border-light-outline-variant">
                  <UserButton
                    afterSignOutUrl="/"
                    appearance={{
                      elements: {
                        avatarBox: 'w-8 h-8 rounded-full border border-[#CBD5C9]'
                      }
                    }}
                  />
                  <div>
                    <p className="text-label-md font-semibold text-light-on-surface">Signed In</p>
                    <p className="text-[11px] text-light-on-surface-variant">Account Active</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface text-label-md font-medium hover:border-light-primary"
                  aria-label="Open local travel profile"
                >
                  <UserRound size={14} className="text-light-primary" />
                  <span>Local Profile &amp; Emergency Contacts</span>
                </button>
              </div>
            </SignedIn>
            <SignedOut>
              <div className="flex flex-col gap-2 w-full">
                <div className="grid grid-cols-2 gap-2 w-full">
                  <SignInButton mode="modal">
                    <button
                      type="button"
                      className="w-full min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary text-light-on-surface text-label-md font-semibold"
                      aria-label="Sign in"
                      data-testid="navbar-signin-btn"
                    >
                      <LogIn size={14} className="text-light-primary" />
                      <span>Sign In</span>
                    </button>
                  </SignInButton>
                  <SignUpButton mode="modal">
                    <button
                      type="button"
                      className="w-full min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary text-label-md font-semibold"
                      aria-label="Sign up"
                      data-testid="navbar-signup-btn"
                    >
                      <UserPlus size={14} />
                      <span>Sign Up</span>
                    </button>
                  </SignUpButton>
                </div>
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-low text-light-on-surface text-label-md font-medium hover:border-light-primary"
                  aria-label="Open local travel profile"
                >
                  <UserRound size={14} className="text-light-primary" />
                  <span>Local Travel Profile</span>
                </button>
              </div>
            </SignedOut>
          </ClerkLoaded>
        </div>
      )
    }

    return (
      <div className="flex items-center gap-2">
        <ClerkLoading>
          <button
            type="button"
            onClick={onOpenProfile}
            className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 tv:py-2 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:border-light-primary transition-colors duration-state-change"
            aria-label="Sign in"
          >
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-light-primary text-light-on-primary font-label text-label-md">
              <UserRound size={14} />
            </span>
            <span className="font-label text-label-md">Sign In</span>
          </button>
        </ClerkLoading>
        <ClerkLoaded>
          <SignedIn>
            <div className="flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant hover:border-light-primary transition-colors duration-state-change">
              <UserButton
                afterSignOutUrl="/"
                appearance={{
                  elements: {
                    avatarBox: 'w-7 h-7 rounded-full border border-[#CBD5C9]'
                  }
                }}
              />
              <button
                type="button"
                onClick={onOpenProfile}
                className="text-label-md tv:text-label-lg font-semibold text-light-on-surface hover:text-light-primary transition-colors cursor-pointer"
                aria-label="Open local travel profile"
                title="Travel profile & emergency contacts"
              >
                <span>Local Profile</span>
              </button>
            </div>
          </SignedIn>
          <SignedOut>
            <div className="flex items-center gap-2">
              <SignInButton mode="modal">
                <button
                  type="button"
                  className="inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1.5 tv:py-2 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:border-light-primary transition-colors duration-state-change font-label text-label-md tv:text-label-lg cursor-pointer"
                  aria-label="Sign in"
                  data-testid="navbar-signin-btn"
                >
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-light-primary text-light-on-primary font-label text-label-md">
                    <LogIn size={13} />
                  </span>
                  <span>Sign In</span>
                </button>
              </SignInButton>
              <button
                type="button"
                onClick={onOpenProfile}
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:text-light-primary hover:border-light-primary transition-colors duration-state-change cursor-pointer"
                aria-label="Open local travel profile"
                title="Local travel profile"
              >
                <UserRound size={15} />
              </button>
            </div>
          </SignedOut>
        </ClerkLoaded>
      </div>
    )
  }
  return null
}

function AccountMenuFallback({ onOpenProfile, mobile = false }) {
  if (mobile) {
    return (
      <div className="flex flex-col gap-2 w-full">
        <div className="grid grid-cols-2 gap-2 w-full">
          <button
            type="button"
            className="w-full min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary text-light-on-surface text-label-md font-semibold"
            onClick={onOpenProfile}
            aria-label="Sign in"
            data-testid="navbar-signin-btn"
          >
            <LogIn size={14} className="text-light-primary" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            className="w-full min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary text-label-md font-semibold"
            onClick={onOpenProfile}
            aria-label="Sign up"
            data-testid="navbar-signup-btn"
          >
            <UserPlus size={14} />
            <span>Sign Up</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onOpenProfile}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-low text-light-on-surface text-label-md font-medium hover:border-light-primary"
          aria-label="Open local travel profile"
        >
          <UserRound size={14} className="text-light-primary" />
          <span>Local Travel Profile</span>
        </button>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1.5 tv:py-2 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:border-light-primary transition-colors duration-state-change font-label text-label-md tv:text-label-lg cursor-pointer"
        onClick={onOpenProfile}
        aria-label="Sign in"
        data-testid="navbar-signin-btn"
      >
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-light-primary text-light-on-primary font-label text-label-md">
          <LogIn size={13} />
        </span>
        <span>Sign In</span>
      </button>
      <button
        type="button"
        onClick={onOpenProfile}
        className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:text-light-primary hover:border-light-primary transition-colors duration-state-change cursor-pointer"
        aria-label="Open local travel profile"
        title="Local travel profile"
      >
        <UserRound size={15} />
      </button>
    </div>
  )
}
