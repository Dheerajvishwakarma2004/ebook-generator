import { logOut } from '@/lib/auth'

// Protected pages send signed-out users to /login. During an explicit sign-out the user
// should land on the home page instead, so those redirects check isSigningOut() first.
let signingOut = false

export const isSigningOut = () => signingOut

export async function signOutAndGoHome(navigate: (href: string) => void) {
  signingOut = true
  try {
    await logOut()
    navigate('/')
  } catch (err) {
    console.error('Sign out error:', err)
  } finally {
    // Leave the flag set long enough for the redirect effects of the page being left
    setTimeout(() => {
      signingOut = false
    }, 1500)
  }
}
