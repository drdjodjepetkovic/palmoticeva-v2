import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCanonicalPhone,
  parseClinicPhoneField,
} from '../src/lib/results/phone-normalize.ts';

describe('normalizeCanonicalPhone', () => {
  it('normalizes all Serbian mobile Pult V2 variants to identical canonical digits', () => {
    const expected = '381641234567';
    assert.equal(normalizeCanonicalPhone('+381641234567'), expected);
    assert.equal(normalizeCanonicalPhone('064/123-4567'), expected);
    assert.equal(normalizeCanonicalPhone('641234567'), expected);
    assert.equal(normalizeCanonicalPhone('00381 064 123-4567'), expected);
    assert.equal(normalizeCanonicalPhone('381641234567'), expected);
    assert.equal(normalizeCanonicalPhone('+381 064 123 4567'), expected);
    assert.equal(normalizeCanonicalPhone('3810641234567'), expected);
  });

  it('normalizes 8-digit missing-zero Serbian mobile numbers (e.g. 64123456)', () => {
    assert.equal(normalizeCanonicalPhone('64123456'), '38164123456');
    assert.equal(normalizeCanonicalPhone('064/123-456'), '38164123456');
  });

  it('normalizes Belgrade and domestic Serbian landlines without splitting on area-code slash', () => {
    assert.equal(normalizeCanonicalPhone('011/322-60-40'), '381113226040');
    assert.equal(normalizeCanonicalPhone('021/456-789'), '38121456789');
  });

  it('preserves international E.164 phone numbers cleanly', () => {
    assert.equal(normalizeCanonicalPhone('+79681234567'), '79681234567');
    assert.equal(normalizeCanonicalPhone('+380631234567'), '380631234567');
    assert.equal(normalizeCanonicalPhone('+5511912345678'), '5511912345678');
    assert.equal(normalizeCanonicalPhone('0049 151 12345678'), '4915112345678');
  });

  it('rejects emails and invalid/short numbers', () => {
    assert.equal(normalizeCanonicalPhone('test@gmail.com'), '');
    assert.equal(normalizeCanonicalPhone('marija19880512@gmail.com'), '');
    assert.equal(normalizeCanonicalPhone('123-45'), '');
    assert.equal(normalizeCanonicalPhone('   '), '');
  });
});

describe('parseClinicPhoneField', () => {
  it('parses semicolon-separated multi-number with relative annotation (majka)', () => {
    const parsed = parseClinicPhoneField('0605123456; 0637654321(majka)');
    assert.equal(parsed.length, 2);

    assert.equal(parsed[0].canonical, '381605123456');
    assert.equal(parsed[0].hasRelativeNote, false);
    assert.equal(parsed[0].annotation, null);

    assert.equal(parsed[1].canonical, '381637654321');
    assert.equal(parsed[1].hasRelativeNote, true);
    assert.equal(parsed[1].annotation, 'majka');
  });

  it('detects diacritic and non-diacritic Serbian relative annotations', () => {
    const husband = parseClinicPhoneField('064/111-2222 (muž)');
    assert.equal(husband.length, 1);
    assert.equal(husband[0].hasRelativeNote, true);

    const daughter = parseClinicPhoneField('064/111-2222 ćerka');
    assert.equal(daughter.length, 1);
    assert.equal(daughter[0].hasRelativeNote, true);
  });

  it('splits slash-separated dual numbers while preserving slashes inside each number', () => {
    const parsed = parseClinicPhoneField('064/111-2222 / 063/333-4444');
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].canonical, '381641112222');
    assert.equal(parsed[1].canonical, '381633334444');

    const singleWithSlash = parseClinicPhoneField('011/322-60-40');
    assert.equal(singleWithSlash.length, 1);
    assert.equal(singleWithSlash[0].canonical, '381113226040');
  });

  it('splits space-separated dual numbers when segment has >= 17 digits', () => {
    const parsed = parseClinicPhoneField('0641234567 0637654321');
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].canonical, '381641234567');
    assert.equal(parsed[1].canonical, '381637654321');

    const spacedInternal = parseClinicPhoneField('064 123 4567 063 765 4321');
    assert.equal(spacedInternal.length, 2);
    assert.equal(spacedInternal[0].canonical, '381641234567');
    assert.equal(spacedInternal[1].canonical, '381637654321');
  });

  it('parses channel notes like viber with hasRelativeNote: false', () => {
    const parsed = parseClinicPhoneField('064 123 4567 viber');
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].canonical, '381641234567');
    assert.equal(parsed[0].hasRelativeNote, false);
    assert.equal(parsed[0].annotation, 'viber');
  });

  it('parses international phone numbers and returns [] for email in phone field', () => {
    const intl = parseClinicPhoneField('+79681234567, +380631234567; +5511912345678');
    assert.deepEqual(
      intl.map((p) => p.canonical),
      ['79681234567', '380631234567', '5511912345678']
    );

    assert.deepEqual(parseClinicPhoneField('test@gmail.com'), []);
  });

  it('deduplicates identical canonical numbers within a field and preserves relative flag', () => {
    const parsed = parseClinicPhoneField('064/123-4567; +381641234567 (suprug)');
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].canonical, '381641234567');
    assert.equal(parsed[0].hasRelativeNote, true);
  });
});
