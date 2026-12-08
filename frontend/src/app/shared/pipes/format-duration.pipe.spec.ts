import { FormatDurationPipe } from './format-duration.pipe';

describe('FormatDurationPipe', () => {
  const pipe = new FormatDurationPipe();

  it('should format milliseconds', () => {
    expect(pipe.transform(500)).toBe('500.0 ms');
  });

  it('should format seconds', () => {
    expect(pipe.transform(2500)).toBe('2.50 s');
  });

  it('should format minutes and seconds', () => {
    expect(pipe.transform(65000)).toBe('1m 5s');
  });

  it('should handle undefined or null', () => {
    expect(pipe.transform(undefined)).toBe('0 ms');
    expect(pipe.transform(null as any)).toBe('0 ms');
  });
});
