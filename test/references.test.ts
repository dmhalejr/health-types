import { existsSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { emitDefinition } from '../tools/generator/emit';
import { prepare } from '../tools/generator';
import { schemaPath } from '../tools/generator/load';
import { buildDefinitionModel, Definitions } from '../tools/generator/model';
import { deriveReferenceTargets } from '../tools/generator/references';
import { readStructureDefinitions } from '../tools/generator/spec-index';
import { PropertyModel } from '../tools/generator/types';
import { FHIR_VERSIONS, FhirVersion } from '../tools/retriever/constants';

const dataDir = join(__dirname, '..', 'data');
const reference: PropertyModel['type'] = { kind: 'ref', name: 'Reference' };
const prop = (name: string, type: PropertyModel['type']): PropertyModel => ({
  name,
  required: false,
  type,
});

const models: Record<string, PropertyModel[]> = {
  Thing: [
    prop('subject', reference),
    prop('performer', { kind: 'array', item: reference }),
    prop('anything', reference),
    prop('profiled', reference),
    prop('valueReference', reference),
    prop('valueString', { kind: 'primitive', name: 'string' }),
    prop('part', { kind: 'ref', name: 'Thing_Part' }),
  ],
  Thing_Part: [prop('owner', reference)],
};
const propertiesOf = (name: string): PropertyModel[] => models[name] ?? [];
const resources = new Set(['Patient', 'Group', 'Device']);
const profile = (name: string): string =>
  `http://hl7.org/fhir/StructureDefinition/${name}`;

const derive = (elements: unknown[]) =>
  deriveReferenceTargets(
    readStructureDefinitions({
      entry: [
        {
          resource: {
            resourceType: 'StructureDefinition',
            name: 'Thing',
            kind: 'resource',
            snapshot: { element: elements },
          },
        },
      ],
    } as never),
    propertiesOf,
    (name: string) => name in models,
    resources,
  );

const to = (...names: string[]) => [
  { code: 'Reference', targetProfile: names.map(profile) },
];

describe('deriveReferenceTargets', () => {
  it('names the targets in the order the specification gives them', () => {
    expect([
      ...derive([
        { path: 'Thing.subject', type: to('Patient', 'Group') },
        { path: 'Thing.performer', type: to('Device') },
        { path: 'Thing.part.owner', type: to('Patient') },
      ]).targets,
    ]).toEqual([
      ['Thing.subject', ['Patient', 'Group']],
      ['Thing.performer', ['Device']],
      ['Thing_Part.owner', ['Patient']],
    ]);
  });

  it('reads STU3, which has one type entry per target', () => {
    expect(
      derive([
        {
          path: 'Thing.subject',
          type: [
            { code: 'Reference', targetProfile: profile('Patient') },
            { code: 'Reference', targetProfile: profile('Group') },
          ],
        },
      ]).targets.get('Thing.subject'),
    ).toEqual(['Patient', 'Group']);
  });

  it('finds the reference of a choice element under its own property', () => {
    expect(
      derive([
        {
          path: 'Thing.value[x]',
          type: [{ code: 'string' }, ...to('Device')],
        },
      ]).targets.get('Thing.valueReference'),
    ).toEqual(['Device']);
  });

  it('leaves a reference to any resource, to no target or to a profile untyped', () => {
    const result = derive([
      { path: 'Thing.anything', type: to('Resource') },
      { path: 'Thing.subject', type: [{ code: 'Reference' }] },
      { path: 'Thing.profiled', type: to('Patient', 'vitalsigns') },
    ]);

    expect(result.targets.size).toBe(0);
    expect(result.open).toBe(3);
  });

  it('ignores slices and elements that are not references', () => {
    expect(
      derive([
        { path: 'Thing.subject', sliceName: 's', type: to('Patient') },
        { path: 'Thing.valueString', type: [{ code: 'string' }] },
      ]),
    ).toMatchObject({ open: 0, unresolved: [] });
  });

  it('reports a reference with no generated property', () => {
    expect(
      derive([{ path: 'Thing.missing', type: to('Patient') }]).unresolved,
    ).toEqual(['Thing.missing']);
  });
});

describe('typed references in the output', () => {
  const definitions: Definitions = {
    string: { type: 'string' },
    Reference: { properties: { reference: { $ref: '#/definitions/string' } } },
    Thing: {
      properties: {
        subject: { $ref: '#/definitions/Reference' },
        performer: {
          type: 'array',
          items: { $ref: '#/definitions/Reference' },
        },
        other: { $ref: '#/definitions/Reference' },
        note: { $ref: '#/definitions/string' },
      },
    },
  };
  const references = new Map([
    ['Thing.subject', ['Patient', 'Group']],
    ['Thing.performer', ['Practitioner', 'PractitionerRole', 'Organization']],
    ['Thing.note', ['Patient']],
  ]);
  const emit = (name: string, lineWidth?: number): string =>
    emitDefinition(buildDefinitionModel(name, definitions, { references }), {
      lineWidth,
    });

  it('makes Reference generic over resource names, with a symbol that carries them', () => {
    expect(emit('Reference')).toBe(
      [
        'declare const target: unique symbol;',
        '',
        'export interface Reference<T extends string = any> {',
        '  /** Not in the JSON and never set: it only carries the allowed targets in the type. */',
        '  [target]?: T;',
        '',
        '  reference?: string;',
        '}',
        '',
      ].join('\n'),
    );
  });

  it('imports nothing for the parameter', () => {
    expect(emit('Reference')).not.toContain('import');
  });

  it('names the targets on a reference and on an array of them, and nowhere else', () => {
    const text = emit('Thing', Infinity);

    expect(text).toContain("subject?: Reference<'Patient' | 'Group'>;");
    expect(text).toContain(
      "performer?: Reference<'Practitioner' | 'PractitionerRole' | 'Organization'>[];",
    );
    expect(text).toContain('other?: Reference;');
    expect(text).toContain('note?: string;');
    expect(text.match(/^import /gm)).toHaveLength(1);
  });

  it('wraps a long list one target per line', () => {
    expect(emit('Thing', 60)).toContain(
      [
        '  performer?: Reference<',
        "    | 'Practitioner'",
        "    | 'PractitionerRole'",
        "    | 'Organization'",
        '  >[];',
      ].join('\n'),
    );
  });

  it('leaves Reference as it was without targets', () => {
    expect(emitDefinition(buildDefinitionModel('Reference', definitions))).toBe(
      'export interface Reference {\n  reference?: string;\n}\n',
    );
  });
});

/** References with named targets, per release (measured 2026-12-23). */
const EXPECTED: Record<FhirVersion, number> = {
  STU3: 546,
  R4: 650,
  R4B: 638,
  R5: 728,
};

FHIR_VERSIONS.forEach((version: FhirVersion) =>
  describe.skipIf(!existsSync(schemaPath(dataDir, version)))(
    `${version}: reference targets from the specification`,
    () => {
      it('types the measured number of references', () => {
        const { definitions, options } = prepare({ version, dataDir });
        const typed = [...(options.references ?? new Map())];
        const names = new Set(
          buildDefinitionModel('ResourceList', definitions).unionOf,
        );

        expect(typed.length).toBe(EXPECTED[version]);
        typed.forEach(([key, targets]: [string, string[]]) => {
          expect(targets.length, key).toBeGreaterThan(0);
          targets.forEach((target: string) =>
            expect(names.has(target), `${key}: ${target}`).toBe(true),
          );
        });
        expect(
          typed.find(([key]) => key === 'Observation.subject')?.[1],
        ).toEqual(expect.arrayContaining(['Patient', 'Group']));
      });
    },
  ),
);
