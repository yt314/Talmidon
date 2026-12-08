/**
 * The error handler for a request whose data the screen can do without: a name in the top bar,
 * a filter, a list of suggestions. A failure leaves the screen as it is, rather than surfacing
 * as an unhandled error. Each call site says why its data is optional.
 */
export function ignoreError(): void {
  // Nothing to do: see above
}
