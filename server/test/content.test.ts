import { describe, expect, it } from 'vitest';
import { injectShim } from '../src/routes/content.js';

describe('storage shim injection', () => {
  it('goes right after <head>', () => {
    const out = injectShim('<!DOCTYPE html><html><head lang="uk"><title>x</title></head></html>');
    expect(out.startsWith('<!DOCTYPE html><html><head lang="uk"><script>')).toBe(true);
  });
  it('keeps the doctype first when there is no <head>', () => {
    expect(injectShim('<!doctype html><p>hi').startsWith('<!doctype html><script>')).toBe(true);
  });
  it('does not mistake <header> for <head>', () => {
    expect(injectShim('<header>x</header>').startsWith('<script>')).toBe(true);
  });
});
