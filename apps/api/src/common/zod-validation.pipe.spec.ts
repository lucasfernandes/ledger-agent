import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe';

const schema = z.object({
  owner: z.string().min(1),
  amount: z.number().int().positive(),
  nested: z.object({ flag: z.boolean() }).optional(),
});

function rejection(pipe: ZodValidationPipe<typeof schema>, value: unknown): BadRequestException {
  try {
    pipe.transform(value);
  } catch (error) {
    if (error instanceof BadRequestException) {
      return error;
    }
    throw error;
  }
  throw new Error('expected the pipe to reject');
}

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(schema);

  it('returns the parsed value and strips unknown keys', () => {
    expect(pipe.transform({ owner: 'Ana', amount: 100, extra: true })).toEqual({
      owner: 'Ana',
      amount: 100,
    });
  });

  it('throws 400 listing every issue with its path', () => {
    const error = rejection(pipe, { owner: '', amount: 1.5, nested: { flag: 'yes' } });

    expect(error.getStatus()).toBe(400);
    const body = error.getResponse() as { message: string; issues: { path: string }[] };
    expect(body.message).toBe('Validation failed');
    expect(body.issues.map((issue) => issue.path).sort()).toEqual([
      'amount',
      'nested.flag',
      'owner',
    ]);
  });

  it('rejects a non-object body', () => {
    const error = rejection(pipe, undefined);

    expect(error.getStatus()).toBe(400);
  });
});
