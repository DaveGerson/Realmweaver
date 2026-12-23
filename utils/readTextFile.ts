/** Whether a file's bytes are UTF-8. Older Windows text files are not, and their quotes and accents would be lost. */
function isUtf8(bytes: ArrayBuffer): boolean {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/** The words in a GM's text file: UTF-8, or Windows-1252 when its bytes are not UTF-8. A byte order mark overrules both. */
export async function readTextFile(file: File): Promise<string> {
  const encoding = isUtf8(await file.arrayBuffer()) ? 'utf-8' : 'windows-1252';
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('This text file could not be read.'));
    reader.readAsText(file, encoding);
  });
}
