type LogFields = Record<string, string | number | boolean | null | undefined>;

function write(level: "error" | "warn", message: string, fields?: LogFields) {
  const payload = fields ? ` ${JSON.stringify(fields)}` : "";
  const line = `[tscloud] ${message}${payload}`;
  if (level === "error") console.error(line);
  else console.warn(line);
}

export const logger = {
  error(message: string, fields?: LogFields) {
    write("error", message, fields);
  },
  warn(message: string, fields?: LogFields) {
    write("warn", message, fields);
  },
};

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "unknown";
}
