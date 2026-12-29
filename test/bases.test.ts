import { describe, expect, it } from 'vitest';
import { alignProperties, deriveAlignment } from '../tools/generator/alignment';
import { withBaseResources } from '../tools/generator/bases';
import { emitDefinition } from '../tools/generator/emit';
import { buildDefinitionModel, Definitions } from '../tools/generator/model';
import { SpecDefinition } from '../tools/generator/spec-index';

const ref = (name: string) => ({ $ref: `#/definitions/${name}` });
const common = {
  id: { description: 'The logical id.', ...ref('id') },
  meta: { description: 'The metadata.', ...ref('Meta') },
  implicitRules: { description: 'The rules.', ...ref('uri') },
  _implicitRules: {
    description: 'Extensions for implicitRules',
    ...ref('Element'),
  },
};
const domain = {
  text: { description: 'The narrative.', ...ref('Narrative') },
  contained: {
    description: 'Contained resources.',
    type: 'array',
    items: ref('ResourceList'),
  },
};
const definitions: Definitions = {
  id: { type: 'string' },
  uri: { type: 'string' },
  Element: { properties: { id: ref('id') } },
  Meta: { properties: { versionId: ref('id') } },
  Narrative: { properties: { div: { type: 'string' } } },
  // Derives directly from Resource: no narrative, no contained resources.
  Binary: {
    properties: {
      resourceType: { const: 'Binary' },
      ...common,
      data: { type: 'string' },
    },
    required: ['resourceType'],
  },
  Patient: {
    description: 'A patient.',
    properties: {
      resourceType: { const: 'Patient' },
      ...common,
      ...domain,
      active: { type: 'boolean' },
    },
    required: ['resourceType'],
  },
  Bundle_Entry: { properties: { resource: ref('ResourceList') } },
  ResourceList: { oneOf: [ref('Binary'), ref('Patient')] },
};
const abstract = (
  name: string,
  description: string,
  elements: string[],
): SpecDefinition => ({
  name,
  description,
  kind: 'resource',
  abstract: true,
  elements: [
    name,
    ...elements.map((element: string) => `${name}.${element}`),
  ].map((path: string) => ({ path, min: 0, max: '1', types: [] })),
});
const spec: SpecDefinition[] = [
  abstract('Resource', 'Base Resource', ['id', 'meta', 'implicitRules']),
  abstract('DomainResource', 'A resource with narrative', [
    'id',
    'meta',
    'implicitRules',
    'text',
    'contained',
  ]),
];

describe('withBaseResources', () => {
  const withBases = withBaseResources(definitions, spec);

  it('adds Resource with the elements the specification lists for it', () => {
    expect(Object.keys(withBases.Resource.properties ?? {})).toEqual([
      'resourceType',
      'id',
      'meta',
      'implicitRules',
      '_implicitRules',
    ]);
    expect(withBases.Resource.description).toBe('Base Resource');
  });

  it('adds DomainResource with the narrative and the contained resources', () => {
    expect(Object.keys(withBases.DomainResource.properties ?? {})).toEqual([
      'resourceType',
      'id',
      'meta',
      'implicitRules',
      '_implicitRules',
      'text',
      'contained',
    ]);
  });

  it('takes each property from a resource, so every resource fits its base', () => {
    expect(withBases.Resource.properties?.meta).toBe(
      definitions.Binary.properties?.meta,
    );
    expect(withBases.DomainResource.properties?.contained).toBe(
      definitions.Patient.properties?.contained,
    );
  });

  it('requires a resourceType that is any string', () => {
    expect(withBases.Resource.required).toEqual(['resourceType']);
    expect(withBases.Resource.properties?.resourceType.type).toBe('string');
    expect(
      emitDefinition(buildDefinitionModel('Resource', withBases)),
    ).toContain('  resourceType: string;');
  });

  it('keeps the bases out of the resource union and leaves the input alone', () => {
    expect(buildDefinitionModel('ResourceList', withBases).unionOf).toEqual([
      'Binary',
      'Patient',
    ]);
    expect(definitions.Resource).toBeUndefined();
  });

  it('keeps a definition the schema already has (STU3)', () => {
    const own = { properties: { id: ref('id') } };
    const result = withBaseResources({ ...definitions, Resource: own }, spec);

    expect(result.Resource).toBe(own);
    expect(result.DomainResource).toBeDefined();
  });

  it('adds nothing without a resource union or without the structure definition', () => {
    const noUnion = Object.fromEntries(
      Object.entries(definitions).filter(([name]) => name !== 'ResourceList'),
    );

    expect(withBaseResources(noUnion, spec)).toBe(noUnion);
    expect(withBaseResources(definitions, [])).toBe(definitions);
  });

  it('adds only abstract resources, never a logical model of the same kind', () => {
    const logical = { ...spec[0], kind: 'logical', abstract: false };

    expect(withBaseResources(definitions, [logical]).Resource).toBeUndefined();
  });

  it('fails when no resource has an element the base lists', () => {
    expect(() =>
      withBaseResources(definitions, [
        abstract('Resource', 'Base Resource', ['id', 'nowhere']),
      ]),
    ).toThrow('Resource: no resource has the elements nowhere');
  });

  it('survives the alignment with the specification: resourceType stays', () => {
    const models = (name: string) =>
      buildDefinitionModel(name, withBases).properties;
    const alignment = deriveAlignment(
      spec,
      models,
      (name) => name in withBases,
    );
    const aligned = alignProperties('Resource', models('Resource'), alignment);

    expect(aligned.dropped).toEqual([]);
    expect(aligned.properties[0].name).toBe('resourceType');
  });
});
