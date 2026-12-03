import { describe, expect, it } from 'vitest';
import { cleanNpsso, describeTokenShape } from '../scripts/sync/psn-client.ts';

const TOKEN = 'aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5bC7dE9fG1hJ3kL5mN7pQ9rS1tU3v';

describe('cleanNpsso', () => {
  it('keeps a bare token', () => {
    expect(TOKEN).toHaveLength(64);
    expect(cleanNpsso(TOKEN)).toBe(TOKEN);
    expect(cleanNpsso(`  ${TOKEN}\n`)).toBe(TOKEN);
  });

  it('takes the token out of the whole text copied from Sony', () => {
    expect(cleanNpsso(`{"npsso":"${TOKEN}"}`)).toBe(TOKEN);
    expect(cleanNpsso(`Pretty-print\n{\n  "npsso": "${TOKEN}"\n}`)).toBe(TOKEN);
  });

  it('leaves anything else alone, so the shape check can explain it', () => {
    expect(cleanNpsso('{"npsso":"short"}')).toBe('{"npsso":"short"}');
    expect(describeTokenShape('{"npsso":"short"}')).toContain('17 characters');
    expect(describeTokenShape(TOKEN)).toBeNull();
  });
});
