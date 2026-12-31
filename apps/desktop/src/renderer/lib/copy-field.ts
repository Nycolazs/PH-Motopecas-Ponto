/**
 * Copies a read-only field. The desktop app denies every browser permission and the Clipboard API
 * needs HTTPS, so the selected text is copied the old way when that API is not available. The
 * text stays selected on failure, ready for Ctrl+C.
 */
export async function copyField(field: HTMLInputElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(field.value);
    return true;
  } catch {
    field.focus();
    field.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    }
  }
}
