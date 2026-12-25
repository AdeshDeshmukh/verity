import { describe, expect, it } from 'vitest';
import { configSchema } from '../src/config.js';

describe('API startup configuration', () => {
  it('uses local defaults only when settings are absent', () => {
    expect(configSchema.parse({})).toEqual({
      PORT: 4000, MONGODB_URI: 'mongodb://127.0.0.1:27017/verity',
    });
  });

  it.each(['0', '65536', '4000.5', '', 'invalid'])('rejects invalid PORT %j', PORT => {
    expect(configSchema.safeParse({ PORT }).success).toBe(false);
  });

  it('accepts an explicit port and MongoDB SRV URI', () => {
    const uri = 'mongodb+srv://cluster.example.test/verity';
    expect(configSchema.parse({ PORT: '65535', MONGODB_URI: uri })).toEqual({ PORT: 65535, MONGODB_URI: uri });
  });

  it('rejects a non-MongoDB URL instead of silently using the default database', () => {
    expect(configSchema.safeParse({ MONGODB_URI: 'https://example.test' }).success).toBe(false);
  });
});
