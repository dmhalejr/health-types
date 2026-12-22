import type { SpecDefinition, SpecElement } from '../generator/spec-index';

/**
 * Ways of making a valid resource invalid. Each one breaks a rule of the FHIR
 * specification that a type can express, so a package that still accepts the
 * result is looser than the specification there.
 */
export const MUTATIONS = {
  'unknown-property':
    'A property the resource does not have is added at the top level.',
  'wrong-primitive-type': 'The resource id is given as a number.',
  'missing-required':
    'A top-level element the specification requires (minimum cardinality 1) is removed.',
  'invalid-code':
    'A top-level element of type code with a required binding is set to a value that is not a code.',
  'array-as-object':
    'A repeating top-level element is given as a single object instead of an array.',
  'two-choice-values':
    'A second variant of a top-level choice element (value[x]) is added beside the one present; the specification allows one.',
  'missing-required-choice':
    'The only variant present of a required top-level choice element is removed.',
  'unknown-contained-resource':
    'A contained resource is added whose resourceType is not a FHIR resource.',
  'unknown-property-in-contained':
    'A contained Patient is added that has a property Patient does not have.',
} as const;

export type Mutation = keyof typeof MUTATIONS;

export const MUTATION_NAMES = Object.keys(MUTATIONS) as Mutation[];

/** What the specification says about one top-level element of a resource. */
export interface ElementRule {
  name: string;
  required: boolean;
  repeats: boolean;
  /** Type `code` with a binding of strength `required`. */
  requiredCode: boolean;
}

/** The direct children of a resource; choice elements (`value[x]`) and slices are left out. */
export const rulesOf = (definition: SpecDefinition): ElementRule[] =>
  definition.elements
    .filter(
      (element: SpecElement) =>
        !element.sliceName &&
        element.path.split('.').length === 2 &&
        !element.path.endsWith('[x]'),
    )
    .map((element: SpecElement) => ({
      name: element.path.split('.')[1],
      required: element.min >= 1,
      repeats: element.max === '*',
      requiredCode:
        element.types.length === 1 &&
        element.types[0] === 'code' &&
        element.binding?.strength === 'required',
    }));

/** A top-level choice element: `value[x]` with the type codes it can take. */
export interface ChoiceRule {
  /** `value` for `value[x]`. */
  base: string;
  required: boolean;
  types: string[];
}

export const choicesOf = (definition: SpecDefinition): ChoiceRule[] =>
  definition.elements
    .filter(
      (element: SpecElement) =>
        !element.sliceName &&
        element.path.split('.').length === 2 &&
        element.path.endsWith('[x]'),
    )
    .map((element: SpecElement) => ({
      base: element.path.split('.')[1].slice(0, -3),
      required: element.min >= 1,
      types: element.types,
    }));

/** Values for the variant that `two-choice-values` adds; other types are not added. */
const PRIMITIVE_VALUES: Record<string, unknown> = {
  boolean: true,
  string: 'text',
  integer: 1,
  decimal: 1.5,
  dateTime: '2020-01-01',
  date: '2020-01-01',
  uri: 'urn:example',
};

const variant = (base: string, type: string): string =>
  `${base}${type[0].toUpperCase()}${type.slice(1)}`;

type Json = Record<string, unknown>;

export interface Mutant {
  mutation: Mutation;
  resource: Json;
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Every mutation that applies to `resource`, each on its own copy. A mutation
 * that needs an element the resource does not have is skipped.
 */
export const mutate = (
  resource: Json,
  rules: ElementRule[],
  choices: ChoiceRule[] = [],
): Mutant[] => {
  const mutants: Mutant[] = [
    {
      mutation: 'unknown-property',
      resource: { ...resource, notAFhirProperty: 1 },
    },
    { mutation: 'wrong-primitive-type', resource: { ...resource, id: 123 } },
  ];
  const present = (rule: ElementRule): boolean => rule.name in resource;
  const required = rules.find(
    (rule: ElementRule) => rule.required && present(rule),
  );
  const code = rules.find(
    (rule: ElementRule) =>
      rule.requiredCode &&
      (typeof resource[rule.name] === 'string' ||
        (Array.isArray(resource[rule.name]) &&
          typeof (resource[rule.name] as unknown[])[0] === 'string')),
  );
  const repeating = rules.find(
    (rule: ElementRule) =>
      rule.repeats &&
      rule.name !== 'contained' &&
      Array.isArray(resource[rule.name]) &&
      isObject((resource[rule.name] as unknown[])[0]),
  );

  if (required) {
    const rest = { ...resource };

    delete rest[required.name];
    mutants.push({ mutation: 'missing-required', resource: rest });
  }

  if (code) {
    mutants.push({
      mutation: 'invalid-code',
      resource: {
        ...resource,
        [code.name]: Array.isArray(resource[code.name])
          ? ['not-a-valid-code']
          : 'not-a-valid-code',
      },
    });
  }

  if (repeating) {
    mutants.push({
      mutation: 'array-as-object',
      resource: {
        ...resource,
        [repeating.name]: (resource[repeating.name] as unknown[])[0],
      },
    });
  }

  const single = choices
    .map((choice: ChoiceRule) => ({
      choice,
      present: choice.types.filter(
        (type: string) => variant(choice.base, type) in resource,
      ),
    }))
    .filter(({ present }) => present.length === 1);
  const second = single
    .map(({ choice, present }) => ({
      choice,
      type: choice.types.find(
        (type: string) => type !== present[0] && type in PRIMITIVE_VALUES,
      ),
    }))
    .find(({ type }) => type !== undefined);
  const requiredChoice = single.find(({ choice }) => choice.required);

  if (second && second.type) {
    mutants.push({
      mutation: 'two-choice-values',
      resource: {
        ...resource,
        [variant(second.choice.base, second.type)]:
          PRIMITIVE_VALUES[second.type],
      },
    });
  }

  if (requiredChoice) {
    const rest = { ...resource };

    delete rest[variant(requiredChoice.choice.base, requiredChoice.present[0])];
    mutants.push({ mutation: 'missing-required-choice', resource: rest });
  }

  if (rules.some((rule: ElementRule) => rule.name === 'contained')) {
    const contained = Array.isArray(resource.contained)
      ? resource.contained
      : [];

    mutants.push(
      {
        mutation: 'unknown-contained-resource',
        resource: {
          ...resource,
          contained: [...contained, { resourceType: 'NotAResource' }],
        },
      },
      {
        mutation: 'unknown-property-in-contained',
        resource: {
          ...resource,
          contained: [
            ...contained,
            { resourceType: 'Patient', notAFhirProperty: 1 },
          ],
        },
      },
    );
  }

  return mutants;
};

/** The first `perType` items of each resource type, in the order given. */
export const sampleByType = <T extends { resourceType: string }>(
  items: T[],
  perType: number,
): T[] => {
  const seen = new Map<string, number>();

  return items.filter(({ resourceType }: T) => {
    const count = seen.get(resourceType) ?? 0;

    seen.set(resourceType, count + 1);

    return count < perType;
  });
};
