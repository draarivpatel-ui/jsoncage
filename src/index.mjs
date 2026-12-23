/*
 * jsoncage core.
 *
 * This file is the single source of truth for both module builds. It has no
 * static imports and no runtime dependencies. The CommonJS build is generated
 * by scripts/build-cjs.mjs.
 */

export const JSONCAGE_ERROR_CODES = Object.freeze({
  DUPLICATE_KEY: 'JSONCAGE_DUPLICATE_KEY',
  PROTOTYPE_KEY: 'JSONCAGE_PROTOTYPE_KEY',
  MAX_DEPTH: 'JSONCAGE_MAX_DEPTH',
  MAX_BYTES: 'JSONCAGE_MAX_BYTES',
  MAX_NODES: 'JSONCAGE_MAX_NODES',
  MAX_KEYS: 'JSONCAGE_MAX_KEYS',
  MAX_ARRAY_LENGTH: 'JSONCAGE_MAX_ARRAY_LENGTH',
  MAX_STRING_LENGTH: 'JSONCAGE_MAX_STRING_LENGTH',
  MAX_KEY_LENGTH: 'JSONCAGE_MAX_KEY_LENGTH',
  LONE_SURROGATE: 'JSONCAGE_LONE_SURROGATE',
  NUMBER_OVERFLOW: 'JSONCAGE_NUMBER_OVERFLOW',
  UNSAFE_INTEGER: 'JSONCAGE_UNSAFE_INTEGER',
  INVALID_UTF8: 'JSONCAGE_INVALID_UTF8',
  SYNTAX_ERROR: 'JSONCAGE_SYNTAX_ERROR',
  BOM_REJECTED: 'JSONCAGE_BOM_REJECTED',
  NUL_REJECTED: 'JSONCAGE_NUL_REJECTED',
  INVALID_INPUT: 'JSONCAGE_INVALID_INPUT',
  INVALID_OPTIONS: 'JSONCAGE_INVALID_OPTIONS',
  POINTER_SYNTAX: 'JSONCAGE_POINTER_SYNTAX',
  POINTER_NOT_FOUND: 'JSONCAGE_POINTER_NOT_FOUND',
  UNSUPPORTED_VALUE: 'JSONCAGE_UNSUPPORTED_VALUE',
  CYCLE_DETECTED: 'JSONCAGE_CYCLE_DETECTED'
});

export const CODE = JSONCAGE_ERROR_CODES;

export class JsonCageError extends Error {
  constructor(code, message, details) {
    super(code + ': ' + message);
    this.name = 'JsonCageError';
    this.code = code;
    this.reason = message;
    if (details && typeof details === 'object') {
      for (const key of Object.keys(details)) {
        if (details[key] !== undefined) this[key] = details[key];
      }
    }
  }

  toJSON() {
    const output = {
      name: this.name,
      code: this.code,
      reason: this.reason
    };
    for (const key of ['position', 'path', 'key', 'limit', 'actual', 'depth']) {
      if (this[key] !== undefined) output[key] = this[key];
    }
    return output;
  }
}

const ERROR = JSONCAGE_ERROR_CODES;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const DEFAULT_OPTIONS = Object.freeze({
  maxBytes: 1048576,
  maxOutputBytes: 1048576,
  maxDepth: 32,
  maxKeys: 1000,
  maxArrayLength: 10000,
  maxNodes: 50000,
  maxStringLength: 65536,
  maxKeyLength: 256,
  duplicateKeys: 'reject',
  protoPolicy: 'reject',
  nullPrototype: true,
  rejectBom: true,
  rejectNulKeys: true,
  rejectNulStrings: false,
  rejectUnsafeIntegers: false,
  rejectNumberOverflow: true,
  maxPointerBytes: 4096,
  maxPointerSegments: 128
});
const OPTION_KEYS = new Set(Object.keys(DEFAULT_OPTIONS));
const INTEGER_OPTION_KEYS = [
  'maxBytes',
  'maxOutputBytes',
  'maxDepth',
  'maxKeys',
  'maxArrayLength',
  'maxNodes',
  'maxStringLength',
  'maxKeyLength',
  'maxPointerBytes',
  'maxPointerSegments'
];
const BOOLEAN_OPTION_KEYS = [
  'nullPrototype',
  'rejectBom',
  'rejectNulKeys',
  'rejectNulStrings',
  'rejectUnsafeIntegers',
  'rejectNumberOverflow'
];

function invalidOptions(message, key) {
  throw new JsonCageError(ERROR.INVALID_OPTIONS, message, { key });
}

function normalizeOptions(input) {
  if (input === undefined || input === null) input = {};
  if (typeof input !== 'object' || Array.isArray(input)) {
    invalidOptions('options must be a plain object');
  }
  const output = { ...DEFAULT_OPTIONS };
  for (const key of Object.keys(input)) {
    if (!OPTION_KEYS.has(key)) invalidOptions('unknown option', key);
    if (input[key] !== undefined) output[key] = input[key];
  }
  for (const key of INTEGER_OPTION_KEYS) {
    const value = output[key];
    const minimum = key === 'maxStringLength' || key === 'maxKeyLength' || key === 'maxPointerSegments' ? 0 : 1;
    if (!Number.isSafeInteger(value) || value < minimum || value > 4294967295) {
      invalidOptions(key + ' must be a safe integer within the supported range', key);
    }
  }
  for (const key of BOOLEAN_OPTION_KEYS) {
    if (typeof output[key] !== 'boolean') invalidOptions(key + ' must be a boolean', key);
  }
  if (!['reject', 'first', 'last'].includes(output.duplicateKeys)) {
    invalidOptions("duplicateKeys must be 'reject', 'first', or 'last'", 'duplicateKeys');
  }
  if (!['reject', 'strip'].includes(output.protoPolicy)) {
    invalidOptions("protoPolicy must be 'reject' or 'strip'", 'protoPolicy');
  }
  return output;
}

function mergeOptions(base, overrides) {
  if (overrides === undefined || overrides === null) return normalizeOptions(base);
  if (typeof overrides !== 'object' || Array.isArray(overrides)) {
    invalidOptions('options must be a plain object');
  }
  const merged = { ...base, ...overrides };
  for (const key of Object.keys(overrides)) {
    if (overrides[key] === undefined && OPTION_KEYS.has(key)) merged[key] = base[key];
  }
  return normalizeOptions(merged);
}

