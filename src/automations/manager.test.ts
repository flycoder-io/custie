import { describe, it, expect } from 'vitest';
import { AutomationManager } from './manager';

describe('AutomationManager', () => {
  it('constructs', () => {
    expect(new AutomationManager()).toBeInstanceOf(AutomationManager);
  });
});
