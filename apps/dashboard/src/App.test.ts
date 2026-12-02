import { describe, expect, it } from 'vitest';
import { getMessages } from '@msaada/shared';

describe('dashboard shared integration', () => {
  it('can access shared messages copy', () => {
    expect(getMessages('en').welcome).toContain('MSaada');
  });
});
