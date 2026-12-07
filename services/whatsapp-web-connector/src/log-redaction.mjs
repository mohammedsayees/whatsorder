// libsignal (inside Baileys) prints whole session records, private keys
// included, with console.info/warn. Keep the message, drop the record, so key
// material never reaches the hosting provider's logs.
const SESSION_DUMP = /^(Closing session|Opening session|Removing old closed session|Session already closed|Unhandled bucket type)/;

export function redactConsoleArgs(args) {
  if (typeof args[0] === "string" && SESSION_DUMP.test(args[0]) && args.length > 1) {
    return [args[0].replace(/:\s*$/, "")];
  }
  return args;
}

export function installConsoleRedaction(target = console) {
  for (const method of ["log", "info", "warn", "error", "debug"]) {
    const original = target[method].bind(target);
    target[method] = (...args) => original(...redactConsoleArgs(args));
  }
}
