const recordings = new WeakMap();

/** Record isolated actor contexts as well as the default Playwright page. */
export async function createActorEvidenceContext(browser, testInfo, label, options = {}) {
  const enabled = process.env.SPSE_RECORD_ACTOR_VIDEOS === 'true';
  const context = await browser.newContext({
    ...options,
    ...(enabled ? {
      recordVideo: {
        dir: testInfo.outputPath(`actor-video-${label.replace(/[^a-z0-9_-]/gi, '-')}`),
        size: {
          width: 1280,
          height: 720
        },
      },
    } : {}),
  });
  if (enabled) {
    const pages = new Set();
    context.on('page', page => pages.add(page));
    recordings.set(context, {
      pages,
      label
    });
  }
  return context;
}

export async function closeActorEvidenceContext(context, testInfo) {
  const recording = recordings.get(context);
  await context.close();
  if (!recording) return;
  recordings.delete(context);
  let index = 0;
  for (const page of recording.pages) {
    const video = page.video();
    if (!video) throw new Error(`Video aktor ${recording.label} tidak tersedia.`);
    await testInfo.attach(`${recording.label}-video-${++index}`, {
      path: await video.path(),
      contentType: 'video/webm',
    });
  }
}
