let profileFileReader: (() => string) | undefined;

export function registerProfileFileReader(reader: () => string): () => void {
  profileFileReader = reader;
  return () => {
    if (profileFileReader === reader) profileFileReader = undefined;
  };
}

export function readUnsavedProfileXml(): string | undefined {
  return profileFileReader?.();
}
