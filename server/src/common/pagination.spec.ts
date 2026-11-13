import { describe, it, expect } from 'vitest';
import { parsePagination } from './pagination.js';

describe('parsePagination', () => {
  it('returns empty options when limit and skip are omitted', () => {
    expect(parsePagination(undefined, undefined)).toEqual({});
    expect(parsePagination('', '')).toEqual({});
  });

  it('clamps limit to [1, 500] and skip to >= 0', () => {
    expect(parsePagination('25', '10')).toEqual({ limit: 25, skip: 10 });
    expect(parsePagination('9999', '-5')).toEqual({ limit: 500 });
    expect(parsePagination('0', '0')).toEqual({ skip: 0 });
  });
});
