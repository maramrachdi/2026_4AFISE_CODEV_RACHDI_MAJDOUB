/**
 * Error type for broken domain invariants (invalid action, impossible state).
 * Keeping it domain-owned lets the UI map failures to user feedback without
 * depending on engine internals.
 */
export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}
