// The playground serves only this machine. Binding to 127.0.0.1 keeps other hosts
// out; checking Host also stops a web page from reaching it via DNS rebinding.

/** True only for "127.0.0.1:<port>" or "localhost:<port>". */
export function isLocalRequest(host: string | undefined, port: number): boolean {
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}
