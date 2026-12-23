// The drawn header and the accent colour of each template (T-0240). Both are fixed text of ours, picked by template id alone: no value of a page's data is
// ever written here. Inline SVG and CSS only; every colour comes from the look's variables or light-dark(), so both schemes work.

/** Drawn in a 320 by 96 box. `currentColor` is the accent; `.soft` is a pale fill of it, `.paper` the page's own background. */
const ART = {
  // An open envelope with its card, and two balloons.
  rsvp: {
    hue: 355,
    svg:
      '<path class="soft" d="M118 44h84v40h-84z"/><path class="paper" d="M128 24h64v44h-64z"/><path d="M160 52c-14-9-13-20-6-20 3 0 5 2 6 5 1-3 3-5 6-5 7 0 8 11-6 20z" fill="currentColor"/>' +
      '<path d="M118 44v40h84V44M118 84l32-26M202 84l-32-26M118 44l42 28 42-28"/>' +
      '<ellipse class="soft" cx="76" cy="34" rx="16" ry="20"/><path d="M76 54c-6 10 8 14 0 30"/><ellipse fill="currentColor" cx="246" cy="30" rx="14" ry="18"/><path d="M246 48c6 10-8 16 0 34"/>' +
      '<path d="M44 26l6 6M50 66l-8 4M276 60l8 2M286 22l-6 7M100 16l3 8M222 14l-3 8"/>',
  },
  // A dotted route to a map pin, with a small plane.
  trip: {
    hue: 205,
    svg:
      '<path class="soft" d="M20 84c40-30 70-6 100-20s60-30 96-8 60 4 84 14v14H20z"/>' +
      '<path stroke-dasharray="2 8" d="M62 66c30-44 70 6 108-18 16-10 28-8 46 4"/><circle class="paper" cx="62" cy="66" r="6"/>' +
      '<path fill="currentColor" d="M232 74c-12-16-19-25-19-35a19 19 0 0 1 38 0c0 10-7 19-19 35z"/><circle class="paper" cx="232" cy="39" r="7"/>' +
      '<path fill="currentColor" stroke="none" d="M104 20l34 8c5 1 5 7 0 8l-9 1-13 14h-7l6-14-11-1-5 5h-5l3-9-3-9h5l5 6 11-1-7-13h7z"/>',
  },
  // A desk calendar sheet with one day ringed.
  calendar: {
    hue: 25,
    svg:
      '<path class="paper" d="M106 18h108v68H106z"/><path fill="currentColor" d="M106 18h108v18H106z"/><path d="M130 10v16M190 10v16"/>' +
      '<path stroke-width="6" d="M120 50h8M142 50h8M164 50h8M186 50h8M120 63h8M142 63h8M186 63h8M120 76h8M142 76h8M164 76h8"/><circle class="soft" cx="168" cy="63" r="7.5"/><circle cx="168" cy="63" r="7.5"/>' +
      '<circle class="soft" cx="62" cy="54" r="18"/><path d="M62 43v11l8 5"/><path class="soft" d="M244 74c0-22 12-36 32-40-2 22-12 36-32 40z"/><path d="M244 80l22-32"/>',
  },
  // A big question mark between answer bubbles.
  quiz: {
    hue: 305,
    svg:
      '<circle class="soft" cx="160" cy="48" r="38"/><path stroke-width="8" d="M146 37c0-19 29-19 29-1 0 12-15 12-15 25"/><circle fill="currentColor" stroke="none" cx="160" cy="75" r="5"/>' +
      '<path class="paper" d="M52 24h48v30H76l-10 10V54H52z"/><path d="M64 39l7 7 13-13"/>' +
      '<path class="paper" d="M220 34h48v30h-14v10l-10-10h-24z"/><path d="M237 42l14 14M251 42l-14 14"/>' +
      '<path d="M112 16l4 8M210 18l-5 7M112 82l6-6M210 82l-6-6"/>',
  },
  // A lit lightbulb.
  explainer: {
    hue: 70,
    svg:
      '<circle class="soft" cx="160" cy="36" r="32"/><path class="paper" d="M149 66c0-10-15-14-15-30a26 26 0 0 1 52 0c0 16-15 20-15 30z"/>' +
      '<path d="M149 74h22M152 82h16M153 66V48l7 7 7-7v18"/>' +
      '<path d="M108 36H92M212 36h16M118 10l10 9M202 10l-10 9M118 66l10-7M202 66l-10-7"/>' +
      '<path d="M40 40h32M40 52h22M248 40h32M258 52h22"/>',
  },
  // A road through milestones, with a flag on the one we are at.
  plan: {
    hue: 280,
    svg:
      '<path class="soft" stroke="none" d="M20 80c60-4 80-30 140-30s80-28 140-30v66H20z"/><path d="M36 74c50-6 70-24 124-26s74-22 124-24"/>' +
      '<circle fill="currentColor" cx="56" cy="71" r="8"/><circle fill="currentColor" cx="108" cy="57" r="8"/><circle class="paper" cx="216" cy="38" r="8"/><circle class="paper" cx="268" cy="27" r="8"/>' +
      '<path d="M160 48V12"/><path fill="currentColor" d="M160 12h30l-8 9 8 9h-30z"/><circle class="paper" cx="160" cy="48" r="9"/>',
  },
  // A small column chart with a rising line.
  summary: {
    hue: 248,
    svg:
      '<path d="M76 82h168"/><path class="soft" d="M92 60h22v22H92zM130 50h22v32h-22zM168 56h22v26h-22zM206 34h22v48h-22z"/>' +
      '<path d="M103 42l38-12 38 8 38-24"/><g class="paper"><circle cx="103" cy="42" r="5"/><circle cx="141" cy="30" r="5"/><circle cx="179" cy="38" r="5"/><circle cx="217" cy="14" r="5"/></g>',
  },
  // A pair of scales.
  comparison: {
    hue: 165,
    svg:
      '<path d="M160 16v66M134 84h52M96 30l128-12"/><circle fill="currentColor" cx="160" cy="24" r="6"/>' +
      '<path d="M96 30L76 62M96 30l20 32M224 18l-20 32M224 18l20 32"/><path class="soft" d="M72 62h48a24 14 0 0 1-48 0zM200 50h48a24 14 0 0 1-48 0z"/>' +
      '<path class="soft" d="M84 50h11v12H84zM97 44h11v18H97z"/><circle class="soft" cx="224" cy="42" r="8"/>',
  },
  // A sheet of ticked lines.
  list: {
    hue: 135,
    svg:
      '<path class="paper" d="M100 10h120v76H100z"/><path class="soft" d="M114 20h16v16h-16zM114 42h16v16h-16z"/><path d="M114 20h16v16h-16zM114 42h16v16h-16zM114 64h16v16h-16z"/>' +
      '<path d="M117 28l4 4 8-10M117 50l4 4 8-10M142 28h62M142 50h48M142 72h56"/>' +
      '<path class="soft" d="M252 20l14 14-32 32-18 4 4-18z"/><path d="M242 30l14 14"/><path d="M48 46l10 10 20-22"/>',
  },
} as const;

export type ArtKind = keyof typeof ART;

/** The drawing on its tinted band. Decoration only. */
export const artBand = (kind: ArtKind) =>
  `<div class="art"><svg viewBox="0 0 320 96" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ART[kind].svg}</svg></div>`;

/** The accent as `--tint`, the look's chart and highlight colours turned to it, and the band. */
export const artStyle = (kind: ArtKind) => {
  const { hue } = ART[kind];
  return (
    `:root{--tint:light-dark(oklch(.52 .15 ${hue}),oklch(.78 .11 ${hue}));--chart-1:var(--tint);--accent:color-mix(in oklab,var(--tint) 14%,var(--background))}` +
    ".art{height:6rem;margin-bottom:1.25rem;border-radius:calc(var(--radius) * 1.4);background:color-mix(in oklab,var(--tint) 12%,var(--background));color:var(--tint);overflow:hidden}" +
    ".art svg{display:block;width:100%;height:100%}.art .soft{fill:color-mix(in oklab,var(--tint) 28%,var(--background))}.art .paper{fill:var(--background)}" +
    "[data-look~=timeline]>li::before{background:var(--tint)}"
  );
};
