import { existsSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  ALIAS_FILE,
  loadAliases,
  usableAliases,
} from '../tools/generator/aliases';
import { emitCompat, emitIndex } from '../tools/generator/emit';
import { loadDefinitions, schemaPath } from '../tools/generator/load';
import { objectDefinitionNames } from '../tools/generator/model';
import { FHIR_VERSIONS, FhirVersion } from '../tools/retriever/constants';

const dataDir = join(__dirname, '..', 'data');

describe('loadAliases', () => {
  it('reads the names of one release from the committed file', () => {
    expect(loadAliases('R4')?.ClaimItemDetailSubDetail).toBe('Claim_SubDetail');
  });

  it('has none for a release the file does not list, or without the file', () => {
    expect(loadAliases('R9')).toBeUndefined();
    expect(loadAliases('R4', join(__dirname, 'no-such.json'))).toBeUndefined();
  });
});

describe('usableAliases', () => {
  const names = ['Claim_SubDetail', 'Patient', 'Quantity'];

  it('keeps an alias of a generated type, sorted, and adds the Quantity profiles', () => {
    expect(
      usableAliases({ Zed: 'Patient', ClaimSub: 'Claim_SubDetail' }, names),
    ).toEqual({
      aliases: {
        ClaimSub: 'Claim_SubDetail',
        MoneyQuantity: 'Quantity',
        SimpleQuantity: 'Quantity',
        Zed: 'Patient',
      },
      dropped: [],
    });
  });

  it('drops an alias whose type is not generated or whose name is taken', () => {
    expect(
      usableAliases({ Gone: 'Removed_Type', Patient: 'Quantity' }, names),
    ).toMatchObject({ dropped: ['Gone', 'Patient'] });
  });

  it('adds no Quantity profile without Quantity', () => {
    expect(usableAliases({}, ['Patient']).aliases).toEqual({});
  });
});

describe('emitCompat', () => {
  it('is the entry point followed by each alias as a type-only re-export', () => {
    expect(emitCompat(['A_B'], { AB: 'A_B' })).toBe(
      `${emitIndex(['A_B'])}\nexport type { A_B as AB } from './A_B';\n`,
    );
  });
});

FHIR_VERSIONS.forEach((version: FhirVersion) =>
  describe.skipIf(!existsSync(schemaPath(dataDir, version)))(
    `${version}: names of @types/fhir`,
    () => {
      it('all point at a generated type and take no generated name', () => {
        const names = objectDefinitionNames(loadDefinitions(dataDir, version));
        const known = loadAliases(version, ALIAS_FILE);

        expect(known).toBeDefined();
        // A failure here means types were renamed: run `npm run compare:names`.
        expect(usableAliases(known ?? {}, names).dropped).toEqual([]);
      });
    },
  ),
);
