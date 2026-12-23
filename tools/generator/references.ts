import { PropertyLookup, resolveElement, SpecDefinition } from './spec-index';

export interface ReferenceTargets {
  /** Resource names a reference may point at, per `Definition.property`, as the specification orders them. */
  targets: ReadonlyMap<string, string[]>;
  /** Element paths that did not resolve to a generated property; should be empty. */
  unresolved: string[];
  /** References left untyped: to any resource, or to something that is not a resource of the release. */
  open: number;
}

/** `Observation.value[x]` holds its reference in `valueReference`. */
const propertyPath = (path: string): string =>
  path.endsWith('[x]') ? `${path.slice(0, -'[x]'.length)}Reference` : path;

/**
 * The resources each reference may point at, from the target profiles of the
 * specification's elements. A reference to any resource (`Resource`), to no
 * named target or to a profile that is not a resource of the release has no
 * entry and stays a plain `Reference`. Slices are left out.
 */
export const deriveReferenceTargets = (
  structureDefinitions: SpecDefinition[],
  propertiesOf: PropertyLookup,
  hasDefinition: (name: string) => boolean,
  resources: ReadonlySet<string>,
): ReferenceTargets => {
  const targets = new Map<string, string[]>();
  const result = { unresolved: [] as string[], open: 0 };

  structureDefinitions
    .filter(
      (sd: SpecDefinition) =>
        sd.kind !== 'primitive-type' && hasDefinition(sd.name),
    )
    .forEach((sd: SpecDefinition) =>
      sd.elements
        .filter(
          (element) =>
            element.referenceTargets !== undefined &&
            !element.sliceName &&
            element.path.includes('.'),
        )
        .forEach((element) => {
          const names = element.referenceTargets as string[];
          const resolved = resolveElement(
            propertyPath(element.path),
            propertiesOf,
          );

          if (!resolved) {
            result.unresolved.push(element.path);
          } else if (
            names.length === 0 ||
            names.some((name: string) => !resources.has(name))
          ) {
            result.open++;
          } else {
            targets.set(
              `${resolved.definition}.${resolved.property.name}`,
              names,
            );
          }
        }),
    );

  return { targets, ...result };
};
