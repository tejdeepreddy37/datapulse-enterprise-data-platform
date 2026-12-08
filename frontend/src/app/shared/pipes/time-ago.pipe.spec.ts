import { TimeAgoPipe } from './time-ago.pipe';

describe('TimeAgoPipe', () => {
  const pipe = new TimeAgoPipe();

  it('should return — for null or empty input', () => {
    expect(pipe.transform(null)).toBe('—');
    expect(pipe.transform(undefined)).toBe('—');
    expect(pipe.transform('')).toBe('—');
  });

  it('should format recent timestamp as just now', () => {
    const recent = new Date().toISOString();
    expect(pipe.transform(recent)).toBe('just now');
  });

  it('should format seconds/minutes ago', () => {
    const twoMinutesAgo = new Date(Date.now() - 120 * 1000).toISOString();
    expect(pipe.transform(twoMinutesAgo)).toBe('2m ago');
  });
});
