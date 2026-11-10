import { Button } from '@app/ui'
import { isStaff, useSession } from './session'

/** The right end of the public pages' top bar: where a visitor can go next. */
export function HeaderActions() {
  const { user, signOut } = useSession()
  return (
    <>
      {isStaff(user) && (
        <Button variant="ghost" size="sm" href="/owner">
          Dashboard
        </Button>
      )}
      {user ? (
        <>
          <Button variant="ghost" size="sm" href="/my-bookings">
            My bookings
          </Button>
          <Button variant="ghost" size="sm" onClick={signOut}>
            Sign out
          </Button>
        </>
      ) : (
        <Button variant="ghost" size="sm" href="/sign-in">
          Sign in
        </Button>
      )}
      <Button size="sm" href="/book">
        Book now
      </Button>
    </>
  )
}
