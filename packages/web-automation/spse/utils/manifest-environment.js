/** Refuse to resume a package URL from another deployment. */
export function assertManifestEnvironment(manifest, baseUrl) {
  const expected = new URL(baseUrl).origin;
  for (const field of ['baseUrl', 'packageUrl', 'procurementPackageUrl']) {
    if (!manifest[field]) continue;
    const actual = new URL(manifest[field]).origin;
    if (actual !== expected) {
      throw new Error(`Manifest ${field} berasal dari ${actual}, target ${expected}. Gunakan manifest environment yang sesuai.`);
    }
  }
}
