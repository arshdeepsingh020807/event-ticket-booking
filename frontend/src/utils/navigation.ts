/** Only same-site paths are accepted, so ?next= can never send a signed-in user to another website. */
export function safeNext(raw: string | null): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : '/';
}
