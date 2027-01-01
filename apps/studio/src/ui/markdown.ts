export const absoluteUrl = (url: string | undefined, base: string | undefined) =>
  url && base && !/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(url) ? new URL(url, base).href : url;
