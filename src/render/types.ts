export type HeadlessBrowser = Awaited<ReturnType<(typeof import('@remotion/renderer'))['openBrowser']>>;
export type VideoConfig = Awaited<ReturnType<(typeof import('@remotion/renderer'))['selectComposition']>>;