function isHighSurrogate(unit) {
  return unit >= 0xd800 && unit <= 0xdbff;
}

function isLowSurrogate(unit) {
  return unit >= 0xdc00 && unit <= 0xdfff;
}

function utf8ByteLength(text) {
  let bytes = 0;
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (unit <= 0x7f) {
      bytes += 1;
    } else if (unit <= 0x7ff) {
      bytes += 2;
    } else if (isHighSurrogate(unit) && index + 1 < text.length && isLowSurrogate(text.charCodeAt(index + 1))) {
      bytes += 4;
      index += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function hasLoneSurrogate(text) {
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (isHighSurrogate(unit)) {
      if (index + 1 < text.length && isLowSurrogate(text.charCodeAt(index + 1))) {
        index += 1;
      } else {
        return true;
      }
    } else if (isLowSurrogate(unit)) {
      return true;
    }
  }
  return false;
}

function makeFinding(code, message, details) {
  const finding = { code, message };
  if (details && typeof details === 'object') {
    for (const key of Object.keys(details)) {
      if (details[key] !== undefined) finding[key] = details[key];
    }
  }
  return finding;
}

function snapshotStats(stats) {
  return {
    bytes: stats.bytes,
    maxDepthObserved: stats.maxDepthObserved,
    totalNodes: stats.totalNodes,
    duplicateKeysFound: stats.duplicateKeysFound,
    dangerousKeysFound: stats.dangerousKeysFound,
    unsafeIntegersFound: stats.unsafeIntegersFound,
    loneSurrogatesFound: stats.loneSurrogatesFound
  };
}

function emptyStats() {
  return {
    bytes: 0,
    maxDepthObserved: 0,
    totalNodes: 0,
    duplicateKeysFound: 0,
    dangerousKeysFound: 0,
    unsafeIntegersFound: 0,
    loneSurrogatesFound: 0
  };
}

function hexDigit(unit) {
  if (unit >= 0x30 && unit <= 0x39) return unit - 0x30;
  if (unit >= 0x41 && unit <= 0x46) return unit - 0x41 + 10;
  if (unit >= 0x61 && unit <= 0x66) return unit - 0x61 + 10;
  return -1;
}

function readHex4(text, position) {
  if (position + 4 > text.length) return -1;
  let value = 0;
  for (let index = 0; index < 4; index += 1) {
    const digit = hexDigit(text.charCodeAt(position + index));
    if (digit < 0) return -1;
    value = value * 16 + digit;
  }
  return value;
}

function isDigit(unit) {
  return unit >= 0x30 && unit <= 0x39;
}

function numberMantissaHasNonZeroDigit(raw) {
  for (let index = 0; index < raw.length; index += 1) {
    const unit = raw.charCodeAt(index);
    if (unit === 0x65 || unit === 0x45) break;
    if (unit >= 0x31 && unit <= 0x39) return true;
  }
  return false;
}

function isWhitespaceUnit(unit) {
  return unit === 0x20 || unit === 0x09 || unit === 0x0a || unit === 0x0d;
}

function setOwnData(object, key, value) {
  Object.defineProperty(object, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}

function parseJsonText(text, options, inspection) {
  const stats = emptyStats();
  stats.bytes = utf8ByteLength(text);
  const findings = inspection ? inspection.findings : null;
  let position = 0;
  let state = 'value';
  let root;
  const stack = [];

  function raise(code, message, details) {
    const error = new JsonCageError(code, message, details);
    error.stats = snapshotStats(stats);
    throw error;
  }

  function syntax(message, atPosition) {
    raise(ERROR.SYNTAX_ERROR, message, { position: atPosition === undefined ? position : atPosition });
  }

  function recoverable(code, message, details) {
    if (inspection) {
      findings.push(makeFinding(code, message, details));
      return;
    }
    raise(code, message, details);
  }

  function observeDepth(depth) {
    if (depth > stats.maxDepthObserved) stats.maxDepthObserved = depth;
  }

  function countNode() {
    stats.totalNodes += 1;
    if (stats.totalNodes > options.maxNodes) {
      raise(ERROR.MAX_NODES, 'maximum JSON node count exceeded', {
        position,
        limit: options.maxNodes,
        actual: stats.totalNodes
      });
    }
  }

  function skipWhitespace() {
    while (position < text.length && isWhitespaceUnit(text.charCodeAt(position))) position += 1;
  }

  if (stats.bytes > options.maxBytes) {
    raise(ERROR.MAX_BYTES, 'maximum UTF-8 byte length exceeded', {
      position: 0,
      limit: options.maxBytes,
      actual: stats.bytes
    });
  }

  if (text.charCodeAt(0) === 0xfeff) {
    if (options.rejectBom) {
      if (inspection) {
        findings.push(makeFinding(ERROR.BOM_REJECTED, 'UTF-8 byte order mark is not valid JSON', { position: 0 }));
        position = 1;
      } else {
        raise(ERROR.BOM_REJECTED, 'UTF-8 byte order mark is not valid JSON', { position: 0 });
      }
    } else {
      position = 1;
    }
  }

  function addStringUnits(currentUnits, additionalUnits, isKey) {
    const nextUnits = currentUnits + additionalUnits;
    if (nextUnits > options.maxStringLength) {
      raise(ERROR.MAX_STRING_LENGTH, 'maximum string length exceeded', {
        position,
        limit: options.maxStringLength,
        actual: nextUnits
      });
    }
    if (isKey && nextUnits > options.maxKeyLength) {
      raise(ERROR.MAX_KEY_LENGTH, 'maximum object key length exceeded', {
        position,
        limit: options.maxKeyLength,
        actual: nextUnits
      });
    }
    return nextUnits;
  }

  function loneSurrogate(atPosition, isKey) {
    stats.loneSurrogatesFound += 1;
    recoverable(ERROR.LONE_SURROGATE, 'lone UTF-16 surrogate in ' + (isKey ? 'object key' : 'string'), {
      position: atPosition
    });
  }

  function parseStringAt(isKey) {
    const quotePosition = position;
    position += 1;
    let output = '';
    let units = 0;

    while (position < text.length) {
      const unit = text.charCodeAt(position);

      if (unit === 0x22) {
        position += 1;
        return output;
      }

      if (unit < 0x20) {
        syntax('unescaped control character in string', position);
      }

      if (unit === 0x5c) {
        const escapePosition = position;
        position += 1;
        if (position >= text.length) syntax('unterminated escape sequence', escapePosition);
        const escapeUnit = text.charCodeAt(position);
        position += 1;
        let decoded = '';
        let decodedUnits = 1;

        if (escapeUnit === 0x22) decoded = '"';
        else if (escapeUnit === 0x5c) decoded = '\\';
        else if (escapeUnit === 0x2f) decoded = '/';
        else if (escapeUnit === 0x62) decoded = '\b';
        else if (escapeUnit === 0x66) decoded = '\f';
        else if (escapeUnit === 0x6e) decoded = '\n';
        else if (escapeUnit === 0x72) decoded = '\r';
        else if (escapeUnit === 0x74) decoded = '\t';
        else if (escapeUnit === 0x75) {
          const codeUnit = readHex4(text, position);
          if (codeUnit < 0) syntax('invalid Unicode escape sequence', escapePosition);
          position += 4;
          if (isHighSurrogate(codeUnit)) {
            if (
              position + 6 <= text.length &&
              text.charCodeAt(position) === 0x5c &&
              text.charCodeAt(position + 1) === 0x75
            ) {
              const lowUnit = readHex4(text, position + 2);
              if (isLowSurrogate(lowUnit)) {
                decoded = String.fromCharCode(codeUnit) + String.fromCharCode(lowUnit);
                decodedUnits = 2;
                position += 6;
              } else {
                loneSurrogate(escapePosition, isKey);
                decoded = '\ufffd';
                decodedUnits = 1;
              }
            } else {
              loneSurrogate(escapePosition, isKey);
              decoded = '\ufffd';
              decodedUnits = 1;
            }
          } else if (isLowSurrogate(codeUnit)) {
            loneSurrogate(escapePosition, isKey);
            decoded = '\ufffd';
            decodedUnits = 1;
          } else {
            decoded = String.fromCharCode(codeUnit);
            decodedUnits = 1;
          }
        } else {
          syntax('invalid escape sequence', escapePosition);
        }

        units = addStringUnits(units, decodedUnits, isKey);
        output += decoded;
        continue;
      }

      if (isHighSurrogate(unit)) {
        const nextUnit = position + 1 < text.length ? text.charCodeAt(position + 1) : 0;
        if (isLowSurrogate(nextUnit)) {
          units = addStringUnits(units, 2, isKey);
          output += text[position] + text[position + 1];
          position += 2;
        } else {
          loneSurrogate(position, isKey);
          units = addStringUnits(units, 1, isKey);
          output += '\ufffd';
          position += 1;
        }
        continue;
      }

      if (isLowSurrogate(unit)) {
        loneSurrogate(position, isKey);
        units = addStringUnits(units, 1, isKey);
        output += '\ufffd';
        position += 1;
        continue;
      }

      units = addStringUnits(units, 1, isKey);
      output += text[position];
      position += 1;
    }

    syntax('unterminated string', quotePosition);
    return '';
  }

  function startContainer(type) {
    const depth = stack.length + 1;
    if (depth > options.maxDepth) {
      raise(ERROR.MAX_DEPTH, 'maximum JSON nesting depth exceeded', {
        position,
        limit: options.maxDepth,
        actual: depth,
        depth
      });
    }
    observeDepth(depth);
    countNode();
    position += 1;
    if (type === 'object') {
      const object = options.nullPrototype ? Object.create(null) : {};
      stack.push({
        type,
        value: object,
        keys: new Set(),
        keyCount: 0,
        pendingKey: undefined,
        discardPending: false
      });
      state = 'object-start';
    } else {
      stack.push({
        type,
        value: [],
        elementCount: 0
      });
      state = 'array-start';
    }
  }

  function completeValue(value, alreadyCounted) {
    if (!alreadyCounted) {
      countNode();
      observeDepth(stack.length);
    }

    if (stack.length === 0) {
      root = value;
      state = 'end';
      return;
    }

    const frame = stack[stack.length - 1];
    if (frame.type === 'array') {
      if (frame.elementCount >= options.maxArrayLength) {
        raise(ERROR.MAX_ARRAY_LENGTH, 'maximum array length exceeded', {
          position,
          limit: options.maxArrayLength,
          actual: frame.elementCount + 1
        });
      }
      frame.value.push(value);
      frame.elementCount += 1;
      state = 'array-comma-or-end';
      return;
    }

    const key = frame.pendingKey;
    frame.pendingKey = undefined;
    if (!frame.discardPending) setOwnData(frame.value, key, value);
    frame.discardPending = false;
    state = 'object-comma-or-end';
  }

  function closeContainer() {
    const frame = stack.pop();
    completeValue(frame.value, true);
  }

  function parseObjectKey() {
    const frame = stack[stack.length - 1];
    const keyPosition = position;
    const key = parseStringAt(true);
    frame.keyCount += 1;
    if (frame.keyCount > options.maxKeys) {
      raise(ERROR.MAX_KEYS, 'maximum object key count exceeded', {
        position: keyPosition,
        limit: options.maxKeys,
        actual: frame.keyCount
      });
    }

    let discard = false;
    const duplicate = frame.keys.has(key);
    frame.keys.add(key);
    if (duplicate) {
      stats.duplicateKeysFound += 1;
      if (options.duplicateKeys === 'reject') {
        recoverable(ERROR.DUPLICATE_KEY, 'duplicate object key after Unicode escape decoding', {
          position: keyPosition,
          key
        });
        discard = true;
      } else if (options.duplicateKeys === 'first') {
        discard = true;
      }
    }

    if (DANGEROUS_KEYS.has(key)) {
      stats.dangerousKeysFound += 1;
      if (options.protoPolicy === 'reject') {
        recoverable(ERROR.PROTOTYPE_KEY, 'prototype pollution key rejected', {
          position: keyPosition,
          key
        });
        discard = true;
      } else if (options.protoPolicy === 'strip') {
        discard = true;
      }
    }

    if (options.rejectNulKeys && key.includes('\0')) {
      recoverable(ERROR.NUL_REJECTED, 'NUL character rejected in object key', {
        position: keyPosition,
        key: '<redacted>'
      });
      discard = true;
    }

    frame.pendingKey = key;
    frame.discardPending = discard;
    state = 'object-colon';
  }

  function parseNumber() {
    const start = position;
    if (text.charCodeAt(position) === 0x2d) position += 1;
    if (position >= text.length) syntax('incomplete number', start);

    const first = text.charCodeAt(position);
    if (first === 0x30) {
      position += 1;
      if (position < text.length && isDigit(text.charCodeAt(position))) {
        syntax('leading zero in number', start);
      }
    } else if (first >= 0x31 && first <= 0x39) {
      while (position < text.length && isDigit(text.charCodeAt(position))) position += 1;
    } else {
      syntax('invalid number', start);
    }

    if (position < text.length && text.charCodeAt(position) === 0x2e) {
      position += 1;
      if (position >= text.length || !isDigit(text.charCodeAt(position))) {
        syntax('fraction requires at least one digit', start);
      }
      while (position < text.length && isDigit(text.charCodeAt(position))) position += 1;
    }

    if (position < text.length && (text.charCodeAt(position) === 0x65 || text.charCodeAt(position) === 0x45)) {
      position += 1;
      if (position < text.length && (text.charCodeAt(position) === 0x2b || text.charCodeAt(position) === 0x2d)) {
        position += 1;
      }
      if (position >= text.length || !isDigit(text.charCodeAt(position))) {
        syntax('exponent requires at least one digit', start);
      }
      while (position < text.length && isDigit(text.charCodeAt(position))) position += 1;
    }

    const raw = text.slice(start, position);
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      if (options.rejectNumberOverflow) {
        recoverable(ERROR.NUMBER_OVERFLOW, 'number overflows the finite IEEE-754 range', {
          position: start
        });
      }
    } else if (value === 0 && numberMantissaHasNonZeroDigit(raw)) {
      if (options.rejectNumberOverflow) {
        recoverable(ERROR.NUMBER_OVERFLOW, 'nonzero number underflows to zero in the finite IEEE-754 range', {
          position: start
        });
      }
    } else if (Number.isInteger(value) && Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      stats.unsafeIntegersFound += 1;
      if (options.rejectUnsafeIntegers) {
        recoverable(ERROR.UNSAFE_INTEGER, 'integer is outside the exact IEEE-754 safe integer range', {
          position: start
        });
      }
    }
    completeValue(value, false);
  }

  function consumeLiteral(literal, value) {
    if (!text.startsWith(literal, position)) syntax('invalid literal', position);
    position += literal.length;
    completeValue(value, false);
  }

  while (true) {
    skipWhitespace();

    if (state === 'end') {
      if (position !== text.length) syntax('unexpected trailing input', position);
      break;
    }

    if (position >= text.length) syntax('unexpected end of JSON input', position);

    const unit = text.charCodeAt(position);

    if (state === 'value') {
      if (unit === 0x7b) {
        startContainer('object');
      } else if (unit === 0x5b) {
        startContainer('array');
      } else if (unit === 0x22) {
        const value = parseStringAt(false);
        if (options.rejectNulStrings && value.includes('\0')) {
          recoverable(ERROR.NUL_REJECTED, 'NUL character rejected in string', { position });
        }
        completeValue(value, false);
      } else if (unit === 0x74) {
        consumeLiteral('true', true);
      } else if (unit === 0x66) {
        consumeLiteral('false', false);
      } else if (unit === 0x6e) {
        consumeLiteral('null', null);
      } else if (unit === 0x2d || isDigit(unit)) {
        parseNumber();
      } else {
        syntax('invalid JSON value', position);
      }
      continue;
    }

    if (state === 'object-start') {
      if (unit === 0x7d) {
        position += 1;
        closeContainer();
      } else if (unit === 0x22) {
        parseObjectKey();
      } else {
        syntax("expected object key or closing brace", position);
      }
      continue;
    }

    if (state === 'object-key') {
      if (unit !== 0x22) syntax('expected object key after comma', position);
      parseObjectKey();
      continue;
    }

    if (state === 'object-colon') {
      if (unit !== 0x3a) syntax('expected colon after object key', position);
      position += 1;
      state = 'value';
      continue;
    }

    if (state === 'object-comma-or-end') {
      if (unit === 0x2c) {
        position += 1;
        state = 'object-key';
      } else if (unit === 0x7d) {
        position += 1;
        closeContainer();
      } else {
        syntax('expected comma or closing brace in object', position);
      }
      continue;
    }

    if (state === 'array-start') {
      if (unit === 0x5d) {
        position += 1;
        closeContainer();
      } else {
        state = 'value';
      }
      continue;
    }

    if (state === 'array-comma-or-end') {
      if (unit === 0x2c) {
        position += 1;
        state = 'value';
      } else if (unit === 0x5d) {
        position += 1;
        closeContainer();
      } else {
        syntax('expected comma or closing bracket in array', position);
      }
      continue;
    }

    syntax('internal parser state error', position);
  }

  return {
    value: root,
    stats: snapshotStats(stats),
    findings: findings ? findings.slice() : []
  };
}

function decodeUtf8Bytes(input, options) {
  let view = null;
  if (input instanceof Uint8Array) {
    view = input;
  } else if (ArrayBuffer.isView(input)) {
    view = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  } else if (input instanceof ArrayBuffer) {
    view = new Uint8Array(input);
  } else if (typeof SharedArrayBuffer !== 'undefined' && input instanceof SharedArrayBuffer) {
    view = new Uint8Array(input);
  }

  if (!view) {
    throw new JsonCageError(ERROR.INVALID_INPUT, 'expected a string, Uint8Array, ArrayBuffer, or ArrayBuffer view');
  }

  if (view.byteLength > options.maxBytes) {
    const error = new JsonCageError(ERROR.MAX_BYTES, 'maximum UTF-8 byte length exceeded', {
      limit: options.maxBytes,
      actual: view.byteLength
    });
    error.stats = { ...emptyStats(), bytes: view.byteLength };
    throw error;
  }

  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(view);
  } catch {
    const error = new JsonCageError(ERROR.INVALID_UTF8, 'input is not well-formed UTF-8');
    error.stats = { ...emptyStats(), bytes: view.byteLength };
    throw error;
  }
}

