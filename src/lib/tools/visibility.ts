/**
 * Tools is a demo for now (owner, 2026-12-10: "This is a demo so hide the tab and page from the menu, but make it a
 * published page … Also hide the tools from the profiles for now").
 *
 * false: no Tools tab in the members' menu, no "My pages" box on My profile, and no "My links" / "Leave a review"
 * buttons on public profiles. Everything still opens by its address (/tools and the pages under it, and the public
 * /l/<slug> and /r/<slug> pages), and Admin → Member Pages is unchanged.
 *
 * true: all three come back. Nothing else needs changing.
 */
export const toolsListed: boolean = false;
