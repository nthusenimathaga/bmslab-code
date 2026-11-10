export type BookingStep = {
  id: string
  /** The step's heading while it is the current one: "Pick a time". */
  label: string
}

export type StepProgress = {
  /** The current step's place in the list, counting from 0. */
  index: number
  /** The same, counting from 1, for "Step 2 of 4". */
  number: number
  total: number
  /** How much of the bar is filled once this step is reached: step 2 of 4 is 50. */
  percent: number
  first: boolean
  last: boolean
}

/** Where a step sits among the steps of a flow. An id that matches no step counts as the first step. */
export function stepProgress(steps: readonly BookingStep[], current: string): StepProgress {
  const total = steps.length
  const index = Math.max(
    steps.findIndex((step) => step.id === current),
    0,
  )
  if (total === 0) return { index: 0, number: 0, total: 0, percent: 0, first: true, last: true }
  return {
    index,
    number: index + 1,
    total,
    percent: Math.round(((index + 1) / total) * 100),
    first: index === 0,
    last: index === total - 1,
  }
}