function parseStringWithOptions(input, options) {
  if (typeof input !== 'string') {
    throw new JsonCageError(ERROR.INVALID_INPUT, 'expected a JSON string input');
  }
  return parseJsonText(input, options, null).value;
}

function parseBytesWithOptions(input, options) {
  if (typeof input === 'string') {
    throw new JsonCageError(ERROR.INVALID_INPUT, 'parseSafeJsonBytes expects bytes, not a string');
  }
  const text = decodeUtf8Bytes(input, options);
  return parseJsonText(text, options, null).value;
}

export function parseSafeJson(input, options) {
  const normalized = normalizeOptions(options);
  return parseStringWithOptions(input, normalized);
}

export function parseSafeJsonBytes(input, options) {
  const normalized = normalizeOptions(options);
  return parseBytesWithOptions(input, normalized);
}

function fallbackStatsForInput(input) {
  const stats = emptyStats();
  if (typeof input === 'string') stats.bytes = utf8ByteLength(input);
  else if (input instanceof Uint8Array || ArrayBuffer.isView(input) || input instanceof ArrayBuffer) stats.bytes = input.byteLength;
  return stats;
}

export function inspectJsonPayload(input, options) {
  const normalized = normalizeOptions(options);
  const inspection = { findings: [] };
  try {
    const text = typeof input === 'string' ? input : decodeUtf8Bytes(input, normalized);
    const result = parseJsonText(text, normalized, inspection);
    return {
      ok: inspection.findings.length === 0,
      findings: inspection.findings.slice(),
      stats: result.stats
    };
  } catch (error) {
    if (!(error instanceof JsonCageError)) throw error;
    inspection.findings.push(makeFinding(error.code, error.reason, {
      position: error.position,
      path: error.path,
      key: error.key,
      limit: error.limit,
      actual: error.actual,
      depth: error.depth
    }));
    return {
      ok: false,
      findings: inspection.findings.slice(),
      stats: error.stats || fallbackStatsForInput(input)
    };
  }
}

