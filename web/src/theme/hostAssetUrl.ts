// Which URLs the page takes as extension assets: this origin's dev plugin assets or the
// bundle's own `assets/`, exactly (theme fonts and brand images, contributed icons).

const EXTENSION_ASSETS_PREFIX = "/__omnigent/extension-assets/";
const ASSET_PATH_REST = /^[A-Za-z0-9@._~/+-]{1,480}$/;

/**
 * The path of the app's own bundled assets: `BASE_URL` + `assets/`. A relative base (the
 * production build's `./`) is the directory this chunk was emitted to, which is that
 * `assets/` directory under wherever the app is served.
 */
function bundleAssetsPrefix(): string | undefined {
  const base = import.meta.env.BASE_URL ?? "/";
  if (base.startsWith("/")) return `${base.endsWith("/") ? base : `${base}/`}assets/`;
  try {
    const here = new URL(".", import.meta.url);
    if (typeof location === "undefined" || here.origin !== location.origin) return undefined;
    return here.pathname.endsWith("/assets/") ? here.pathname : undefined;
  } catch {
    return undefined;
  }
}

const BUNDLE_ASSETS_PREFIX = bundleAssetsPrefix();

/** Whether `path` lies under the dev plugin's assets or the bundle's own `assets/`, exactly. */
function isHostAssetPath(path: string): boolean {
  return [EXTENSION_ASSETS_PREFIX, BUNDLE_ASSETS_PREFIX].some(
    (prefix) =>
      prefix !== undefined &&
      path.startsWith(prefix) &&
      ASSET_PATH_REST.test(path.slice(prefix.length)),
  );
}

/**
 * Whether `url` is one of this origin's theme assets: a path (or this origin's absolute
 * URL) under exactly the dev plugin's `/__omnigent/extension-assets/` or the bundle's
 * `BASE_URL` + `assets/`, that the URL parser leaves as written. Protocol-relative URLs,
 * other origins, other `/assets/` directories (backend routes among them), backslashes,
 * `.` and `..` segments, empty segments, queries and fragments fail.
 */
export function isHostAssetUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 1024 || typeof location === "undefined") {
    return false;
  }
  if (/^[\\/]{2}/.test(url) || url.includes("\\")) return false;
  let resolved: URL;
  try {
    resolved = new URL(url, location.href);
  } catch {
    return false;
  }
  if (resolved.origin !== location.origin) return false;
  const path = url.startsWith("/")
    ? url
    : url.startsWith(`${location.origin}/`)
      ? url.slice(location.origin.length)
      : undefined;
  if (path === undefined || resolved.pathname !== path || resolved.search || resolved.hash) {
    return false;
  }
  if (path.includes("//") || path.split("/").some((part) => part === "." || part === "..")) {
    return false;
  }
  return isHostAssetPath(path);
}
