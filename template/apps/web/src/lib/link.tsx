import type { LinkProps } from '@app/ui'
import { Link } from 'react-router'

/** Lets the kit's navigation use the router, so moving between pages never reloads the app. */
export function RouterLink({ href, ...rest }: LinkProps) {
  return <Link to={href} {...rest} />
}