function decodePointerSegment(segment, position) {
  let output = '';
  for (let index = 0; index < segment.length; index += 1) {
    const character = segment[index];
    if (character !== '~') {
      output += character;
      continue;
    }
    const next = segment[index + 1];
    if (next === '0') output += '~';
    else if (next === '1') output += '/';
    else {
      throw new JsonCageError(ERROR.POINTER_SYNTAX, 'invalid JSON Pointer tilde escape', { position: position + index });
    }
    index += 1;
  }
  return output;
}

function readPointerOwnDataValue(container, key, path, notFoundMessage) {
  const descriptor = Object.getOwnPropertyDescriptor(container, key);
  if (!descriptor) {
    throw new JsonCageError(ERROR.POINTER_NOT_FOUND, notFoundMessage, {
      key,
      path
    });
  }
  if (!Object.hasOwn(descriptor, 'value')) {
    throw new JsonCageError(ERROR.UNSUPPORTED_VALUE, 'accessor properties are not JSON data', {
      key,
      path
    });
  }
  return descriptor.value;
}

export function resolveJsonPointer(document, pointer, options) {
  const normalized = normalizeOptions(options);
  if (typeof pointer !== 'string') {
    throw new JsonCageError(ERROR.INVALID_INPUT, 'JSON Pointer must be a string');
  }
  const pointerBytes = utf8ByteLength(pointer);
  if (pointerBytes > normalized.maxPointerBytes) {
    throw new JsonCageError(ERROR.MAX_BYTES, 'maximum JSON Pointer byte length exceeded', {
      limit: normalized.maxPointerBytes,
      actual: pointerBytes
    });
  }
  if (pointer === '') return document;
  if (!pointer.startsWith('/')) {
    throw new JsonCageError(ERROR.POINTER_SYNTAX, 'JSON Pointer must be empty or start with a slash', { position: 0 });
  }

  const rawSegments = pointer.slice(1).split('/');
  if (rawSegments.length > normalized.maxPointerSegments) {
    throw new JsonCageError(ERROR.POINTER_SYNTAX, 'maximum JSON Pointer segment count exceeded', {
      limit: normalized.maxPointerSegments,
      actual: rawSegments.length
    });
  }

  let current = document;
  const path = [];
  let segmentOffset = 1;
  for (let index = 0; index < rawSegments.length; index += 1) {
    const rawSegment = rawSegments[index];
    const segment = decodePointerSegment(rawSegment, segmentOffset);
    segmentOffset += rawSegment.length + 1;
    if (hasLoneSurrogate(segment)) {
      throw new JsonCageError(ERROR.LONE_SURROGATE, 'lone UTF-16 surrogate in JSON Pointer segment', {
        key: segment,
        path: path.join('')
      });
    }
    if (segment.length > normalized.maxKeyLength) {
      throw new JsonCageError(ERROR.MAX_KEY_LENGTH, 'maximum JSON Pointer segment length exceeded', {
        limit: normalized.maxKeyLength,
        actual: segment.length,
        path: path.join('')
      });
    }
    if (DANGEROUS_KEYS.has(segment)) {
      throw new JsonCageError(ERROR.PROTOTYPE_KEY, 'prototype pollution key rejected in JSON Pointer', {
        key: segment,
        path: path.join('')
      });
    }

    if (Array.isArray(current)) {
      if (!/^(0|[1-9][0-9]*)$/.test(segment)) {
        throw new JsonCageError(ERROR.POINTER_NOT_FOUND, 'array index must be a canonical non-negative integer', {
          key: segment,
          path: path.join('')
        });
      }
      if (segment.length > 15) {
        throw new JsonCageError(ERROR.POINTER_NOT_FOUND, 'array index is outside the array bounds', {
          key: segment,
          path: path.join('')
        });
      }
      const arrayIndex = Number(segment);
      if (arrayIndex >= current.length) {
        throw new JsonCageError(ERROR.POINTER_NOT_FOUND, 'array index is outside the array bounds', {
          key: segment,
          path: path.join('')
        });
      }
      current = readPointerOwnDataValue(
        current,
        String(arrayIndex),
        path.join(''),
        'array index does not exist as an own data element'
      );
    } else if (current !== null && typeof current === 'object') {
      current = readPointerOwnDataValue(
        current,
        segment,
        path.join(''),
        'object key does not exist as an own property'
      );
    } else {
      throw new JsonCageError(ERROR.POINTER_NOT_FOUND, 'cannot resolve through a primitive JSON value', {
        key: segment,
        path: path.join('')
      });
    }
    path.push('/' + rawSegment);
  }
  return current;
}

function isJsonObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
}

function isCanonicalArrayIndexName(name, length) {
  if (!/^(0|[1-9][0-9]*)$/.test(name)) return false;
  const index = Number(name);
  return index < length && String(index) === name;
}

function validateJsonDataShape(value, path) {
  if (Object.getOwnPropertySymbols(value).length > 0) {
    unsupportedValue('symbol-keyed properties are not representable as strict JSON', path);
  }
  const names = Object.getOwnPropertyNames(value);
  if (Array.isArray(value)) {
    for (const name of names) {
      if (name === 'length') continue;
      if (!isCanonicalArrayIndexName(name, value.length)) {
        unsupportedValue('array properties outside the element index range are not representable as strict JSON', path);
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, name);
      if (!descriptor || !descriptor.enumerable) {
        unsupportedValue('non-enumerable array elements are not representable as strict JSON', path);
      }
    }
    return;
  }
  if (names.length !== Object.keys(value).length) {
    unsupportedValue('non-enumerable object properties are not representable as strict JSON', path);
  }
}

function unsupportedValue(message, path) {
  throw new JsonCageError(ERROR.UNSUPPORTED_VALUE, message, { path });
}

function readEnumerableDataValue(object, key, path) {
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  if (!descriptor) return undefined;
  if (!Object.hasOwn(descriptor, 'value')) {
    unsupportedValue('accessor properties are not JSON data', path);
  }
  return descriptor.value;
}

