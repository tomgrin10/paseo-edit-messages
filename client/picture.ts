/** An image on the host, for Paseo's own Markdown to draw. Null while Paseo doesn't know where it is, which is until a reload on the app that sent it. */
export function picture({ name, path }: { name: string; path: string }): string | null {
  return !path || /[<>\n\r]/.test(path) ? null : `![${name.replace(/[\\[\]\n\r]/g, " ")}](<${path.replaceAll("\\", "/")}>)`;
}
