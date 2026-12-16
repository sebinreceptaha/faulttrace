const SENSITIVE_KEY_PATTERN = /password|token|secret|authorization|apikey|card|cvv|ssn|pin/i;

export function redactValue(key: string, value: unknown): unknown {
  if (SENSITIVE_KEY_PATTERN.test(key)) return "[REDACTED]";
  return value;
}

export function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    result[key] = redactValue(key, value) as string;
  }
  return result;
}

export function redactJsonBody(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      const redacted = redactObject(parsed);
      return JSON.stringify(redacted);
    }
    return raw;
  } catch {
    return raw;
  }
}

function redactObject(obj: unknown): unknown {
  if (Array.isArray(obj)) return obj.map(redactObject);
  if (obj && typeof obj === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      result[key] = SENSITIVE_KEY_PATTERN.test(key) ? "[REDACTED]" : redactObject(value);
    }
    return result;
  }
  return obj;
}