function validateJsonPrimitive(value, options, path) {
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new JsonCageError(ERROR.NUMBER_OVERFLOW, 'non-finite numbers are not valid JSON', { path });
    }
    if (options.rejectUnsafeIntegers && Number.isInteger(value) && Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      throw new JsonCageError(ERROR.UNSAFE_INTEGER, 'integer is outside the exact IEEE-754 safe integer range', { path });
    }
    return;
  }
  if (typeof value === 'string') {
    if (value.length > options.maxStringLength) {
      throw new JsonCageError(ERROR.MAX_STRING_LENGTH, 'maximum string length exceeded', {
        limit: options.maxStringLength,
        actual: value.length,
        path
      });
    }
    if (hasLoneSurrogate(value)) {
      throw new JsonCageError(ERROR.LONE_SURROGATE, 'lone UTF-16 surrogate in string', { path });
    }
    if (options.rejectNulStrings && value.includes('\0')) {
      throw new JsonCageError(ERROR.NUL_REJECTED, 'NUL character rejected in string', { path });
    }
    return;
  }
  unsupportedValue('value is not representable as strict JSON', path);
}

function createResourceContext(options) {
  return {
    nodes: 0,
    maxDepthObserved: 0,
    countNode(depth, path, isContainer) {
      if (isContainer && depth > options.maxDepth) {
        throw new JsonCageError(ERROR.MAX_DEPTH, 'maximum JSON nesting depth exceeded', {
          limit: options.maxDepth,
          actual: depth,
          depth,
          path
        });
      }
      if (depth > this.maxDepthObserved) this.maxDepthObserved = depth;
      this.nodes += 1;
      if (this.nodes > options.maxNodes) {
        throw new JsonCageError(ERROR.MAX_NODES, 'maximum JSON node count exceeded', {
          limit: options.maxNodes,
          actual: this.nodes,
          depth,
          path
        });
      }
    }
  };
}

function validateMergeKey(key, options, path) {
  if (key.length > options.maxKeyLength) {
    throw new JsonCageError(ERROR.MAX_KEY_LENGTH, 'maximum object key length exceeded', {
      limit: options.maxKeyLength,
      actual: key.length,
      key,
      path
    });
  }
  if (hasLoneSurrogate(key)) {
    throw new JsonCageError(ERROR.LONE_SURROGATE, 'lone UTF-16 surrogate in object key', { key, path });
  }
  if (options.rejectNulKeys && key.includes('\0')) {
    throw new JsonCageError(ERROR.NUL_REJECTED, 'NUL character rejected in object key', { path });
  }
  if (DANGEROUS_KEYS.has(key)) {
    if (options.protoPolicy === 'strip') return false;
    throw new JsonCageError(ERROR.PROTOTYPE_KEY, 'prototype pollution key rejected', { key, path });
  }
  return true;
}

function cloneJsonValue(value, options, context, parentDepth, path, active) {
  if (value === null || typeof value !== 'object') {
    validateJsonPrimitive(value, options, path);
    context.countNode(parentDepth, path, false);
    return value;
  }
  if (!Array.isArray(value) && !isJsonObject(value)) {
    unsupportedValue('only plain objects, arrays, and JSON primitives are supported', path);
  }
  validateJsonDataShape(value, path);
  if (active.has(value)) {
    throw new JsonCageError(ERROR.CYCLE_DETECTED, 'cyclic object graph detected', { path });
  }

  const containerDepth = parentDepth + 1;
  const rootClone = Array.isArray(value) ? [] : Object.create(null);
  active.add(value);
  context.countNode(containerDepth, path, true);
  const stack = [{ source: value, target: rootClone, depth: containerDepth, path }];
  const ownsActive = true;

  try {
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      if (!frame.initialized) {
        frame.initialized = true;
        if (Array.isArray(frame.source)) {
          if (frame.source.length > options.maxArrayLength) {
            throw new JsonCageError(ERROR.MAX_ARRAY_LENGTH, 'maximum array length exceeded', {
              limit: options.maxArrayLength,
              actual: frame.source.length,
              path: frame.path
            });
          }
          frame.count = frame.source.length;
        } else {
          frame.keys = Object.keys(frame.source);
          if (frame.keys.length > options.maxKeys) {
            throw new JsonCageError(ERROR.MAX_KEYS, 'maximum object key count exceeded', {
              limit: options.maxKeys,
              actual: frame.keys.length,
              path: frame.path
            });
          }
          frame.count = frame.keys.length;
        }
        frame.index = 0;
      }

      if (frame.index >= frame.count) {
        active.delete(frame.source);
        stack.pop();
        continue;
      }

      let key;
      let childPath;
      if (Array.isArray(frame.source)) {
        key = String(frame.index);
        childPath = frame.path + '/' + frame.index;
      } else {
        key = frame.keys[frame.index];
        childPath = frame.path + '/' + key.replace(/~/g, '~0').replace(/\//g, '~1');
        if (!validateMergeKey(key, options, frame.path)) {
          frame.index += 1;
          continue;
        }
      }
      const child = readEnumerableDataValue(frame.source, key, childPath);
      frame.index += 1;

      if (child !== null && typeof child === 'object') {
        if (!Array.isArray(child) && !isJsonObject(child)) {
          unsupportedValue('only plain objects, arrays, and JSON primitives are supported', childPath);
        }
        validateJsonDataShape(child, childPath);
        if (active.has(child)) {
          throw new JsonCageError(ERROR.CYCLE_DETECTED, 'cyclic object graph detected', { path: childPath });
        }
        const childClone = Array.isArray(child) ? [] : Object.create(null);
        context.countNode(depthOfFrame(frame) + 1, childPath, true);
        if (Array.isArray(frame.target)) frame.target.push(childClone);
        else setOwnData(frame.target, key, childClone);
        active.add(child);
        stack.push({ source: child, target: childClone, depth: depthOfFrame(frame) + 1, path: childPath });
      } else {
        validateJsonPrimitive(child, options, childPath);
        context.countNode(depthOfFrame(frame), childPath, false);
        if (Array.isArray(frame.target)) frame.target.push(child);
        else setOwnData(frame.target, key, child);
      }
    }
  } catch (error) {
    if (ownsActive) {
      for (const frame of stack) active.delete(frame.source);
      active.delete(value);
    }
    throw error;
  }

  function depthOfFrame(frame) {
    return frame.depth;
  }

  return rootClone;
}

