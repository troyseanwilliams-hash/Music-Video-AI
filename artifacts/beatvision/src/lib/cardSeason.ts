// Video-card season: the home page leads with holiday cards and the top menu
// shows "Video Cards" from now through Valentine's Day. After that the page
// goes back to the any-audio hero on its own.
export const CARD_SEASON_ENDS_AT = Date.parse("2027-02-15T05:00:00Z"); // after Sun Feb 14, 11:59 PM Eastern

export function cardSeasonLive(now: number = Date.now()): boolean {
  return now < CARD_SEASON_ENDS_AT;
}
