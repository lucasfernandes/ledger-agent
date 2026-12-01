import { types } from 'pg';
import { INT8_OID, parseInt8, registerTypeParsers } from './type-parsers';

describe('parseInt8', () => {
  it.each([
    ['0', 0],
    ['12345', 12345],
    ['-500', -500],
    ['9007199254740991', Number.MAX_SAFE_INTEGER],
    ['-9007199254740991', Number.MIN_SAFE_INTEGER],
  ])('parses %s as a number', (input, expected) => {
    expect(parseInt8(input)).toBe(expected);
  });

  it.each(['9007199254740992', '9223372036854775807', '-9007199254740992'])(
    'throws for %s, outside the safe integer range',
    (input) => {
      expect(() => parseInt8(input)).toThrow(RangeError);
    },
  );
});

describe('registerTypeParsers', () => {
  it('installs parseInt8 as the global int8 parser', () => {
    registerTypeParsers();

    expect(types.getTypeParser(INT8_OID, 'text')).toBe(parseInt8);
  });
});
