import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ObjectIdParamPipe } from './object-id.pipe.js';

describe('ObjectIdParamPipe', () => {
  const pipe = new ObjectIdParamPipe();

  it('rejects malformed database route parameters', () => {
    expect(() => pipe.transform('not-an-object-id', { type: 'param', data: 'projectId', metatype: String })).toThrow(BadRequestException);
  });

  it('permits valid ids and non-database route parameters', () => {
    const id = new Types.ObjectId().toString();
    expect(pipe.transform(id, { type: 'param', data: 'projectId', metatype: String })).toBe(id);
    expect(pipe.transform('BP-0001', { type: 'param', data: 'blueprintId', metatype: String })).toBe('BP-0001');
  });
});
