import { describe, expect, it } from 'vitest';
import { joinSegments } from '@/components/MicButton';

describe('joinSegments (continuous speech recognition)', () => {
  it('joins phrases heard across pauses into one answer', () => {
    expect(joinSegments(['My name is', ' Ramesh  Nayak'])).toBe('My name is Ramesh Nayak');
  });

  it('does not repeat words when a browser resends everything heard so far', () => {
    expect(joinSegments(['my name', 'my name is Ramesh', 'My name is Ramesh Nayak'])).toBe('My name is Ramesh Nayak');
  });

  it('skips empty segments', () => {
    expect(joinSegments(['', '  ', '45'])).toBe('45');
    expect(joinSegments([])).toBe('');
  });
});
