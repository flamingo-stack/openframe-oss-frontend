/**
 * Every compiled Relay artifact, by its operation or fragment name, for tests that render real readers without the
 * Relay Babel transform (Vitest runs none): `vi.mock('react-relay', ...)` hands back {@link withArtifacts}, whose
 * `graphql` tag resolves to the artifact the transform would have put there.
 *
 * Loaded whole, so a test does not have to list every fragment the tree it renders spreads. This module imports nothing
 * from `react-relay`: the mock's factory loads it, and a cycle back into the mocked module would never resolve.
 */

const modules = import.meta.glob<{ default: unknown }>('/src/__generated__/*.graphql.ts');

/** The artifacts by name, once {@link loadArtifacts} has run. */
export const artifactsByName = new Map<string, unknown>();

export async function loadArtifacts(): Promise<Map<string, unknown>> {
  if (artifactsByName.size === 0) {
    const loaded = await Promise.all(
      Object.entries(modules).map(async ([path, load]) => {
        const name = /([^/]+)\.graphql\.ts$/.exec(path)?.[1] ?? path;
        return [name, (await load()).default] as const;
      }),
    );
    for (const [name, artifact] of loaded) artifactsByName.set(name, artifact);
  }
  return artifactsByName;
}

/** The mocked `react-relay`: the real module, with a `graphql` tag that resolves to the compiled artifact. */
export async function withArtifacts<TModule extends object>(actual: TModule & { default?: object }) {
  const artifacts = await loadArtifacts();
  return {
    // CommonJS: some exports (the provider) are only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation|subscription)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts.get(name) ?? {};
    },
  };
}
