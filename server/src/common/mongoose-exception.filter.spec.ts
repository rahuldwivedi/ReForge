import { describe, it, expect, vi } from 'vitest';
import { MongooseExceptionFilter } from './mongoose-exception.filter.js';

describe('MongooseExceptionFilter', () => {
  const makeHost = () => {
    const json = vi.fn();
    const status = vi.fn().mockReturnValue({ json });
    const host: any = {
      switchToHttp: () => ({
        getResponse: () => ({ status })
      })
    };
    return { host, status, json };
  };

  it('maps Mongoose CastError to HTTP 400', () => {
    const filter = new MongooseExceptionFilter();
    const { host, status, json } = makeHost();
    filter.catch({ name: 'CastError', message: 'Cast to ObjectId failed' }, host);
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });

  it('maps Mongo duplicate key 11000 to HTTP 409', () => {
    const filter = new MongooseExceptionFilter();
    const { host, status } = makeHost();
    filter.catch({ code: 11000 }, host);
    expect(status).toHaveBeenCalledWith(409);
  });
});
