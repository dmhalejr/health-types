import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

/**
 * Names another package gives to types of this one, keyed by their name.
 * `npm run compare:names` finds them by following the same element path in
 * both packages with the compiler and writes them to this file.
 */
export const ALIAS_FILE = join(
  __dirname,
  '..',
  '..',
  'docs',
  'migrating-from-types-fhir.json',
);

export type Aliases = Record<string, string>;

/** Profiles of `Quantity` that `@types/fhir` exports as types of their own. */
const QUANTITY_PROFILES = ['SimpleQuantity', 'MoneyQuantity'];

/** The aliases of one release, or none when the file or the release is not there. */
export const loadAliases = (
  version: string,
  file: string = ALIAS_FILE,
): Aliases | undefined =>
  existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf-8')).releases?.[version]?.renamed
    : undefined;

export interface UsableAliases {
  aliases: Aliases;
  /** Aliases left out: the type they point at is not generated, or the name is taken. */
  dropped: string[];
}

/**
 * The aliases that can be written for the generated `names`: each points at
 * a generated type and takes no generated type's name. The profiles of
 * `Quantity` are added, since their JSON is a `Quantity`.
 */
export const usableAliases = (
  aliases: Aliases,
  names: string[],
): UsableAliases => {
  const generated = new Set(names);
  const all: Aliases = {
    ...Object.fromEntries(
      QUANTITY_PROFILES.map((name: string) => [name, 'Quantity']),
    ),
    ...aliases,
  };
  const usable = Object.entries(all).filter(
    ([alias, target]: [string, string]) =>
      generated.has(target) && !generated.has(alias),
  );

  return {
    aliases: Object.fromEntries(
      usable.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ),
    dropped: Object.keys(aliases)
      .filter(
        (alias: string) =>
          !usable.some(([name]: [string, string]) => name === alias),
      )
      .sort(),
  };
};
