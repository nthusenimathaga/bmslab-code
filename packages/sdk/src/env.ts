/** Read a setting the platform gives the app when it starts it. */
export function setting(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set. The platform sets it when it starts the app.`)
  return value
}
