/** Initialize delegated upload handlers while intercepting the native picker. */
export async function setUploadFileWithoutManualDialog(page, input, filePath) {
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 2000 })
    .catch(error => {
      if (error.name === 'TimeoutError') return null;
      throw error;
    });
  const [chooser] = await Promise.all([
    chooserPromise,
    input.dispatchEvent('click'),
  ]);
  if (chooser) {
    await chooser.setFiles(filePath);
    return 'filechooser';
  }
  await input.setInputFiles(filePath);
  return 'input';
}
