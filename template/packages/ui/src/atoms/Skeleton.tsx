import { cn } from '../foundations/cn'

export type SkeletonProps = {
  /** A number is pixels; a string is any CSS width, such as "70%". Fills the row when left out. */
  width?: number | string
  /** A number is pixels. Defaults to 12, the height of a line of small text. */
  height?: number | string
  /** A round placeholder, for an avatar. */
  circle?: boolean
  className?: string
}

/** A grey block that stands in for content while it loads. Size it like the thing it replaces. */
export function Skeleton({ width, height = 12, circle = false, className }: SkeletonProps) {
  return (
    <span
      className={cn('k-skel', circle && 'k-skel--circle', className)}
      // The size is different for every placeholder, so it is set here.
      style={{ width, height }}
      aria-hidden="true"
    />
  )
}