function makeMergeFrame(targetObject, patchObject, output, depth, path, options, context, activePatches, activeTargets) {
  if (activePatches.has(patchObject)) {
    throw new JsonCageError(ERROR.CYCLE_DETECTED, 'cyclic merge patch object graph detected', { path });
  }
  if (targetObject && activeTargets.has(targetObject)) {
    throw new JsonCageError(ERROR.CYCLE_DETECTED, 'cyclic merge target object graph detected', { path });
  }
  activePatches.add(patchObject);
  if (targetObject) activeTargets.add(targetObject);
  validateJsonDataShape(patchObject, path);
  if (targetObject) validateJsonDataShape(targetObject, path);

  const patchKeys = Object.keys(patchObject);
  if (patchKeys.length > options.maxKeys) {
    throw new JsonCageError(ERROR.MAX_KEYS, 'maximum object key count exceeded', {
      limit: options.maxKeys,
      actual: patchKeys.length,
      path
    });
  }
  const patchKeySet = new Set(patchKeys);
  const union = new Set(patchKeys);
  const targetKeys = targetObject ? Object.keys(targetObject) : [];
  if (targetKeys.length > options.maxKeys) {
    throw new JsonCageError(ERROR.MAX_KEYS, 'maximum object key count exceeded', {
      limit: options.maxKeys,
      actual: targetKeys.length,
      path
    });
  }
  for (const key of targetKeys) union.add(key);
  if (union.size > options.maxKeys) {
    throw new JsonCageError(ERROR.MAX_KEYS, 'maximum merged object key count exceeded', {
      limit: options.maxKeys,
      actual: union.size,
      path
    });
  }

  for (const key of targetKeys) {
    if (patchKeySet.has(key)) continue;
    if (!validateMergeKey(key, options, path)) continue;
    const childPath = path + '/' + key.replace(/~/g, '~0').replace(/\//g, '~1');
    const child = readEnumerableDataValue(targetObject, key, childPath);
    const cloned = cloneJsonValue(child, options, context, depth, childPath, new Set());
    setOwnData(output, key, cloned);
  }

  return {
    targetObject,
    patchObject,
    output,
    depth,
    path,
    patchKeys,
    index: 0
  };
}

export function applySafeMergePatch(target, patch, options) {
  const normalized = normalizeOptions(options);
  const context = createResourceContext(normalized);

  if (!isJsonObject(patch)) {
    return cloneJsonValue(patch, normalized, context, 0, '', new Set());
  }
  if (target === null || typeof target !== 'object') {
    validateJsonPrimitive(target, normalized, '');
  } else if (!Array.isArray(target) && !isJsonObject(target)) {
    unsupportedValue('merge target must contain only plain objects, arrays, and JSON primitives', '');
  }

  const rootOutput = Object.create(null);
  context.countNode(1, '', true);
  const activePatches = new Set();
  const activeTargets = new Set();
  const rootTarget = isJsonObject(target) ? target : null;
  const stack = [makeMergeFrame(rootTarget, patch, rootOutput, 1, '', normalized, context, activePatches, activeTargets)];

  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.patchKeys.length) {
      activePatches.delete(frame.patchObject);
      if (frame.targetObject) activeTargets.delete(frame.targetObject);
      stack.pop();
      continue;
    }

    const key = frame.patchKeys[frame.index];
    frame.index += 1;
    if (!validateMergeKey(key, normalized, frame.path)) continue;
    const childPath = frame.path + '/' + key.replace(/~/g, '~0').replace(/\//g, '~1');
    const patchValue = readEnumerableDataValue(frame.patchObject, key, childPath);

    if (patchValue === null) continue;

    if (isJsonObject(patchValue)) {
      const childOutput = Object.create(null);
      context.countNode(frame.depth + 1, childPath, true);
      setOwnData(frame.output, key, childOutput);
      let childTarget = null;
      if (
        frame.targetObject &&
        Object.hasOwn(frame.targetObject, key) &&
        isJsonObject(readEnumerableDataValue(frame.targetObject, key, childPath))
      ) {
        childTarget = readEnumerableDataValue(frame.targetObject, key, childPath);
        if (activeTargets.has(childTarget)) {
          throw new JsonCageError(ERROR.CYCLE_DETECTED, 'cyclic merge target object graph detected', { path: childPath });
        }
      }
      stack.push(makeMergeFrame(
        childTarget,
        patchValue,
        childOutput,
        frame.depth + 1,
        childPath,
        normalized,
        context,
        activePatches,
        activeTargets
      ));
    } else {
      const cloned = cloneJsonValue(patchValue, normalized, context, frame.depth, childPath, new Set());
      setOwnData(frame.output, key, cloned);
    }
  }

  return rootOutput;
}

