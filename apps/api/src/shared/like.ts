/**
 * Text a buyer or seller typed, made safe inside a LIKE / ILIKE pattern: the
 * wildcards `%` and `_` and the escape character `\` match themselves
 * (PostgreSQL's default LIKE escape is the backslash). The result is still
 * sent as a bound parameter, never built into SQL.
 */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
