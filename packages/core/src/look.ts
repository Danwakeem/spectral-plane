// The default look (R-0013, T-0078): a stylesheet the viewer serves under /_sdk/, the address written here
// once, and the words that tell agents about it. Beside the SDK versions (sdk.ts), which it joins in
// the publish check.
//
// A released version serves the same bytes for ever (a test holds the hash of every file): a better look
// is a new version here and a new directory in workers/view/assets/_sdk/@speck/look@<version>/, and the
// old one stays served and listed.

/** The look versions the viewer serves, newest last. The words below name the last one. */
export const LOOK_VERSIONS: readonly string[] = ["0.1.0", "0.2.0"];

const LATEST = LOOK_VERSIONS.at(-1)!;

/** The stylesheet of a version of the look, as a path on the viewer. */
export const lookPath = (version: string) => `/_sdk/@speck/look@${version}/look.css`;

/** The address agents are told to link. */
export const LOOK_PATH = lookPath(LATEST);

/** The one line a page links. */
export const LOOK_LINK = `<link rel="stylesheet" href="${LOOK_PATH}">`;

/**
 * Comments are pinned to a part by its `id` (R-0016 §4.5, C9 a). Also in `revise_artifact`'s description, in part:
 * the last two sentences are the ones a revision needs.
 */
export const ID_WORDS =
  "Give each major part of the page (a section, chart, table, card, figure or picture) a short, meaningful `id`, " +
  "unique on the page, such as id=\"costs-chart\". Name what the part is; do not number ids by position (s1, s2, …). " +
  "When you revise, keep each `id` on the same part, and never give an old `id` to a different part. Comments are pinned to them.";

/** What `revise_artifact` adds to its description about ids and comments (R-0016 §4.5, §7.1). */
export const REVISE_ID_WORDS =
  " Keep each `id` on the same part when you revise, and never give an old `id` to a different part: comments are pinned to them. " +
  "If the page has open comments (list_comments), read them first; act only on those the person pointed you to.";

/**
 * What agents are told, in the MCP server's `instructions` and in `publish_artifact`'s description.
 * "Use it unless the person asked for a style": never a requirement (AP-013).
 */
export const LOOK_WORDS =
  "Default look: use it unless the person asked for a style, brand or design. Put this line in <head> " +
  "and write plain semantic HTML (header, main, section, h1 to h3, p, table, button, form fields): " +
  `${LOOK_LINK} ` +
  "It looks clean in light and dark, on phones too. For a row of cards put data-look=\"grid\" on their parent; " +
  "for a wide page, data-look=\"wide\" on <body>. " +
  "Chart blocks, plain HTML with no script (write every number as text too): data-look=\"stats\" on a <dl> of " +
  "<div><dt>label</dt><dd>number</dd></div>; data-look=\"bars\" on a <ul style=\"--max: LARGEST\"> of " +
  "<li style=\"--value: N\"><span>label</span> <b>N</b></li>; data-look=\"columns\" the same on an <ol>, for values over time (at most 8, short labels); " +
  "data-look=\"share\" on a <ul> of <li style=\"--value: N\"><span>label N%</span></li>, the parts of one whole (at most five); " +
  "data-look=\"timeline\" on an <ol> of <li><time>when</time> <strong>what</strong></li>. --value and --max are plain numbers, no commas or units, and bars and columns need --max. For a trend: " +
  "<svg data-look=\"line\" viewBox=\"0 0 100 40\" preserveAspectRatio=\"none\"> with one " +
  "<polyline fill=\"none\" stroke=\"currentColor\" points=\"x,y …\"> (x 0 to 100, y 0 at the top to 40). " +
  "Rules in your own <style> win over it. " +
  "With no style asked for, link the look and add only the few rules your visuals need, not a whole stylesheet of your own. " +
  "If they asked for a style, make theirs and leave this line out. " +
  "When you revise a page, keep the look it has.\n" +
  "Make the page visual. A page cannot load pictures, fonts or scripts from other sites, so never link them. A " +
  "picture you added with add_image does show in the page: <img src=\"/i/<imageId>\" alt=\"…\" width=\"…\" " +
  "height=\"…\"> (give width and height). Pictures from other sites are blocked: use add_image, inline SVG, or the chart blocks. Otherwise use what loads: inline SVG (charts, diagrams, " +
  "timelines, icons, an illustrated header), CSS shapes and gradients, and small data: images. Where the content has " +
  "numbers, rankings, dates or steps, draw a chart or diagram. Do not leave a page as text cards alone.\n" +
  ID_WORDS;

/**
 * Added to the words only for a caller for whom fetching a picture by its address is on (`spectral-image-fetch`,
 * T-0088): with the flag off the words do not promise it.
 */
export const LOOK_WORDS_FETCH =
  "\nA picture from the web can be added by its address: add_image with imageUrl, instead of the file's bytes.";