function escapeJsonString(value, path) {
  let output = '"';
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit === 0x22) output += '\\"';
    else if (unit === 0x5c) output += '\\\\';
    else if (unit === 0x08) output += '\\b';
    else if (unit === 0x0c) output += '\\f';
    else if (unit === 0x0a) output += '\\n';
    else if (unit === 0x0d) output += '\\r';
    else if (unit === 0x09) output += '\\t';
    else if (unit < 0x20) output += '\\u' + unit.toString(16).padStart(4, '0');
    else if (isHighSurrogate(unit)) {
      if (index + 1 < value.length && isLowSurrogate(value.charCodeAt(index + 1))) {
        output += value[index] + value[index + 1];
        index += 1;
      } else {
        throw new JsonCageError(ERROR.LONE_SURROGATE, 'lone UTF-16 surrogate in string', { path });
      }
    } else if (isLowSurrogate(unit)) {
      throw new JsonCageError(ERROR.LONE_SURROGATE, 'lone UTF-16 surrogate in string', { path });
    } else {
      output += value[index];
    }
  }
  return output + '"';
}

function validateContainerForSerialization(value, path) {
  if (!Array.isArray(value) && !isJsonObject(value)) {
    unsupportedValue('only plain objects, arrays, and JSON primitives are supported', path);
  }
  validateJsonDataShape(value, path);
}

function serializePrimitive(value, options, path) {
  validateJsonPrimitive(value, options, path);
  if (typeof value === 'string') return escapeJsonString(value, path);
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return 'null';
}

function serializeJson(value, options, canonical) {
  const parts = [];
  let outputBytes = 0;
  const context = createResourceContext(options);
  const active = new Set();

  function append(piece) {
    outputBytes += utf8ByteLength(piece);
    if (outputBytes > options.maxOutputBytes) {
      throw new JsonCageError(ERROR.MAX_BYTES, 'maximum serialized output byte length exceeded', {
        limit: options.maxOutputBytes,
        actual: outputBytes
      });
    }
    parts.push(piece);
  }

  function pushContainer(container, depth, path) {
    validateContainerForSerialization(container, path);
    if (active.has(container)) {
      throw new JsonCageError(ERROR.CYCLE_DETECTED, 'cyclic object graph detected', { path });
    }
    context.countNode(depth, path, true);
    active.add(container);
    let frame;
    if (Array.isArray(container)) {
      if (container.length > options.maxArrayLength) {
        throw new JsonCageError(ERROR.MAX_ARRAY_LENGTH, 'maximum array length exceeded', {
          limit: options.maxArrayLength,
          actual: container.length,
          path
        });
      }
      append('[');
      frame = { type: 'array', value: container, count: container.length, index: 0, depth, path };
    } else {
      const keys = Object.keys(container);
      if (keys.length > options.maxKeys) {
        throw new JsonCageError(ERROR.MAX_KEYS, 'maximum object key count exceeded', {
          limit: options.maxKeys,
          actual: keys.length,
          path
        });
      }
      if (canonical) keys.sort();
      append('{');
      frame = { type: 'object', value: container, keys, count: keys.length, index: 0, depth, path };
    }
    return frame;
  }

  const stack = [];
  if (value !== null && typeof value === 'object') {
    stack.push(pushContainer(value, 1, ''));
  } else {
    context.countNode(0, '', false);
    append(serializePrimitive(value, options, ''));
    return parts.join('');
  }

  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.count) {
      append(frame.type === 'array' ? ']' : '}');
      active.delete(frame.value);
      stack.pop();
      continue;
    }

    if (frame.index > 0) append(',');

    let key;
    let child;
    let childPath;
    if (frame.type === 'array') {
      key = String(frame.index);
      childPath = frame.path + '/' + frame.index;
      child = readEnumerableDataValue(frame.value, key, childPath);
    } else {
      key = frame.keys[frame.index];
      if (key.length > options.maxKeyLength) {
        throw new JsonCageError(ERROR.MAX_KEY_LENGTH, 'maximum object key length exceeded', {
          limit: options.maxKeyLength,
          actual: key.length,
          key,
          path: frame.path
        });
      }
      childPath = frame.path + '/' + key.replace(/~/g, '~0').replace(/\//g, '~1');
      append(escapeJsonString(key, childPath) + ':');
      child = readEnumerableDataValue(frame.value, key, childPath);
    }
    frame.index += 1;

    if (child !== null && typeof child === 'object') {
      stack.push(pushContainer(child, frame.depth + 1, childPath));
    } else {
      context.countNode(frame.depth, childPath, false);
      append(serializePrimitive(child, options, childPath));
    }
  }

  return parts.join('');
}

export function canonicalizeJson(value, options) {
  const normalized = normalizeOptions(options);
  return serializeJson(value, normalized, true);
}

export function stringifySafeJson(value, options) {
  const normalized = normalizeOptions(options);
  return serializeJson(value, normalized, false);
}

export function createJsonCage(defaultOptions) {
  const base = normalizeOptions(defaultOptions);
  return Object.freeze({
    options: Object.freeze({ ...base }),
    parse(input, overrides) {
      return parseStringWithOptions(input, mergeOptions(base, overrides));
    },
    parseBytes(input, overrides) {
      return parseBytesWithOptions(input, mergeOptions(base, overrides));
    },
    inspect(input, overrides) {
      return inspectJsonPayload(input, mergeOptions(base, overrides));
    },
    resolvePointer(document, pointer, overrides) {
      return resolveJsonPointer(document, pointer, mergeOptions(base, overrides));
    },
    applyMergePatch(target, patch, overrides) {
      return applySafeMergePatch(target, patch, mergeOptions(base, overrides));
    },
    canonicalize(value, overrides) {
      return canonicalizeJson(value, mergeOptions(base, overrides));
    },
    stringify(value, overrides) {
      return stringifySafeJson(value, mergeOptions(base, overrides));
    }
  });
}

const jsoncage = Object.freeze({
  JSONCAGE_ERROR_CODES,
  CODE,
  JsonCageError,
  parseSafeJson,
  parseSafeJsonBytes,
  createJsonCage,
  resolveJsonPointer,
  applySafeMergePatch,
  canonicalizeJson,
  stringifySafeJson,
  inspectJsonPayload
});

export default jsoncage;
