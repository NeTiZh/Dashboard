declare module 'ansi-to-html' {
  interface ConvertOptions {
    fg?: string;
    bg?: string;
    newline?: boolean;
    escapeXML?: boolean;
    stream?: boolean;
    /** Palette personnalisée (indices 0-255). Fusionnée avec les défauts. */
    colors?: Record<number, string>;
  }

  class Convert {
    constructor(options?: ConvertOptions);
    toHtml(text: string): string;
  }

  export default Convert;
}
