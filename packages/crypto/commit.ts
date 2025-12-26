const encoder = new TextEncoder();

export async function commit(value: string): Promise<string> {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(value)
  );

  return Buffer.from(hash).toString('hex');
}
