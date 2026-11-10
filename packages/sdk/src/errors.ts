/**
 * Throw this from a route to answer with a status and a plain message.
 * Fastify turns it into { statusCode, code, error, message }.
 */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    /** A short stable name the web app can branch on, such as wrong_code. */
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'HttpError'
  }
}
