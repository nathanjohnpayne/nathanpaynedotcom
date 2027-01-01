// Where the homepage's fifth Writing link shows (#1629; specs/responsive-layout.md
// requirement 15). Shared by tests/homepage-writing.test.js, which counts the
// links, and tests/responsive/home-writing-fifth-link.spec.ts, which opens the
// panel and checks that the count is right for the room there is.
export const FIFTH_WRITING_LINK_VIEWPORTS = [
  // The composition, from the issue's measurement table.
  { width: 1024, height: 1200, layout: 'composition', fifth: false },
  { width: 1280, height: 840, layout: 'composition', fifth: false },
  { width: 1440, height: 840, layout: 'composition', fifth: false },
  { width: 1440, height: 900, layout: 'composition', fifth: false },
  { width: 1920, height: 1080, layout: 'composition', fifth: true },
  { width: 2560, height: 1440, layout: 'composition', fifth: true },
  // Either side of the cutoff, one axis at a time.
  { width: 1049, height: 1440, layout: 'composition', fifth: false },
  { width: 2560, height: 1049, layout: 'composition', fifth: false },
  { width: 1050, height: 1050, layout: 'composition', fifth: true },
  // The stack has no cap: all five, whichever floor put the page there.
  { width: 390, height: 844, layout: 'stack', fifth: true },
  { width: 768, height: 1024, layout: 'stack', fifth: true },
  { width: 1440, height: 839, layout: 'stack', fifth: true },
];
