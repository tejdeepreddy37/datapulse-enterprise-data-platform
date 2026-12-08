import { FormatBytesPipe } from './format-bytes.pipe';

describe('FormatBytesPipe', () => {
  const pipe = new FormatBytesPipe();

  it('should format zero bytes', () => {
    expect(pipe.transform(0)).toBe('0 B');
  });

  it('should format bytes to KB, MB, and GB', () => {
    expect(pipe.transform(1024)).toBe('1 KB');
    expect(pipe.transform(1048576)).toBe('1 MB');
    expect(pipe.transform(1073741824)).toBe('1 GB');
  });

  it('should handle undefined or null gracefully', () => {
    expect(pipe.transform(undefined)).toBe('0 B');
    expect(pipe.transform(null as any)).toBe('0 B');
  });
});
