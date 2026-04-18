export function resolveUrl(baseUrl: string, maybeRelativeUrl: string): string {
  return new URL(maybeRelativeUrl.trim(), baseUrl).toString();
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractReadableError(input: unknown): string {
  if (input instanceof Error) {
    return input.message;
  }
  return String(input ?? '未知错误');
}
