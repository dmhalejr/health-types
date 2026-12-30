import { Definitions, entryResourceUnion, SchemaNode } from './model';
import { SpecDefinition, SpecElement } from './spec-index';

/** The abstract resources every release defines, most general first. */
export const BASE_RESOURCES = ['Resource', 'DomainResource'];

const refName = (ref: string): string => ref.split('/').pop() as string;

/** The element names directly under a definition: `id` for `Resource.id`. */
const childNames = (definition: SpecDefinition): string[] =>
  definition.elements
    .map((element: SpecElement) => element.path.split('.'))
    .filter((path: string[]) => path.length === 2)
    .map((path: string[]) => path[1]);

/**
 * From R4 on HL7's schema has no `Resource` or `DomainResource`: each
 * resource repeats `id`, `meta` and the rest as its own properties. The
 * structure definitions still describe the two abstract types, so they are
 * added here as definitions like any other: the elements the specification
 * lists for the base, each taken from a resource that has them, which is what
 * makes every resource fit its base. `resourceType` is any string: a base
 * names no resource. Nothing is added to a release without a resource union,
 * and a definition the schema has (STU3) is kept. The input is not changed.
 */
export const withBaseResources = (
  definitions: Definitions,
  structureDefinitions: SpecDefinition[],
): Definitions => {
  const union = entryResourceUnion(definitions);
  const resources = union
    ? (definitions[union].oneOf ?? [])
        .filter((member: SchemaNode) => member.$ref)
        .map((member: SchemaNode) => refName(member.$ref as string))
        .sort()
    : [];
  const added = BASE_RESOURCES.flatMap(
    (name: string): [string, SchemaNode][] => {
      const base = structureDefinitions.find(
        (definition: SpecDefinition) =>
          definition.name === name &&
          definition.kind === 'resource' &&
          definition.abstract,
      );

      if (!base || name in definitions || resources.length === 0) return [];

      const elements = childNames(base);
      const propertiesOf = (resource: string): Record<string, SchemaNode> =>
        definitions[resource]?.properties ?? {};
      const donor = resources.find((resource: string) =>
        elements.every((element: string) => element in propertiesOf(resource)),
      );

      if (!donor) {
        const known = new Set(
          resources.flatMap((r) => Object.keys(propertiesOf(r))),
        );

        throw new Error(
          `${name}: no resource has the elements ${elements
            .filter((element: string) => !known.has(element))
            .join(', ')}`,
        );
      }

      const listed = new Set(
        elements.flatMap((element: string) => [element, `_${element}`]),
      );

      return [
        [
          name,
          {
            description: base.description,
            properties: {
              resourceType: {
                description:
                  'The type of the resource: the name of a resource, such as `Patient`.',
                type: 'string',
              },
              ...Object.fromEntries(
                Object.entries(propertiesOf(donor)).filter(([property]) =>
                  listed.has(property),
                ),
              ),
            },
            required: ['resourceType'],
          },
        ],
      ];
    },
  );

  return added.length === 0
    ? definitions
    : { ...definitions, ...Object.fromEntries(added) };
};
