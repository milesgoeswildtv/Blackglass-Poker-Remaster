// Runs the real Edge Function unchanged, with a local-only listener.
const source = Deno.args[0];
const port = Number(Deno.args[1]);
const serve = Deno.serve;
Deno.serve = handler => serve({ hostname: '127.0.0.1', port }, handler);
await import(source);
